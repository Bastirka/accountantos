import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseMoneyCents} from '../lib/vat.js';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const ctx=vm.createContext({parseMoneyCents});
vm.runInContext(html.split('\n').find(line=>line.startsWith('function normalizedReceiptDate('))+'\n'+
 html.slice(html.indexOf('function manualEntry('),html.indexOf("$('addTransaction').onclick")),ctx);
const fields={description:'  Supplies ',reference:' INV-2 ',direction:'expense',date:'2024-02-29',amount:'1 234,56'};
test('manual entries preserve the company, trim fields and apply direction once',()=>{
 const row=ctx.manualEntry(fields,'company');
 assert.equal(row.amount,-1234.56);
 assert.equal(row.company,'company');
 assert.equal(row.description,'Supplies');
 assert.equal(row.reference,'INV-2');
 assert.equal(row.reviewStatus,'pending');
 assert.equal(ctx.manualEntry({...fields,direction:'income',amount:'0.01'},'company').amount,0.01);
});
test('manual entries require an explicit direction, valid date, description and positive whole cents',()=>{
 for(const patch of [{date:'2026-02-29'},{direction:'other'},{description:'  '},...['0','-1','1 2','0.001','1e2'].map(amount=>({amount}))]){
  assert.throws(()=>ctx.manualEntry({...fields,...patch},'company'));
 }
});
