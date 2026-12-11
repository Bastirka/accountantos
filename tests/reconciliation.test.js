import test from 'node:test';
import assert from 'node:assert/strict';
import {remaining,canAllocate,validateAllocations} from '../lib/reconciliation.js';
const i={id:'i',company:'a',direction:'sale',total:121};
const t={id:'t',company:'a',amount:60,reviewStatus:'approved',matchedInvoiceId:'i'};
test('partial payments reduce balance',()=>{assert.equal(remaining(i,[t]),6100);assert.ok(canAllocate({...t,id:'t2',amount:61},i,[t]))});
test('overpayment and cross-company allocation rejected',()=>{assert.equal(canAllocate({...t,id:'t2',amount:62},i,[t]),false);assert.equal(canAllocate({...t,company:'b'},i,[]),false)});
test('duplicate ids and document sources rejected',()=>{assert.equal(validateAllocations({invoices:[i],transactions:[t,t]}),false);assert.equal(validateAllocations({invoices:[i],transactions:[{...t,sourceDocumentId:'d'},{...t,id:'t2',sourceDocumentId:'d'}]}),false)});
test('approved allocations cannot exceed invoice total',()=>{assert.equal(validateAllocations({invoices:[i],transactions:[t,{...t,id:'t2',amount:62}]}),false);assert.equal(validateAllocations({invoices:[i],transactions:[t,{...t,id:'t2',amount:61}]}),true)});
test('unapproved or missing invoice links rejected',()=>{assert.equal(validateAllocations({invoices:[i],transactions:[{...t,reviewStatus:'pending'}]}),false);assert.equal(validateAllocations({invoices:[],transactions:[t]}),false)});

test('payment direction must be explicit and consistent',()=>{assert.equal(canAllocate(t,{...i,direction:undefined},[]),false);assert.equal(canAllocate({...t,amount:-60},i,[]),false);assert.equal(canAllocate({...t,amount:-60},{...i,direction:'purchase'},[]),true)});
test('bank identifiers are unique within company',()=>{assert.equal(validateAllocations({invoices:[i],transactions:[{...t,bankTransactionId:'bank-1'},{...t,id:'t2',bankTransactionId:'bank-1'}]}),false)});
test('fractional cents rejected',()=>assert.equal(canAllocate({...t,amount:1.001},i,[]),false));

test('large batches of partial payments validate without repeated scans',()=>{const transactions=Array.from({length:20000},(_,n)=>({...t,id:'t'+n,amount:0.01}));const invoice={...i,total:200};assert.equal(validateAllocations({invoices:[invoice],transactions}),true);assert.equal(validateAllocations({invoices:[{...invoice,total:199.99}],transactions}),false)});
test('mixed invoice allocations remain independent',()=>{const j={...i,id:'j',company:'b',direction:'purchase',total:60};const p={...t,id:'p',company:'b',matchedInvoiceId:'j',amount:-60};assert.equal(validateAllocations({invoices:[i,j],transactions:[t,p]}),true);assert.equal(validateAllocations({invoices:[i,j],transactions:[t,{...p,company:'a'}]}),false)});
