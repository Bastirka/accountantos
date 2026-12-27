import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const a=html.indexOf('function referenceHasInvoice('),b=html.indexOf('function render()',a);
assert.ok(a>=0&&b>a,'matching functions must exist');
const db={current:'c1',invoices:[]};
const ctx=vm.createContext({db,Math,Number,String});
vm.runInContext(html.slice(a,b)+';globalThis.referenceHasInvoice=referenceHasInvoice;globalThis.match=match;',ctx);
test('Invoice reference must not match longer invoice number',()=>{
 assert.equal(ctx.referenceHasInvoice('PAYMENT INV-100','INV-10'),false);
 assert.equal(ctx.referenceHasInvoice('PAYMENT INV-10','INV-10'),true);
});
test('Unique invoice matching requires exact amount and company',()=>{
 db.invoices=[{company:'c1',number:'INV-10',total:100},{company:'c2',number:'INV-12',total:100}];
 assert.equal(ctx.match({reference:'paid INV-10',amount:100})?.number,'INV-10');
 assert.equal(ctx.match({reference:'paid INV-10',amount:101}),null);
});
test('Ambiguous invoice references are never auto-selected',()=>{
 db.invoices=[{company:'c1',number:'INV-10',total:100},{company:'c1',number:'INV-11',total:100}];
 assert.equal(ctx.match({reference:'INV-10 INV-11',amount:100}),null);
});

import {canAllocate,remaining} from '../lib/reconciliation.js';
function inspectPayment(transactions=[],payment={}){
 const invoices=['INV-10','INV-11'].map(number=>({id:number,number,company:'c1',direction:'sale',total:100}));
 const elements={inspectorBody:{append(){}},approveMatch:{},rejectMatch:{}};
 const picker={setAttribute(){}};
 const scope=vm.createContext({db:{current:'c1',invoices,transactions},referenceHasInvoice:ctx.referenceHasInvoice,
  canAllocate,remaining,document:{createElement:()=>picker},$:id=>elements[id],esc:String,fmt:String});
 vm.runInContext(html.slice(html.indexOf('function referenceCandidate('),html.indexOf('function renderInspector('))+
  html.split('\n').find(line=>line.startsWith('function renderInspector(')),scope);
 scope.renderInspector({id:'new',company:'c1',reference:'INV-10 INV-11',amount:100,...payment});
 return {picker,get disabled(){return elements.approveMatch.disabled},body:elements.inspectorBody.innerHTML};
}
test('inspector requires a choice for two eligible invoices',()=>{
 const view=inspectPayment();
 assert.equal(view.picker.value,'');
 assert.equal(view.disabled,true);
 assert.match(view.body,/Vairāki rēķini/);
 view.picker.value='INV-11';
 view.picker.onchange();
 assert.equal(view.disabled,false);
});
test('inspector uses the outstanding balance after partial payments',()=>{
 const paid=[{id:'old',company:'c1',amount:60,reviewStatus:'approved',matchedInvoiceId:'INV-10'}];
 const view=inspectPayment(paid,{reference:'INV-10',amount:40});
 assert.equal(view.picker.value,'INV-10');
 assert.match(view.body,/Atlikums pēc maksājuma<\/span><strong>0</);
 assert.equal(inspectPayment(paid,{reference:'INV-10',amount:40.01}).disabled,true);
});
