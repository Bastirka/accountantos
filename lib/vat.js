// Arithmetic only; tax rate selection and deductibility require accountant review.
export function calculateVat(cents,rate,mode='net'){
 if(!Number.isSafeInteger(cents)||Math.abs(cents)>100000000000)throw new RangeError('Invalid amount in cents');
 if(![0,5,12,21].includes(rate))throw new RangeError('Unsupported VAT rate');
 if(!['net','gross'].includes(mode))throw new RangeError('Invalid calculation mode');
 const round=(n,d)=>Math.sign(n)*Math.floor((Math.abs(n)+d/2)/d);
 if(mode==='net'){const vat=round(cents*rate,100);return {net:cents,vat,gross:cents+vat}}
 const vat=round(cents*rate,100+rate);return {net:cents-vat,vat,gross:cents};
}
