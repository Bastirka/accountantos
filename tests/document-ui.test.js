import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('async function runDocumentOcr(){'),html.indexOf('\nasync function',html.indexOf('async function runDocumentOcr(){')+1));
test('OCR supports PDF and image paths and limits page count',()=>{
 assert.match(source,/doc\.type==='application\/pdf'/);
 assert.match(source,/pdf\.numPages>20/);
 assert.match(source,/getTextContent\(/);
 assert.match(source,/await recognize\(canvas\)/);
 assert.match(source,/await recognize\(doc\.url\)/);
 assert.match(source,/isEvalSupported:false/);
 assert.match(source,/pdf\.destroy\(/);
});
test('OCR function parses as JavaScript',()=>{
 const end=source.indexOf('\n}')+2;
 assert.ok(end>2);
 new vm.Script(source.slice(0,end));
});
test('PDF OCR button is not disabled solely for PDF format',()=>{
 assert.match(html,/ocr\.disabled=!selected\.url\|\|ocrBusy/);
});
test('document removal requires confirmation and retains stored file metadata',()=>{
 assert.match(html,/if\(!confirm\('Noņemt dokumentu/);
 assert.match(html,/doc\.archived=true/);
 assert.match(html,/delete doc\.archived/);
 assert.match(html,/doc\.createdTransactionId\|\|doc\.status==='ready'/);
 assert.match(html,/companyDocs\.filter\(d=>!d\.archived\)/);
});

test('OCR failed save restores previous extracted data',async()=>{const doc={id:'d',url:'blob:test',type:'image/png',ocrText:'old',extracted:{total:'10'}};const nodes={};let synced=false,terminated=false;const ctx=vm.createContext({documents:[doc],selectedDocumentId:'d',ocrBusy:false,$:id=>nodes[id]??(nodes[id]={}),window:{Tesseract:{createWorker:async()=>({recognize:async()=>({data:{text:'new'}}),terminate:async()=>{terminated=true}})}},parseReceiptText:()=>({total:'20'}),saveDocumentState:async()=>{throw Error('save failed')},syncDocumentsToDb:()=>{synced=true},msg:()=>{},renderDocuments:()=>{}});vm.runInContext(source.slice(0,source.indexOf('\n}')+2)+';globalThis.run=runDocumentOcr',ctx);await ctx.run();assert.equal(doc.ocrText,'old');assert.equal(doc.extracted.total,'10');assert.ok(synced&&terminated);assert.equal(ctx.ocrBusy,false)});

import {parseMoneyCents} from '../lib/vat.js';
async function convert(total,date){
 const doc={id:'d',company:'a',name:'receipt',extracted:{merchant:'Test',documentNo:'1',date,total}};
 const db={current:'a',transactions:[]};
 const context={db,documents:[doc],selectedDocumentId:'d',parseMoneyCents,ensureExtracted:d=>d.extracted,
  structuredClone,crypto:{randomUUID:()=> 't'},previewMode:true,msg(){},syncDocumentsToDb(){},render(){},renderDocuments(){},showView(){}};
 vm.runInNewContext(html.split('\n').filter(l=>l.startsWith('function normalizedReceiptDate(')||l.startsWith('async function createDocumentTransaction(')).join('\n'),context);
 await context.createDocumentTransaction();
 return db.transactions[0];
}
test('receipt conversion rejects impossible dates in both formats',async()=>{
 for(const date of ['2026-02-31','31.02.2026','2025-02-29'])assert.equal(await convert('10',date),undefined,date);
 assert.equal((await convert('10','29.02.2024')).date,'2024-02-29');
});
test('receipt conversion validates cents before creating an expense',async()=>{
 for(const amount of ['1 2','1e3','1.999','0.001','-1','0'])assert.equal(await convert(amount,'2026-12-01'),undefined,amount);
 assert.equal((await convert('1 234,56','2026-12-01')).amount,-1234.56);
});

test('inbox, archive and preview follow the selected company',()=>{
 const ui={};
 const documents=['a','b'].flatMap(company=>[false,true].map(archived=>({
  company,archived,id:company+archived,name:company+'-file',size:10,type:'image/png',extracted:{}
 })));
 const context={ocrBusy:false,previewMode:false,documents,db:{current:'b'},selectedDocumentId:'afalse',showArchive:false,
  renderVatSummary(){},esc:String,fileSize:String,ensureExtracted:d=>d.extracted,
  document:{querySelectorAll:()=>[]},$:id=>ui[id]??={querySelectorAll:()=>[],classList:{add(){},toggle(){},remove(){}}}};
 vm.runInNewContext(html.split('\n').find(l=>l.startsWith('function renderDocuments(')),context);
 for(const archived of [false,true]){
  context.showArchive=archived;
  context.renderDocuments();
  assert.equal(context.selectedDocumentId,'b'+archived);
  assert.doesNotMatch(ui.documentRows.innerHTML,/a-file/);
  assert.equal(ui.documentCount.textContent,'1 dokuments');
 }
 context.db.current='c';
 context.renderDocuments();
 assert.equal(context.selectedDocumentId,null);
 assert.equal(ui.documentCount.textContent,'0 dokumenti');
});
