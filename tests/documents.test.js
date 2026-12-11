import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';

const source=fs.readFileSync(new URL('../api/documents.js',import.meta.url),'utf8')
 .replace(/^import .*;\s*$/gm,'')
 .replace('export default async function handler','async function handler');

async function request({user='alice',body={},method='POST',isPublic=false,limit=10485760,mimes=['image/jpeg','image/png','application/pdf']}={}){
 const calls=[];
 const db={
 storage:{
 listBuckets:async()=>({data:[{name:'documents',public:isPublic,file_size_limit:limit,allowed_mime_types:mimes}]}),
 from:()=>({
 createSignedUploadUrl:async path=>{calls.push(path);return {data:{token:'test'}}},
 createSignedUrl:async path=>{calls.push(path);return {data:{signedUrl:'test-url'}}}
 })},
 from:()=>({select:()=>({eq:(_key,id)=>({maybeSingle:async()=>({data:{payload:{companies:[{id:'c1'}],documents:id==='alice'?[{storagePath:'alice/c1/receipt.jpg'}]:[]}}})})})})
 };
 const ctx=vm.createContext({crypto:webcrypto,authorized:async()=>{if(!user)throw Object.assign(new Error('Unauthorized'),{httpStatus:401});return{id:user}},admin:()=>db,handleError:(res,e)=>res.status(e.httpStatus||500).json({error:e.message})});
 vm.runInContext(source+';globalThis.endpoint=handler',ctx);
 const res={code:200,setHeader(){},status(n){this.code=n;return this},json(x){this.body=x;return this}};
 await ctx.endpoint({method,body},res);
 return {code:res.code,body:res.body,calls};
}
const upload={action:'upload',name:'receipt.jpg',type:'image/jpeg',size:100,company:'c1'};
test('document API rejects unauthenticated access',async()=>assert.equal((await request({user:null,body:upload})).code,401));
test('public storage fails closed',async()=>{const r=await request({body:upload,isPublic:true});assert.equal(r.code,503);assert.equal(r.calls.length,0)});
test('unsafe company path rejected',async()=>assert.equal((await request({body:{...upload,company:'../c1'}})).code,400));
test('unknown company rejected',async()=>assert.equal((await request({body:{...upload,company:'c2'}})).code,404));
test('oversized file rejected',async()=>assert.equal((await request({body:{...upload,size:10485761}})).code,400));
test('unsupported MIME rejected',async()=>assert.equal((await request({body:{...upload,type:'text/html'}})).code,400));
test('valid upload is scoped to user and company',async()=>{const r=await request({body:upload});assert.equal(r.code,200);assert.match(r.body.path,/^alice\/c1\//)});
test('foreign document download denied',async()=>{const r=await request({user:'bob',body:{action:'download',path:'alice/c1/receipt.jpg'}});assert.equal(r.code,403);assert.equal(r.calls.length,0)});
test('unregistered own document denied',async()=>assert.equal((await request({body:{action:'download',path:'alice/c1/unknown.jpg'}})).code,404));
test('registered own document allowed',async()=>assert.equal((await request({body:{action:'download',path:'alice/c1/receipt.jpg'}})).code,200));

test('misconfigured private bucket fails closed',async()=>{for(const opts of [{limit:20000000},{mimes:['image/jpeg','text/html']},{limit:null}]){const r=await request({body:upload,...opts});assert.equal(r.code,503);assert.equal(r.calls.length,0)}});
