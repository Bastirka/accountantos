import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const from=html.indexOf('function parseCSV(src)'),to=html.indexOf("$('import').onclick",from);
assert.ok(from>=0&&to>from,'CSV parser not found');
const ctx=vm.createContext({String,Set,Object,Error});
vm.runInContext(html.slice(from,to)+';globalThis.parseCSV=parseCSV',ctx);
const parse=x=>ctx.parseCSV(x);

test('CSV supports quoted delimiters, escaped quotes and multiline records',()=>{
 const rows=parse('date,description,amount,reference\r\n2026-11-18,"Service, fee\nsecond line",10.25,"INV-""100"""');
 assert.equal(rows.length,1);
 assert.equal(rows[0].description,'Service, fee\nsecond line');
 assert.equal(rows[0].reference,'INV-"100"');
});
test('CSV parses semicolon separated Latvian bank exports and BOM',()=>{
 const rows=parse('\uFEFFdate;description;amount;reference\r\n2026-11-18;Bankas maksa;1,50;REF');
 assert.equal(rows.length,1);
 assert.equal(rows[0].amount,'1,50');
});
test('CSV rejects unclosed quotes',()=>{
 assert.throws(()=>parse('date,description\n2026-11-18,"unfinished'),/neaizvērtas pēdiņas/);
});
test('CSV rejects missing or extra fields instead of silently shifting data',()=>{
 assert.throws(()=>parse('date,description,amount\n2026-11-18,payment'),/kolonnas/);
 assert.throws(()=>parse('date,description\n2026-11-18,payment,extra'),/kolonnas/);
});
test('CSV rejects duplicated headers',()=>{
 assert.throws(()=>parse('date,date\n2026-11-18,x'),/dublēti/);
});
test('Empty CSV has no data',()=>assert.equal(parse('  ').length,0));

test('bank identifier header normalizes to lowercase',()=>assert.equal(parse('date,description,amount,reference,bankTransactionId\n2026-12-01,Payment,10,REF,BANK-1')[0].banktransactionid,'BANK-1'));
test('import maps only allowed fields and validates money',()=>{assert.match(html,/const amountCents=parseMoneyCents\(record\[numeric\]\)/);assert.match(html,/Object\.fromEntries\(fields\.map\(k=>\[k,k===numeric\?amount:record\[k\]\]\)\)/);assert.match(html,/record\.banktransactionid/)});

import {parseMoneyCents} from '../lib/vat.js';
import {randomUUID} from 'node:crypto';

function bankImport(decide=ui=>ui.csvConfirm.onclick()){
 const db={current:'a',transactions:[]};
 const ui={import:{},csv:{},importType:{value:'transactions'}};
 const element=()=>({style:{},children:[],append(child){this.children.push(child)},replaceChildren(){this.children=[]},focus(){}});
 Object.assign(ui,{csvReview:{showModal(){queueMicrotask(()=>decide(ui,db))},close(){}},csvList:element(),csvSummary:element(),csvConfirm:element(),csvCancel:element()});
 const context={db,user:{},workspaceRevision:1,document:{createElement:element},fmt:String,$:id=>ui[id],parseCSV:parse,parseMoneyCents,structuredClone,crypto:{randomUUID},
  save:async()=>{},render(){},msg(message,error){if(error)throw Error(message)}};
 vm.runInNewContext(html.slice(to,html.indexOf("$('sample').onclick",to)),context);
 return {db,async run(...ids){
  const rows=ids.map(id=>'2026-12-01,Payment,10,REF,'+id);
  ui.csv.files=[{text:async()=>['date,description,amount,reference,bankTransactionId',...rows].join('\n')}];
  await ui.import.onclick();
 }};
}
test('distinct bank IDs survive identical details and repeated imports',async()=>{
 const {db,run}=bankImport();
 await run('A','A','B');
 assert.deepEqual(db.transactions.map(t=>t.bankTransactionId),['A','B']);
 await run('B','A','C');
 assert.deepEqual(db.transactions.map(t=>t.bankTransactionId),['A','B','C']);
 db.current='b';
 await run('A');
 assert.equal(db.transactions.length,4);
});
test('missing bank IDs retain the details fallback in either import order',async()=>{
 for(const ids of [['','A'],['A',''],['','']]){
  const {db,run}=bankImport();
  await run(...ids);
  await run(...ids);
  assert.equal(db.transactions.length,1);
 }
});
test('cancel leaves the workspace unchanged before and after preview',async()=>{
 const {db,run}=bankImport((ui,state)=>{
  assert.equal(state.transactions.length,0);
  ui.csvCancel.onclick();
 });
 await run('A','B');
 assert.equal(db.transactions.length,0);
});
test('only uncertain matches can be explicitly added',async()=>{
 const {db,run}=bankImport(ui=>{
  const [fresh,locked,possible]=ui.csvList.children;
  assert.equal(fresh.children.length,1);
  assert.equal(locked.children.length,1);
  assert.match(ui.csvSummary.textContent,/Importēs: 1/);
  const check=possible.children[0];
  assert.equal(check.type,'checkbox');
  check.checked=true;
  check.onchange();
  assert.match(ui.csvSummary.textContent,/Importēs: 2/);
  ui.csvConfirm.onclick();
 });
 await run('A','A','');
 assert.equal(db.transactions.length,2);
});
test('company switch invalidates an open preview',async()=>{
 const {db,run}=bankImport((ui,state)=>{state.current='b';ui.csvConfirm.onclick()});
 await assert.rejects(run('A'),/Dati mainījušies/);
 assert.equal(db.transactions.length,0);
});
