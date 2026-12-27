import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateVat,parseMoneyCents,summarizeDocumentVat,vatSummaryCsv} from '../lib/vat.js';
test('standard VAT from net',()=>assert.deepEqual(calculateVat(10000,21),{net:10000,vat:2100,gross:12100}));
test('VAT extracted from gross',()=>assert.deepEqual(calculateVat(12100,21,'gross'),{net:10000,vat:2100,gross:12100}));
test('reduced and zero rates',()=>{for(const rate of [0,5,12])assert.equal(calculateVat(10000,rate).vat,rate*100)});
test('credit notes round symmetrically',()=>assert.deepEqual(calculateVat(-50,21),{net:-50,vat:-11,gross:-61}));
test('reject invalid inputs',()=>{assert.throws(()=>calculateVat(1.5,21));assert.throws(()=>calculateVat(100,99));assert.throws(()=>calculateVat(100,21,'bad'))});

test('money parser rejects empty and ambiguous values',()=>{assert.equal(parseMoneyCents('1 234,56'),123456);assert.equal(parseMoneyCents(''),null);assert.equal(parseMoneyCents('1.234'),null)});
test('monthly summary isolates company and excludes invalid or unreviewed records',()=>{
 const d={company:'a',status:'ready',vatDate:'2026-12-01',extracted:{net:'100',vat:'21',total:'121'}};
 assert.deepEqual(summarizeDocumentVat([d,{...d,company:'b'},{...d,archived:true},{...d,status:'review'},{...d,vatDate:'2026-11-01'},{...d,extracted:{...d.extracted,total:'120'}}],'a','2026-12'),{net:10000,vat:2100,gross:12100,count:1,excluded:1});
});

test('VAT export uses Latvian decimal formatting and UTF-8 BOM',()=>{
 const csv=vatSummaryCsv({net:10000,vat:2100,gross:12100,count:1,excluded:0},'2026-12');
 assert.equal(csv.charCodeAt(0),0xfeff);assert.ok(csv.includes('2026-12;100,00;21,00;121,00;1;0'));
 assert.throws(()=>vatSummaryCsv({},'2026-13'));
});

test('VAT summary rejects impossible calendar dates',()=>{const d={company:'a',status:'ready',vatDate:'2026-02-30',extracted:{net:'100',vat:'21',total:'121'}};assert.deepEqual(summarizeDocumentVat([d],'a','2026-02'),{net:0,vat:0,gross:0,count:0,excluded:1});assert.equal(summarizeDocumentVat([{...d,vatDate:'2028-02-29'}],'a','2028-02').count,1)});

test('money parser accepts grouped thousands but never joins separate amounts',()=>{
 for(const value of ['1 2','10 20','1 234 56','12,3 4','12\n345','1\t234','1234 567']){
  assert.equal(parseMoneyCents(value),null,value);
 }
 for(const space of [' ','\u00a0','\u202f']){
  assert.equal(parseMoneyCents(' -1'+space+'234'+space+'567,89 '),-123456789);
 }
});
