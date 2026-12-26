import {stripe,admin,persist,tierFromPrice,releaseCheckout,claimWebhookEvent,completeWebhookEvent,failWebhookEvent} from './_lib.js';
export const config={api:{bodyParser:false}};
async function raw(req){const parts=[];let size=0;for await(const chunk of req){const part=Buffer.from(chunk);size+=part.length;if(size>1024*1024)throw Error('Webhook body too large');parts.push(part)}return Buffer.concat(parts)}
async function saveSubscription(subscription){
 const customerId=typeof subscription.customer==='string'?subscription.customer:subscription.customer?.id;
 if(!customerId)throw Error('Subscription missing customer');
 const db=admin();
 const {data:found,error}=await db.from('billing_accounts').select('user_id').eq('stripe_customer_id',customerId).maybeSingle();
 if(error)throw error;
 const userId=found?.user_id;
 if(!userId)throw Error('Unrecognized subscription customer '+customerId);
 if(found?.user_id&&subscription.metadata?.user_id&&found.user_id!==subscription.metadata.user_id)throw Error('Customer ownership mismatch');
 const price=subscription.items?.data?.[0]?.price?.id||null;
 const end=subscription.items?.data?.[0]?.current_period_end??subscription.current_period_end;
 await persist(userId,{stripe_customer_id:customerId,stripe_subscription_id:subscription.id,stripe_price_id:price,plan:tierFromPrice(price),status:subscription.status,current_period_end:end?new Date(end*1000).toISOString():null});
}
async function syncInvoice(invoice){
 // In newer Stripe API versions subscription linkage may be in invoice.parent.
 const sub=invoice.parent?.subscription_details?.subscription||invoice.subscription;
 const subscriptionId=typeof sub==='string'?sub:sub?.id;
 if(subscriptionId)await saveSubscription(await stripe().subscriptions.retrieve(subscriptionId));
}
export default async function handler(req,res){
 if(req.method!=='POST')return res.status(405).end();
 if(!process.env.STRIPE_WEBHOOK_SECRET)return res.status(503).end('Webhook not configured');
 let event;
 try{event=stripe().webhooks.constructEvent(await raw(req),req.headers['stripe-signature'],process.env.STRIPE_WEBHOOK_SECRET)}
 catch(e){console.error('Invalid Stripe signature');return res.status(400).json({error:'Invalid signature'})}
 let claimed=false;
 try{
  const claim=await claimWebhookEvent(event.id,event.type);
  if(!claim?.claimed){
   if(claim?.status==='processed')return res.status(200).json({received:true,duplicate:true});
   return res.status(500).json({error:'Webhook event is already being processed; Stripe should retry'});
  }
  claimed=true;
  switch(event.type){
   case 'customer.subscription.created':
   case 'customer.subscription.updated':
   case 'customer.subscription.deleted':
    // Resolve the current Stripe state to avoid an older retried webhook reverting entitlements.
    await saveSubscription(await stripe().subscriptions.retrieve(event.data.object.id));break;
   case 'checkout.session.completed':
   case 'checkout.session.async_payment_succeeded':{
    const session=event.data.object;
    if(session.mode==='subscription'&&session.subscription)await saveSubscription(await stripe().subscriptions.retrieve(session.subscription));
    break;
   }
   case 'checkout.session.expired':{
    const session=event.data.object;
    if(session.client_reference_id&&session.metadata?.checkout_lock_token)await releaseCheckout(session.client_reference_id,session.metadata.checkout_lock_token);
    break;
   }
   case 'invoice.paid':
   case 'invoice.payment_failed':
    await syncInvoice(event.data.object);break;
  }
  await completeWebhookEvent(event.id);
  return res.status(200).json({received:true})
 }catch(e){
  if(claimed)try{await failWebhookEvent(event.id,e.message||'Webhook processing failed')}catch(auditError){console.error('Stripe webhook audit update failed:',event.id,auditError.message)}
  console.error('Stripe webhook processing failed:',event.id,event.type,e.message);return res.status(500).json({error:'Processing failed; Stripe will retry'})
 }
}
