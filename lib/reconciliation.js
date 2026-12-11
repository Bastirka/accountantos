const cents=n=>Math.round(Math.abs(n)*100);
const validAmount=n=>Number.isFinite(n)&&Math.abs(n)<=1e9&&Math.abs(n*100-Math.round(n*100))<0.00001;
const directionMatches=(t,i)=>i.direction==='purchase'?t.amount<0:i.direction==='sale'?t.amount>0:false;
export function remaining(invoice,transactions,excludeId){
 return cents(invoice.total)-transactions.filter(t=>t.company===invoice.company&&t.id!==excludeId&&t.reviewStatus==='approved'&&t.matchedInvoiceId===invoice.id).reduce((sum,t)=>sum+cents(t.amount),0);
}
export function canAllocate(t,i,transactions){
 return !!i&&t.company===i.company&&validAmount(t.amount)&&validAmount(i.total)&&i.total>0&&directionMatches(t,i)&&cents(t.amount)>0&&cents(t.amount)<=remaining(i,transactions,t.id);
}
export function validateAllocations(payload){
 const ids=new Set(), invoices=new Map(), sources=new Set(),bankIds=new Set(),allocated=new Map();
 for(const i of payload.invoices){if(invoices.has(i.id)||(i.direction!=null&&!['purchase','sale'].includes(i.direction)))return false;invoices.set(i.id,i)}
 for(const t of payload.transactions){
  if(ids.has(t.id))return false;ids.add(t.id);
  if(t.bankTransactionId!=null){if(typeof t.bankTransactionId!=='string'||!t.bankTransactionId.trim()||t.bankTransactionId.length>200)return false;const key=JSON.stringify([t.company,t.bankTransactionId.trim()]);if(bankIds.has(key))return false;bankIds.add(key)}
  if(t.sourceDocumentId){const key=JSON.stringify([t.company,t.sourceDocumentId]);if(sources.has(key))return false;sources.add(key)}
  if(t.matchedInvoiceId!=null){
   const i=invoices.get(t.matchedInvoiceId);
   if(t.reviewStatus!=='approved'||!i||t.company!==i.company||!validAmount(t.amount)||!validAmount(i.total)||i.total<=0||!directionMatches(t,i)||cents(t.amount)<=0)return false;
   const sum=(allocated.get(i.id)||0)+cents(t.amount);
   if(sum>cents(i.total))return false;
   allocated.set(i.id,sum);
  }
 }
 return true;
}
