import Stripe from 'stripe';
import {createClient} from '@supabase/supabase-js';
const required=(key)=>{const v=process.env[key];if(!v)throw new Error('Missing server setting: '+key);return v};
export function stripe(){return new Stripe(required('STRIPE_SECRET_KEY'))}
const supabaseSecret=()=>process.env.SUPABASE_SECRET_KEY||(process.env.VERCEL_ENV==='preview'?process.env.SUPABASE_SECRET:undefined)||required('SUPABASE_SECRET_KEY');
export function admin(){return createClient(required('SUPABASE_URL'),supabaseSecret(),{auth:{persistSession:false,autoRefreshToken:false}})}
export async function authorized(req,scope){const header=req.headers.authorization||'';const match=/^Bearer (.+)$/i.exec(header);if(!match)throw Object.assign(new Error('Sign in required'),{httpStatus:401});const client=createClient(required('SUPABASE_URL'),required('SUPABASE_PUBLISHABLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});const {data,error}=await client.auth.getUser(match[1]);if(error||!data.user)throw Object.assign(new Error('Invalid session'),{httpStatus:401});
 const result=await admin().rpc('consume_api_request',{p_user:data.user.id,p_scope:scope});
 if(result.error||typeof result.data!=='boolean')throw Object.assign(new Error('Rate limit service unavailable'),{httpStatus:503});
 if(!result.data)throw Object.assign(new Error('Too many requests'),{httpStatus:429});
 return data.user
}
export function handleError(res,e){const status=e.httpStatus||500;if(status===429)res.setHeader('Retry-After','60');res.status(status).json({error:status===500?'Server configuration or billing error':e.message});if(status===500)console.error('Billing API error:',e.message)}
export function origin(){return required('APP_URL').replace(/\/$/,'')}
export async function account(userId){const {data,error}=await admin().from('billing_accounts').select('*').eq('user_id',userId).maybeSingle();if(error)throw error;return data}
export async function persist(userId,values){const {error}=await admin().from('billing_accounts').upsert({user_id:userId,...values,updated_at:new Date().toISOString()},{onConflict:'user_id'});if(error)throw error}
export async function claimCheckout(userId,token){const {data,error}=await admin().rpc('claim_checkout_lock',{p_user_id:userId,p_token:token});if(error)throw error;return data?.[0]||data}
export async function saveCheckoutSession(userId,token,sessionId){const {data,error}=await admin().rpc('save_checkout_session',{p_user_id:userId,p_token:token,p_session_id:sessionId});if(error)throw error;if(!data)throw new Error('Checkout lock expired before session was saved')}
export async function releaseCheckout(userId,token){const {error}=await admin().rpc('release_checkout_lock',{p_user_id:userId,p_token:token});if(error)throw error}
export async function claimWebhookEvent(eventId,eventType){const {data,error}=await admin().rpc('claim_webhook_event',{p_event_id:eventId,p_event_type:eventType});if(error)throw error;return data?.[0]||data}
export async function completeWebhookEvent(eventId){const {error}=await admin().rpc('complete_webhook_event',{p_event_id:eventId});if(error)throw error}
export async function failWebhookEvent(eventId,message){const {error}=await admin().rpc('fail_webhook_event',{p_event_id:eventId,p_error:message.slice(0,500)});if(error)throw error}
export function tierFromPrice(price){for(const tier of ['STARTER','PROFESSIONAL','AGENCY']){if(process.env['STRIPE_PRICE_'+tier]===price)return tier.toLowerCase()}return null}
export function ready(){return ['SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_PUBLISHABLE_KEY','STRIPE_SECRET_KEY','APP_URL','STRIPE_PRICE_STARTER','STRIPE_PRICE_PROFESSIONAL','STRIPE_PRICE_AGENCY'].every(k=>k==='SUPABASE_SECRET_KEY'?!!(process.env.SUPABASE_SECRET_KEY||(process.env.VERCEL_ENV==='preview'&&process.env.SUPABASE_SECRET)):!!process.env[k])}
