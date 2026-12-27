import {authorized,admin,handleError} from './_lib.js';
import {DOCUMENT_BUCKET as BUCKET,DOCUMENT_MAX_BYTES as MAX_BYTES,DOCUMENT_TYPES as ALLOWED,canonicalDocumentPath,storedObjectMatches} from '../lib/document-storage.js';

function bad(message,status=400){throw Object.assign(new Error(message),{httpStatus:status})}
function safeName(name){return String(name||'document').normalize('NFKC').replace(/[^a-zA-Z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,120)||'document'}
async function ensureBucket(db){
 const {data,error}=await db.storage.listBuckets();
 if(error)throw error;
 const existing=data?.find(b=>b.name===BUCKET);
 if(existing){if(existing.public!==false||Number(existing.file_size_limit)!==MAX_BYTES||!Array.isArray(existing.allowed_mime_types)||existing.allowed_mime_types.length!==ALLOWED.size||new Set(existing.allowed_mime_types).size!==ALLOWED.size||!existing.allowed_mime_types.every(t=>ALLOWED.has(t)))bad('Document storage is not private',503);return;}
 const created=await db.storage.createBucket(BUCKET,{public:false,fileSizeLimit:MAX_BYTES,allowedMimeTypes:[...ALLOWED]});
 if(created.error){if(!/already exists/i.test(created.error.message))throw created.error;bad('Storage initialization conflict; retry',503);}
}
async function workspaceDocument(db,userId,path){
 const {data,error}=await db.from('workspaces').select('payload').eq('user_id',userId).maybeSingle();
 if(error)throw error;
 return data?.payload?.documents?.find(d=>d?.storagePath===path);
}

export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
 try{
  const user=await authorized(req,'documents'),db=admin(),action=String(req.query?.action||req.body?.action||'');
  if(action==='upload'){
   const {name,type,size,company}=req.body||{};
   if(typeof name!=='string'||!name.trim()||name.length>220)bad('Invalid document name');
   if(!ALLOWED.has(type))bad('Atbalstīti tikai JPG, PNG un PDF faili.');
   if(!Number.isInteger(size)||size<1||size>MAX_BYTES)bad('Fails pārsniedz 10 MB limitu.');
   if(typeof company!=='string'||!company||company.length>100||!/^[a-zA-Z0-9_-]+$/.test(company))bad('Invalid company');
   const {data:workspace,error:workspaceError}=await db.from('workspaces').select('payload').eq('user_id',user.id).maybeSingle();
   if(workspaceError)throw workspaceError;
   if(!workspace?.payload?.companies?.some(item=>item?.id===company))bad('Company not found',404);
   if((workspace.payload.documents?.length||0)>=5000)bad('Document limit reached',413);
   const id=crypto.randomUUID(),path=user.id+'/'+company+'/'+id+'-'+safeName(name);
   if(!canonicalDocumentPath(path,user.id,company))bad('Invalid document path');
   await ensureBucket(db);
   const {data,error}=await db.storage.from(BUCKET).createSignedUploadUrl(path,{upsert:false});
   if(error)throw error;
   if(typeof data?.token!=='string'||!data.token)bad('Storage did not issue an upload token',503);
   return res.status(200).json({id,path,token:data.token});
  }
  if(action==='download'){
   const path=req.body?.path;
   if(!canonicalDocumentPath(path,user.id))bad('Forbidden',403);
   const doc=await workspaceDocument(db,user.id,path);
   if(!doc||typeof doc.company!=='string'||!canonicalDocumentPath(path,user.id,doc.company))bad('Document not found',404);
   await ensureBucket(db);
   if(!await storedObjectMatches(db,doc))bad('Document missing or metadata differs',409);
   const {data,error}=await db.storage.from(BUCKET).createSignedUrl(path,600);
   if(error)throw error;
   if(typeof data?.signedUrl!=='string'||!data.signedUrl)bad('Storage did not issue a download URL',503);
   return res.status(200).json({url:data.signedUrl,expiresIn:600});
  }
  bad('Unknown document action');
 }catch(error){handleError(res,error)}
}
