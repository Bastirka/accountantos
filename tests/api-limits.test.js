import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../api/_lib.js',import.meta.url),'utf8')
 .replace(/^import .*$/gm,'').replaceAll('export ','');
for(const [label,result,status] of [
 ['allowed',{data:true},200],['exhausted',{data:false},429],
 ['missing response',{data:null},503],['database error',{error:{message:'private'}},503]
]){
 test('authenticated request quota: '+label,async()=>{
  const calls=[];
  const context=vm.createContext({
   process:{env:{SUPABASE_URL:'fixture',SUPABASE_SECRET_KEY:'fixture',SUPABASE_PUBLISHABLE_KEY:'fixture'}},
   createClient:()=>({
    auth:{getUser:async()=>({data:{user:{id:'verified'}}})},
    rpc:async(name,args)=>{calls.push([name,args.p_user,args.p_scope]);return result}
   })
  });
  vm.runInContext(source,context);
  const response={code:200,setHeader(k,v){this[k]=v},status(n){this.code=n;return this},json(body){this.body=body}};
  await assert.rejects(context.authorized({headers:{}},'checkout'),{httpStatus:401});
  assert.equal(calls.length,0);
  try{
   await context.authorized({headers:{authorization:'Bearer fixture'},body:{user_id:'other'}},'checkout');
  }catch(error){context.handleError(response,error)}
  assert.deepEqual(calls,[['consume_api_request','verified','checkout']]);
  assert.equal(response.code,status);
  if(status===429)assert.equal(response['Retry-After'],'60');
  assert.doesNotMatch(JSON.stringify(response),/private/);
 });
}
