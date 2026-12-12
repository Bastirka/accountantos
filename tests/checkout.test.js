import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../api/checkout.js',import.meta.url),'utf8')
 .replace(/^import .*;\s*$/gm,'')
 .replace('export default async function handler','async function handler');

function setup(stripeStatus,failSave=false){
 let checkoutCount=0;
 let lock=null;
 const stripe=()=>({
  subscriptions:{list:async()=>({data:[{status:stripeStatus}],has_more:false})},
  checkout:{sessions:{create:async()=>{checkoutCount++;await new Promise(resolve=>setTimeout(resolve,5));return{id:'cs_test',url:'https://checkout.stripe.com/test'}},retrieve:async()=>({status:'open',url:'https://checkout.stripe.com/test'})}}
 });
 const ctx=vm.createContext({
  stripe,ready:()=>true,
  authorized:async()=>({id:'test-owner',email:'owner@example.test'}),
  account:async()=>({stripe_customer_id:'cus_test',status:'canceled'}),
  persist:async()=>{},
  claimCheckout:async(_user,token)=>{if(lock)return{claimed:false,session_id:lock.session_id};lock={token,session_id:null};return{claimed:true}},
  saveCheckoutSession:async(_user,token,sessionId)=>{if(!lock||lock.token!==token)throw Error('lost lock');if(failSave)throw Error('save failed');lock.session_id=sessionId},
  releaseCheckout:async(_user,token)=>{if(lock?.token===token)lock=null},
  origin:()=> 'https://accountantos-chi.vercel.app',
  handleError:(res,e)=>res.status(e.httpStatus||500).json({error:e.message}),
  process:{env:{STRIPE_PRICE_PROFESSIONAL:'price_test'}},
  Object,Date,Math,String,Error,crypto:{randomUUID:(()=>{let n=0;return()=>`00000000-0000-4000-8000-${String(++n).padStart(12,'0')}`})()},setTimeout
 });
 vm.runInContext(source+';globalThis.handler=handler',ctx);
 const request=async()=>{const res={code:200,status(n){this.code=n;return this},json(x){this.body=x;return this}};await ctx.handler({method:'POST',body:{plan:'professional'}},res);return res};
 return {request,getCheckoutCount:()=>checkoutCount};
}
test('Stripe active subscription blocks double checkout even when local billing status is stale',async()=>{
 const {request,getCheckoutCount}=setup('active');
 assert.equal((await request()).code,409);
 assert.equal(getCheckoutCount(),0);
});
test('Stripe canceled subscription permits a new checkout',async()=>{
 const {request,getCheckoutCount}=setup('canceled');
 assert.equal((await request()).code,200);
 assert.equal(getCheckoutCount(),1);
});
test('two parallel requests create at most one Checkout session',async()=>{
 const {request,getCheckoutCount}=setup('canceled');
 const [first,second]=await Promise.all([request(),request()]);
 assert.deepEqual([first.code,second.code].sort(),[200,409]);
 assert.equal(getCheckoutCount(),1);
});

test('ambiguous session persistence failure retains lock',async()=>{const {request,getCheckoutCount}=setup('canceled',true);assert.equal((await request()).code,500);assert.equal((await request()).code,409);assert.equal(getCheckoutCount(),1)});
