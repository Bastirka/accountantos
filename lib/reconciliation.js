const cents=n=>Math.round(Math.abs(n)*100);
export function remaining(invoice,transactions,excludeId){
 return cents(invoice.total)-transactions.filter(t=>t.company===invoice.company&&t.id!==excludeId&&t.reviewStatus==='approved'&&t.matchedInvoiceId===invoice.id).reduce((sum,t)=>sum+cents(t.amount),0);
}
export function canAllocate(t,i,transactions){
 return !!i&&t.company===i.company&&Number.isFinite(t.amount)&&Number.isFinite(i.total)&&cents(t.amount)>0&&cents(t.amount)<=remaining(i,transactions,t.id);
}
export function validateAllocations(payload){
 const ids=new Set(), invoices=new Map(), sources=new Set();
 for(const i of payload.invoices){if(invoices.has(i.id))return false;invoices.set(i.id,i)}
 for(const t of payload.transactions){
  if(ids.has(t.id))return false;ids.add(t.id);
  if(t.sourceDocumentId){const key=JSON.stringify([t.company,t.sourceDocumentId]);if(sources.has(key))return false;sources.add(key)}
  if(t.matchedInvoiceId!=null&&(t.reviewStatus!=='approved'||!canAllocate(t,invoices.get(t.matchedInvoiceId),payload.transactions)))return false;
 }
 return true;
}
