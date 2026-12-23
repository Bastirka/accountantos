import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {DOCUMENT_BUCKET as BUCKET,DOCUMENT_MAX_BYTES as MAX_BYTES,DOCUMENT_TYPES as ALLOWED,canonicalDocumentPath,storedObjectMatches} from '../lib/document-storage.js';

const source=fs.readFileSync(new URL('../api/documents.js',import.meta.url),'utf8')
 .replace(/^import .*;\s*$/gm,'')
 .replace('export default async function handler','async function handler');

async function request({user='alice',body={},method='POST',isPublic=false,limit=10485760,mimes=['image/jpeg','image/png','application/pdf'],file={size:100,contentType:'image/jpeg'},registeredPath='alice/c1/receipt.jpg',registeredCompany='c1'}={}){
 const calls=[];
 const db={
 storage:{
 listBuckets:async()=>({data:[{name:'documents',public:isPublic,file_size_limit:limit,allowed_mime_types:mimes}]}),
 from:()=>({
 createSignedUploadUrl:async (path,options)=>{assert.equal(options.upsert,false);calls.push(path);return {data:{token:'test'}}},
 info:async()=>file?{data:file}:{error:{statusCode:'404'}},
 createSignedUrl:async path=>{calls.push(path);return {data:{signedUrl:'test-url'}}}
 })},
 from:()=>({select:()=>({eq:(_key,id)=>({maybeSingle:async()=>({data:{payload:{companies:[{id:'c1'}],documents:id==='alice'?[{storagePath:registeredPath,company:registeredCompany,size:100,type:'image/jpeg'}]:[]}}})})})})
 };
 const ctx=vm.createContext({crypto:webcrypto,BUCKET,MAX_BYTES,ALLOWED,canonicalDocumentPath,storedObjectMatches,authorized:async()=>{if(!user)throw Object.assign(new Error('Unauthorized'),{httpStatus:401});return{id:user}},admin:()=>db,handleError:(res,e)=>res.status(e.httpStatus||500).json({error:e.message})});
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
test('download rejects ambiguous or encoded paths even when registered',async()=>{
 for(const path of ['alice/c1/../receipt.jpg','alice/c1/%2e%2e.jpg','alice/c1/abc%2Fdef.jpg','alice//receipt.jpg','alice/c1/..','alice/c1/receipt.jpg/other','alice/c1/a\\b.pdf']){
  const r=await request({body:{action:'download',path},registeredPath:path});assert.equal(r.code,403,path);assert.equal(r.calls.length,0);
 }
});
test('download rejects document path not in its recorded company',async()=>{const r=await request({body:{action:'download',path:'alice/c1/receipt.jpg'},registeredCompany:'c2'});assert.equal(r.code,404);assert.equal(r.calls.length,0)});
test('download refuses missing or mismatched storage objects',async()=>{for(const file of [null,{size:101,contentType:'image/jpeg'},{size:100,contentType:'application/pdf'}]){const r=await request({body:{action:'download',path:'alice/c1/receipt.jpg'},file});assert.equal(r.code,409);assert.equal(r.calls.length,0)}});

test('misconfigured private bucket fails closed',async()=>{for(const opts of [{limit:20000000},{mimes:['image/jpeg','text/html']},{mimes:['image/jpeg','image/jpeg','image/png']},{limit:null}]){const r=await request({body:upload,...opts});assert.equal(r.code,503);assert.equal(r.calls.length,0)}});
