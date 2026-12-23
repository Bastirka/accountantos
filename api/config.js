// This endpoint intentionally exposes only the browser-safe Supabase URL and
// publishable key. Secrets remain server-only in _lib.js.
export default function handler(req,res){
 if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
 const url=process.env.SUPABASE_URL;
 const key=process.env.SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key||!key.startsWith('sb_publishable_'))return res.status(503).json({error:'Application authentication is not configured'});
 res.setHeader('Cache-Control','no-store');
 res.status(200).json({url,key});
}
