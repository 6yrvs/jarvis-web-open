// Opt-in only. Personal browser vaults and the owner's login are never funding sources.
// Restrict shared billing to the live origin, including after rollback or redeployment.
// Shared access requires one explicitly configured HTTPS origin and a database.
function sharedOrigin(env){
 const origin=env.JARVIS_PUBLIC_ORIGIN??SITE_DEFAULTS.origin;
 if(typeof origin!=='string'||!origin.startsWith('https://'))return '';
 try{
   const url=new URL(origin);
   return url.origin===origin&&url.hostname&&!url.hostname.includes('*')?origin:'';
 }catch{return ''}
}
function siteVoice(env){
 const id=env.JARVIS_VOICE_ID??SITE_DEFAULTS.voiceId;
 return typeof id==='string'&&/^[0-9a-f]{32}$/i.test(id)?id:'';
}
const usageTables=new WeakSet();
const quotas={
 chat:{setting:'JARVIS_CHAT_LIMIT',daily:120,network:24},
 mic:{setting:'JARVIS_MIC_LIMIT',daily:60,network:12},
 speech:{setting:'JARVIS_SPEECH_LIMIT',daily:12000,network:2400}
};
function dailyLimit(env,kind){
 const {daily,setting}=quotas[kind];
 const raw=env[setting];
 if(raw==null)return daily;
 // An invalid explicit cap must not silently authorise spending.
 return /^\d{1,7}$/.test(raw)?Number(raw):0;
}
function available(req,env){
 const off={groq:false,fish:false};
 if(!env.JARVIS_ACCOUNTS||new URL(req.url).origin!==sharedOrigin(env))return off;
 const g=env.JARVIS_GROQ_KEY,f=env.JARVIS_FISH_KEY;
 const usable=k=>typeof k==='string'&&/^[a-zA-Z0-9_.~-]{12,512}$/.test(k)&&k!==env.JARVIS_PASSWORD;
 if(g&&g===f)return off;
 return {
   groq:usable(g)&&!/^sk-fish-/i.test(g)&&dailyLimit(env,'chat')>0,
   fish:!!siteVoice(env)&&usable(f)&&!/^gsk_/i.test(f)&&dailyLimit(env,'speech')>0
 };
}
function sharedConfig(path,req,env){
 const enabled=available(req,env);
 if(path==='speak'){
   if(!enabled.fish)return null;
   // The site key must never use a visitor-supplied engine or retry on a paid tier.
   return {shared:true,fish:env.JARVIS_FISH_KEY,voice:siteVoice(env),engine:'s3-pro-free'};
 }
 if(!enabled.groq)return null;
 return {shared:true,groq:env.JARVIS_GROQ_KEY,model:'openai/gpt-oss-120b',stt:'whisper-large-v3-turbo'};
}
async function ensureUsage(db){
 if(usageTables.has(db))return;
 await db.prepare('CREATE TABLE IF NOT EXISTS shared_usage (day INTEGER NOT NULL, bucket TEXT NOT NULL, visitor TEXT NOT NULL, units INTEGER NOT NULL, PRIMARY KEY(day,bucket,visitor))').run();
 usageTables.add(db);
}
const todayUTC=()=>Math.floor(Date.now()/86400000);
async function reserve(env,req,kind,units,ownerAI=false){
 const db=env.JARVIS_ACCOUNTS,day=todayUTC();
 const total=dailyLimit(env,kind),perNetwork=Math.min(total,quotas[kind].network);
 const label={chat:'AI',mic:'transcription',speech:'voice'}[kind];
 if(!total)return fail('Shared '+label+' is switched off.',503);
 // An explicit off switch still applies. Owner activity never draws on visitor allowances.
 if(ownerAI===true)return null;
 const exhausted=()=>fail('The shared '+label+' limit for this network or site has been reached. It resets at midnight UTC.',429);
 if(units>perNetwork)return exhausted();
 try{
   await ensureUsage(db);
   const network=await digest('jarvis-usage-v1\0'+day+'\0'+(req.headers.get('CF-Connecting-IP')||'unknown'));
   // One write enforces both limits. Neither changing accounts nor opening a new tab resets them.
   // Reserve before dispatch. An interrupted or failed provider call may have been chargeable.
   const sql=`INSERT INTO shared_usage(day,bucket,visitor,units)
     SELECT ?1,?2,?3,?4 WHERE
     (SELECT COALESCE(SUM(units),0) FROM shared_usage WHERE day=?1 AND bucket=?2)+?4<=?5
     ON CONFLICT(day,bucket,visitor) DO UPDATE SET units=shared_usage.units+excluded.units
     WHERE shared_usage.units+excluded.units<=?6 RETURNING units`;
   const result=await db.batch([
     db.prepare('DELETE FROM shared_usage WHERE day<?').bind(day),
     db.prepare(sql).bind(day,kind,network,units,total,perNetwork)
   ]);
   if(result[1].results.length!==1)return exhausted();
   return null;
 }catch{return fail('Shared usage could not be checked. No provider request was sent. Try again later.',503)}
}
async function sharedUsage(req,env){
 const db=env.JARVIS_ACCOUNTS,enabled=available(req,env);
 if(!enabled.groq&&!enabled.fish)return json({usage:[]});
 await ensureUsage(db);
 const sums=await db.prepare('SELECT bucket,SUM(units) AS units FROM shared_usage WHERE day=? GROUP BY bucket').bind(todayUTC()).run();
 return json({usage:Object.keys(quotas).filter(k=>k==='speech'?enabled.fish:enabled.groq).map(kind=>({
   kind,used:sums.results.find(row=>row.bucket===kind)?.units||0,limit:dailyLimit(env,kind),network:Math.min(quotas[kind].network,dailyLimit(env,kind))
 }))});
}
function sharedError(response,name){
 if(response.status===429)return fail('Shared '+name+' is busy. Please wait a moment and retry.',429);
 if(name==='Fish Audio'){
   // Only report a fixed category. Upstream responses can include request data.
   const reason={
     400:'Fish Audio rejected the speech request. Try a shorter message or check the voice settings.',
     401:'Fish Audio rejected the site’s voice key. The owner can update it in Cloudflare.',
     402:'Shared speech reached a Fish Audio credit or spending limit.',
     403:'Fish Audio denied access to speech or the selected voice.',
     404:'Fish Audio could not find the selected voice or engine.',
     413:'This reply is too long for Fish Audio. Try a shorter message.',
     422:'Fish Audio could not process this text or voice configuration.'
   }[response.status];
   return fail(reason||'Fish Audio is temporarily unavailable. Try Read aloud again later.',503);
 }
 return fail('Shared '+name+' is unavailable. The site owner can check the provider key, access and credit.',503);
}
