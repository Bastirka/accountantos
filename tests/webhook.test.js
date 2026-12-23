import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../api/webhook.js',import.meta.url),'utf8')
 .replace(/^import .*;\s*$/gm,'')
 .replace('export const config=', 'const config=')
 .replace('export default async function handler','async function handler');

function handlerFor(event){
 let released=[];
 const ctx=vm.createContext({
  Buffer,console,Error,process:{env:{STRIPE_WEBHOOK_SECRET:'whsec_test'}},
  stripe:()=>({webhooks:{constructEvent:()=>event},subscriptions:{retrieve:async()=>({})}}),
  admin:()=>({}),persist:async()=>{},tierFromPrice:()=>null,
  releaseCheckout:async(user,token)=>released.push([user,token])
 });
 vm.runInContext(source+';globalThis.handler=handler',ctx);
 return {run:async()=>{const res={code:200,status(n){this.code=n;return this},json(x){this.body=x;return this},end(){return this}};await ctx.handler({method:'POST',headers:{'stripe-signature':'test'},[Symbol.asyncIterator]:async function*(){yield Buffer.from('{}')}},res);return{res,released}}};
}
test('expired checkout releases only its matching lock token',async()=>{
 const {run}=handlerFor({id:'evt_test',type:'checkout.session.expired',data:{object:{client_reference_id:'user-1',metadata:{checkout_lock_token:'00000000-0000-4000-8000-000000000001'}}}});
 const {res,released}=await run();assert.equal(res.code,200);assert.deepEqual(released,[['user-1','00000000-0000-4000-8000-000000000001']]);
});
