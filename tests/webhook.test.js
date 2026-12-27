import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import Stripe from 'stripe';

const source=fs.readFileSync(new URL('../api/webhook.js',import.meta.url),'utf8')
 .replace(/^import .*;\s*$/gm,'')
 .replace('export const config=', 'const config=')
 .replace('export default async function handler','async function handler');

function handlerFor(event,{claim={claimed:true,status:'processing'},webhooks,body='{}',signature='test'}={}){
 const claims=[];
 let released=[];
 let completed=[];
 let failed=[];
 const ctx=vm.createContext({
  Buffer,console,Error,process:{env:{STRIPE_WEBHOOK_SECRET:'whsec_test'}},
  stripe:()=>({webhooks:webhooks??{constructEvent:()=>event},subscriptions:{retrieve:async()=>({})}}),
  admin:()=>({}),persist:async()=>{},tierFromPrice:()=>null,
  releaseCheckout:async(user,token)=>released.push([user,token]),
  claimWebhookEvent:async id=>{claims.push(id);return claim},
  completeWebhookEvent:async eventId=>completed.push(eventId),
  failWebhookEvent:async(eventId,message)=>failed.push([eventId,message])
 });
 vm.runInContext(source+';globalThis.handler=handler',ctx);
 return {run:async()=>{
  const res={code:200,status(n){this.code=n;return this},json(x){this.body=x;return this},end(){return this}};
  await ctx.handler({method:'POST',headers:{'stripe-signature':signature},[Symbol.asyncIterator]:async function*(){
   yield Buffer.from(body.slice(0,8));
   yield Buffer.from(body.slice(8));
  }},res);
  return {res,released,completed,failed,claims};
 }};
}
test('Stripe SDK verifies raw bytes before ledger or checkout access',async()=>{
 const webhooks=new Stripe('sk_test_fixture').webhooks;
 const body=JSON.stringify({id:'evt_signed',type:'checkout.session.expired',data:{object:{
  client_reference_id:'fixture',metadata:{checkout_lock_token:'fixture-token'}
 }}},null,2);
 const sign=timestamp=>webhooks.generateTestHeaderString({payload:body,secret:'whsec_test',timestamp});
 const now=Math.floor(Date.now()/1000);
 const signature=sign(now);
 const valid=await handlerFor(null,{webhooks,body,signature}).run();
 assert.equal(valid.res.code,200);
 assert.deepEqual(valid.claims,['evt_signed']);
 assert.deepEqual(valid.released,[['fixture','fixture-token']]);
 assert.deepEqual(valid.completed,['evt_signed']);
 for(const options of [{body:body+' ',signature},{body,signature:sign(now-600)},{body,signature:''}]){
  const invalid=await handlerFor(null,{webhooks,...options}).run();
  assert.equal(invalid.res.code,400);
  assert.deepEqual(invalid.claims,[]);
  assert.deepEqual(invalid.released,[]);
 }
});
test('expired checkout releases only its matching lock token',async()=>{
 const {run}=handlerFor({id:'evt_test',type:'checkout.session.expired',data:{object:{client_reference_id:'user-1',metadata:{checkout_lock_token:'00000000-0000-4000-8000-000000000001'}}}});
 const {res,released,completed}=await run();assert.equal(res.code,200);assert.deepEqual(released,[['user-1','00000000-0000-4000-8000-000000000001']]);assert.deepEqual(completed,['evt_test']);
});
test('duplicate processed Stripe event does not repeat billing side effects',async()=>{
 const {run}=handlerFor({id:'evt_duplicate',type:'checkout.session.expired',data:{object:{client_reference_id:'user-1',metadata:{checkout_lock_token:'token'}}}},{claim:{claimed:false,status:'processed'}});
 const {res,released,completed}=await run();assert.equal(res.code,200);assert.equal(res.body.duplicate,true);assert.deepEqual(released,[]);assert.deepEqual(completed,[]);
});
test('an in-progress Stripe event asks Stripe to retry instead of acknowledging it',async()=>{
 const {run}=handlerFor({id:'evt_processing',type:'checkout.session.expired',data:{object:{}}},{claim:{claimed:false,status:'processing'}});
 const {res,released}=await run();assert.equal(res.code,500);assert.deepEqual(released,[]);
});
test('webhook idempotency migration keeps event writes and RPCs service-role only',()=>{
 const sql=fs.readFileSync(new URL('../sql/webhook_events_v1.sql',import.meta.url),'utf8');
 assert.match(sql,/create table if not exists public\.stripe_webhook_events/i);
 assert.match(sql,/revoke all on public\.stripe_webhook_events from anon, authenticated, public/i);
 for(const fn of ['claim_webhook_event\\(text,text\\)','complete_webhook_event\\(text\\)','fail_webhook_event\\(text,text\\)']){
  assert.match(sql,new RegExp('revoke execute on function public\\.'+fn+' from public, anon, authenticated','i'));
  assert.match(sql,new RegExp('grant execute on function public\\.'+fn+' to service_role','i'));
 }
});
