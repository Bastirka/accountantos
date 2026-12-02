import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('DOM identifiers are unique',()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
 const counts=new Map();
 for(const id of ids)counts.set(id,(counts.get(id)||0)+1);
 const duplicates=[...counts].filter(([,count])=>count>1).map(([id])=>id);
 assert.deepEqual(duplicates,[]);
});
test('receipt OCR supports PDF first-page rendering',()=>{\n assert.match(html,/async function ocrSource\\(doc\\)/);\n assert.match(html,/pdfjs\\.getDocument\\(\\{data:await response\\.arrayBuffer\\(\\)\\}\\)/);\n assert.match(html,/pdf\\.getPage\\(1\\)/);\n assert.match(html,/worker\\.recognize\\(await ocrSource\\(doc\\)\\)/);\n assert.doesNotMatch(html,/ocr\\.disabled=!selected\\.url\\|\\|selected\\.type===.application\\/pdf./);\n});\n