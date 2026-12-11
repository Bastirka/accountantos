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
 assert.match(html,/documents\.filter\(d=>!d\.archived\)/);
});
