import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('sign-out clears sensitive and unsaved form state before another user signs in',()=>{
 const start=html.slice(html.indexOf('async function start(u)'),html.indexOf("$('authform').onsubmit"));
 for(const id of ['email','password','companyName','csv','globalSearch']){
  assert.match(start,new RegExp("\\$\\('"+id+"'\\)\\.value=''"));
 }
});

import vm from 'node:vm';
test('sign-in and repeated auth notifications load one workspace per account',async()=>{
 const ui={authform:{},email:{},password:{},authmsg:{}};
 const calls=[];
 const ctx=vm.createContext({$:id=>ui[id],user:null,previewMode:false,
  start:async u=>{ctx.user=u;calls.push(u?.id)},
  sb:{auth:{onAuthStateChange:fn=>ctx.notify=fn,signInWithPassword:async()=>{
   const user={id:'a'};
   ctx.notify('SIGNED_IN',{user});
   return {data:{user}};
  }}}});
 vm.runInContext(html.slice(html.indexOf("if(!previewMode)sb.auth.onAuthStateChange"),html.indexOf('await initialLoad;')),ctx);
 vm.runInContext(html.slice(html.indexOf("$('authform').onsubmit"),html.indexOf("$('signup').onclick")),ctx);
 await ui.authform.onsubmit({preventDefault(){}});
 ctx.notify('SIGNED_IN',{user:{id:'a'}});
 ctx.notify('SIGNED_IN',{user:{id:'b'}});
 ctx.notify('SIGNED_OUT',null);
 assert.deepEqual(calls,['a','b',undefined]);
});

test('a session switch cancels requests before dispatch and discards late results',async()=>{
 for(const phase of ['session','response']){
  let sent=0;
  const ctx=vm.createContext({sessionGeneration:1,user:{id:'a'},sb:{auth:{getSession:async()=>{
   if(phase==='session')ctx.sessionGeneration++;
   return {data:{session:{user:ctx.user,access_token:'synthetic'}}};
  }}},fetch:async()=>{
   sent++;ctx.sessionGeneration++;
   return {ok:true,json:async()=>({payload:{}})};
  }});
  vm.runInContext(html.slice(html.indexOf('async function billingRequest('),html.indexOf('async function loadBilling(')),ctx);
  await assert.rejects(ctx.billingRequest('workspace'),/Konts ir mainījies/);
  assert.equal(sent,phase==='session'?0:1);
 }
});

test('failed save from an old account cannot roll back the next workspace',async()=>{
 const next={companies:[],current:''};
 const ctx=vm.createContext({db:{companies:[],current:''},window:{companyLimit:1},$:()=>({value:'Test'}),
  structuredClone,crypto:{randomUUID:()=> 'synthetic'},save:async()=>{ctx.db=next;throw Error('expired')}});
 const line=html.split('\n').find(l=>l.startsWith("$('addCompany').onclick="));
 vm.runInContext(line.replace("$('addCompany').onclick=",'submit='),ctx);
 await ctx.submit();
 assert.equal(ctx.db,next);
});
