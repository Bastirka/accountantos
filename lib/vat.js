// Arithmetic only; tax rate selection and deductibility require accountant review.
export function calculateVat(cents,rate,mode='net'){
 if(!Number.isSafeInteger(cents)||Math.abs(cents)>100000000000)throw new RangeError('Invalid amount in cents');
 if(![0,5,12,21].includes(rate))throw new RangeError('Unsupported VAT rate');
 if(!['net','gross'].includes(mode))throw new RangeError('Invalid calculation mode');
 const round=(n,d)=>Math.sign(n)*Math.floor((Math.abs(n)+d/2)/d);
 if(mode==='net'){const vat=round(cents*rate,100);return {net:cents,vat,gross:cents+vat}}
 const vat=round(cents*rate,100+rate);return {net:cents-vat,vat,gross:cents};
}

export function parseMoneyCents(value){
 const input=String(value??'').trim();
 if(!/^-?(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/.test(input))return null;
 const s=input.replace(/[ \u00a0\u202f]/g,'').replace(',','.');
 const n=Math.round(Number(s)*100);return Number.isSafeInteger(n)&&Math.abs(n)<=100000000000?n:null;
}
export function summarizeDocumentVat(documents,company,month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new RangeError('Invalid month');
 const result={net:0,vat:0,gross:0,count:0,excluded:0};
 for(const d of documents){
  if(d.company!==company||d.archived||d.status!=='ready'||!String(d.vatDate||'').startsWith(month+'-'))continue;
  const date=String(d.vatDate),parts=date.split('-').map(Number),parsed=new Date(date+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||parsed.getUTCFullYear()!==parts[0]||parsed.getUTCMonth()+1!==parts[1]||parsed.getUTCDate()!==parts[2]){result.excluded++;continue}
  const e=d.extracted||{},net=parseMoneyCents(e.net),vat=parseMoneyCents(e.vat),gross=parseMoneyCents(e.total);
  if(net===null||vat===null||gross===null||net+vat!==gross){result.excluded++;continue}
  result.net+=net;result.vat+=vat;result.gross+=gross;result.count++;
 }
 return result;
}

export function vatSummaryCsv(summary,month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new RangeError('Invalid month');
 const money=n=>(n/100).toFixed(2).replace('.',',');
 return '\uFEFFMēnesis;Bez PVN;PVN;Kopā;Dokumenti;Neatbilstoši\r\n'+[month,money(summary.net),money(summary.vat),money(summary.gross),summary.count,summary.excluded].join(';')+'\r\n';
}
