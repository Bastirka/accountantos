import {validateAllocations} from '../lib/reconciliation.js';
import {canonicalDocumentPath,issuedDocumentPath,storedObjectMatches} from '../lib/document-storage.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../api/workspace.js',import.meta.url),'utf8')
 .replace(/^import .*;\s*$/gm,'')
 .replace('export default async function handler','async function handler');
const datasets=new Map();
let billingState={status:'active',plan:'professional'};
let stripeStatus='active';
let stripeCustomer='cus_test';
const storedFiles=new Map();
const getRecord=(userId)=>datasets.get(userId)||null;
const supabase=()=>({storage:{from:()=>({info:async path=>storedFiles.has(path)?{data:storedFiles.get(path)}:{error:{statusCode:'404'}}})},from:()=>({
 select:()=>({eq:(_k,userId)=>({maybeSingle:async()=>({data:getRecord(userId),error:null})})}),
 insert:record=>({select:()=>({maybeSingle:async()=>{if(datasets.has(record.user_id))return {data:null,error:{code:'23505'}};datasets.set(record.user_id,record);return{data:{updated_at:record.updated_at},error:null}}})}),
 update:record=>({eq:(_key,userId)=>({eq:(_key2,old)=>({select:()=>({maybeSingle:async()=>{const prev=datasets.get(userId);if(!prev||prev.updated_at!==old)return{data:null,error:null};datasets.set(userId,{...prev,...record});return{data:{updated_at:record.updated_at},error:null}}})})})})
})});
const ctx=vm.createContext({
 Buffer,Date,Promise,Set,JSON,Number,Object,Error,validateAllocations,canonicalDocumentPath,issuedDocumentPath,storedObjectMatches,
 authorized:async req=>{const id=req.headers?.authorization?.match(/^Bearer (.+)$/)?.[1];if(!id)throw Object.assign(new Error('Sign in required'),{httpStatus:401});return{id}},
 admin:supabase,
 account:async id=>billingState,
 stripe:()=>({subscriptions:{retrieve:async()=>({status:stripeStatus,customer:stripeCustomer,items:{data:[{price:{id:'price_professional'}}]}})}}),
 tierFromPrice:price=>price==='price_professional'?'professional':null,
 handleError:(res,e)=>res.status(e.httpStatus||500).json({error:e.message})
});
vm.runInContext(source+'; globalThis.endpoint=handler',ctx);
function payload(n){return {companies:Array.from({length:n},(_,i)=>({id:'c'+i,name:'Firm '+i})),current:n?'c0':'',transactions:[],invoices:[],documents:[]}}
async function request(id,method='GET',body={}){
 const req={method,headers:id?{authorization:'Bearer '+id}:{},body};
 const res={code:200,setHeader(){},status(n){this.code=n;return this},json(x){this.body=x;return this}};
 await ctx.endpoint(req,res);return {code:res.code,body:res.body};
}
test('API requires authentication',async()=>{assert.equal((await request(null)).code,401)});
test('Professional permits exactly 15 companies',async()=>{assert.equal((await request('alice','PUT',{payload:payload(15),updatedAt:null})).code,200)});
test('Professional rejects a 16th company',async()=>{const old=datasets.get('alice');assert.equal((await request('alice','PUT',{payload:payload(16),updatedAt:old.updated_at})).code,403)});
test('Distinct authenticated users only load their own workspace',async()=>{
 const alice=await request('alice'),bob=await request('bob');
 assert.equal(alice.body.payload.companies.length,15);assert.equal(bob.body.payload.companies.length,0);
});
test('Server does not trust user-supplied ownership in payload',async()=>{
 const r=await request('bob','PUT',{payload:{...payload(1),transactions:[{company:'alice-secret',date:'2026-11-18',amount:1}]},updatedAt:null});
 assert.equal(r.code,400);
});
test('Outdated revision cannot overwrite newer records',async()=>{
 const stale='2020-01-01T00:00:00.000Z';
 assert.equal((await request('alice','PUT',{payload:payload(1),updatedAt:stale})).code,409);
});
test('workspace revisions advance even when the clock is behind or two writes share a millisecond',async()=>{
 const user='revision-collision',previous='2099-01-01T00:00:00.123456Z';
 datasets.set(user,{user_id:user,payload:payload(1),updated_at:previous});
 const first=await request(user,'PUT',{payload:payload(2),updatedAt:previous});
 assert.equal(first.code,200);
 assert.ok(Date.parse(first.body.updatedAt)>Date.parse(previous));
 const stale=await request(user,'PUT',{payload:payload(1),updatedAt:previous});
 assert.equal(stale.code,409);
 assert.equal(datasets.get(user).payload.companies.length,2);
});
test('a stale save cannot overwrite a write made in the same millisecond',async()=>{
 const user='same-millisecond',revision='2026-12-29T12:00:00.123Z';
 const RealDate=ctx.Date;
 ctx.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[revision]))}};
 try{
  datasets.set(user,{user_id:user,payload:payload(1),updated_at:revision});
  const first=await request(user,'PUT',{payload:payload(2),updatedAt:revision});
  assert.equal(first.code,200);
  assert.notEqual(first.body.updatedAt,revision);
  const second=await request(user,'PUT',{payload:payload(1),updatedAt:revision});
  assert.equal(second.code,409);
  assert.equal(datasets.get(user).payload.companies.length,2);
 }finally{ctx.Date=RealDate}
});

test('Canceled Stripe subscription overrides stale Professional billing status',async()=>{
 billingState={status:'active',plan:'professional',stripe_customer_id:'cus_test',stripe_subscription_id:'sub_test'};
 stripeStatus='canceled';stripeCustomer='cus_test';
 const result=await request('charlie','PUT',{payload:payload(2),updatedAt:null});
 assert.equal(result.code,403);
});
test('Stripe active subscription permits paid company writes',async()=>{
 stripeStatus='active';
 const result=await request('charlie','PUT',{payload:payload(2),updatedAt:null});
 assert.equal(result.code,200);
});
test('Stripe customer mismatch rejects workspace writes',async()=>{
 stripeCustomer='cus_other';
 const row=datasets.get('charlie');
 const result=await request('charlie','PUT',{payload:payload(2),updatedAt:row.updated_at});
 assert.equal(result.code,403);
 billingState={status:'active',plan:'professional'};
});

test('Document metadata must belong to an existing company',async()=>{
 const base=payload(1);base.documents=[{id:'d1',company:'other-company',name:'receipt.jpg',type:'image/jpeg',storagePath:'user/c/d1.jpg'}];
 const result=await request('delta','PUT',{payload:base,updatedAt:null});
 assert.equal(result.code,400);
});

test('Workspace hard limits reject excessive records',async()=>{
 const base=payload(1);
 base.transactions=Array.from({length:20001},(_,i)=>({id:'t'+i,company:'c0',date:'2026-11-24',description:'x',amount:1,reference:''}));
 assert.equal((await request('limit-user','PUT',{payload:base,updatedAt:null})).code,413);
});
test('Workspace rejects duplicate company identifiers',async()=>{
 const base=payload(2);base.companies[1].id='c0';
 assert.equal((await request('duplicate-user','PUT',{payload:base,updatedAt:null})).code,400);
});
test('Workspace rejects malformed transaction values',async()=>{
 const base=payload(1);base.transactions=[{id:'t1',company:'c0',date:'2026-11-24',description:'Bad amount',amount:'not-a-number',reference:''}];
 assert.equal((await request('bad-transaction','PUT',{payload:base,updatedAt:null})).code,400);
});
test('Workspace rejects malformed invoice values',async()=>{
 const base=payload(1);base.invoices=[{id:'i1',company:'c0',number:'INV-1',partner:'Test',total:null,date:'2026-11-24'}];
 assert.equal((await request('bad-invoice','PUT',{payload:base,updatedAt:null})).code,400);
});

test('document archive ownership and booked record protections',async()=>{
 const id='00000000-0000-4000-8000-000000000001',path='archive-user/c0/'+id+'-receipt.jpg';
 const p=payload(1);p.documents=[{id,company:'c0',name:'receipt.jpg',type:'image/jpeg',size:100,storagePath:path,status:'review'}];
 storedFiles.set(path,{size:100,contentType:'image/jpeg'});
 const first=await request('archive-user','PUT',{payload:p,updatedAt:null});assert.equal(first.code,200);
 const write=async next=>request('archive-user','PUT',{payload:next,updatedAt:datasets.get('archive-user').updated_at});
 const archived=structuredClone(p);archived.documents[0].archived=true;assert.equal((await write(archived)).code,200);
 assert.equal((await write(p)).code,200);
 const foreign=structuredClone(p);foreign.documents[0].storagePath='other/c0/d1.jpg';assert.equal((await write(foreign)).code,400);
 const removed=structuredClone(p);removed.documents=[];assert.equal((await write(removed)).code,409);
 const booked=structuredClone(p);booked.documents[0].status='ready';assert.equal((await write(booked)).code,200);
 const bypass=structuredClone(p);bypass.documents[0].archived=true;assert.equal((await write(bypass)).code,409);
 const changed=structuredClone(booked);changed.documents[0].size=99;assert.equal((await write(changed)).code,409);
});

test('new document registration validates Storage object metadata and its ticket path',async()=>{
 const user='document-user',id='00000000-0000-4000-8000-000000000002',path=user+'/c0/'+id+'-receipt.jpg';
 const p=payload(1);p.documents=[{id,company:'c0',name:'receipt.jpg',type:'image/jpeg',size:100,storagePath:path,status:'review'}];
 const write=()=>request(user,'PUT',{payload:p,updatedAt:null});
 assert.equal((await write()).code,409,'missing object');
 storedFiles.set(path,{size:99,contentType:'image/jpeg'});assert.equal((await write()).code,409,'wrong size');
 storedFiles.set(path,{size:100,contentType:'application/pdf'});assert.equal((await write()).code,409,'wrong type');
 storedFiles.set(path,{size:100,contentType:'image/jpeg'});
 const bad=structuredClone(p);bad.documents[0].storagePath=user+'/c0/../'+id+'-receipt.jpg';
 assert.equal((await request(user,'PUT',{payload:bad,updatedAt:null})).code,400,'ambiguous path');
 const forged=structuredClone(p);forged.documents[0].id='unissued';
 assert.equal((await request(user,'PUT',{payload:forged,updatedAt:null})).code,400,'ticket mismatch');
 assert.equal((await write()).code,200,'verified object');
});

test('unmatched financial rows require real calendar dates and whole cents',async()=>{
 for(const kind of ['transactions','invoices']){
  const field=kind==='transactions'?'amount':'total';
  for(const [date,value,code] of [['2026-02-29',10,400],['2026-11-31',10,400],['2026-12-01',0.001,400],['2026-12-01',1.00000001,400],['2026-12-01',1000000000.01,400],['2024-02-29',-10.12,200],['2026-12-01',999999999.99,200]]){
   const base=payload(1);
   base[kind].push({id:'1',company:'c0',description:'Test',number:'1',partner:'Test',date,[field]:value});
   const result=await request(kind+date+value,'PUT',{payload:base,updatedAt:null});
   assert.equal(result.code,code,kind+' '+date+' '+value);
  }
 }
});
test('existing invalid financial fields can be corrected without blocking unrelated saves',async()=>{
 const base=payload(1),user='legacy-money';
 base.transactions.push({id:'old',company:'c0',description:'Old',date:'2026-02-30',amount:1.123});
 datasets.set(user,{user_id:user,payload:structuredClone(base),updated_at:'2026-01-01T00:00:00Z'});
 for(const [change,code] of [[{description:'Updated'},200],[{amount:1.124},400],[{amount:1.12},200],[{date:'2026-02-28'},200]]){
  Object.assign(base.transactions[0],change);
  const result=await request(user,'PUT',{payload:structuredClone(base),updatedAt:getRecord(user).updated_at});
  assert.equal(result.code,code);
 }
});

