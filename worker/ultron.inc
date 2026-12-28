// This route is reached only after owner cookie and same-origin validation.
// A single slot holds fixed action IDs and coarse outcomes, never desktop content.
const watchStates=new Set(['setup','ready','starting','observing','active','idle','uncertain','recovering','attention','offline','stopped','limit','paused','failed']);
const phoneReady=new WeakSet();
const phoneActions=new Set(['chrome','roblox','discord','calculator','notepad','word','excel','powerpoint','spotify','edge','steam','geforce','up','down','play','pause']);
const phoneId=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
async function phoneSession(req){
 const cookie=(req.headers.get('Cookie')||'').split(/;\s*/).find(x=>x.startsWith(cookieName+'='));
 return {hash:b64(await subtle.digest('SHA-256',encoder.encode(cookie))),end:Number(cookie.slice(cookieName.length+1).split('.')[0])};
}
async function unlinkPhone(req,env){
 if(!env.JARVIS_ACCOUNTS||!(req.headers.get('Cookie')||'').includes(cookieName+'='))return;
 try{
  const {hash}=await phoneSession(req);
  await env.JARVIS_ACCOUNTS.prepare('DELETE FROM ultron_pair WHERE laptop=? OR mobile=?').bind(hash,hash).run();
 }catch{} // Signing out must still clear the cookie on a fresh or offline database.
}
async function ultron(req,env,origin,key){
 const site=env.JARVIS_PUBLIC_ORIGIN||SITE_DEFAULTS.origin;
 if(site&&origin!==site)return fail('Use the main website.',403);
 if(req.headers.get('Content-Type')!=='application/json')return fail('Invalid request.',415);
 const db=env.JARVIS_ACCOUNTS;
 const unavailable=()=>fail('Laptop connection unavailable. Try again later.',503);
 if(!db)return unavailable();
 let b;
 try{b=JSON.parse(await (await read(req,1024)).text())}catch{return fail('Invalid request.')}
 if(!phoneId(b?.token)||typeof b.op!=='string')return fail('Invalid device.');
 const {op,token,id,code,actions,result}=b;
 const now=Date.now(),stale=now-25000;
 const {hash,end}=await phoneSession(req);
 const device=b64(await subtle.digest('SHA-256',encoder.encode(hash+'|'+token)));
 const gone=()=>fail('Phone link ended. Pair again from your laptop.',410);
 const busy=()=>fail('Laptop busy or offline. Check its status before retrying.',409);
 const first=(sql,...values)=>db.prepare(sql).bind(...values).first();
 const desktop='slot=1 AND laptop=? AND host=? AND expires>? AND seen>?';
 const mobile='slot=1 AND mobile=? AND handset=? AND expires>? AND seen>?';
 const args=[hash,device,now,stale];
 const watch=watchStates.has(b.watch)?b.watch:null;
 const record=async()=>{
  if(watch)await db.prepare("INSERT OR REPLACE INTO ultron_device(slot,host,watch) SELECT 1,host,? FROM ultron_pair WHERE "+desktop).bind(watch,...args).run();
 };
 const deviceState=r=>first("SELECT watch FROM ultron_device WHERE slot=1 AND host=?",r.host);
 const summary=r=>json({...(r.watch?{watch:r.watch}:{}),linked:!!r.mobile,id:r.job,state:r.state,step:r.step,total:r.total});
 try{
  if(!phoneReady.has(db)){
   await db.prepare("CREATE TABLE IF NOT EXISTS ultron_pair (slot INTEGER PRIMARY KEY CHECK(slot=1), laptop TEXT NOT NULL,host TEXT NOT NULL, mobile TEXT,handset TEXT,pin TEXT,attempts INTEGER DEFAULT 0,seen INTEGER,expires INTEGER,ceiling INTEGER,job TEXT,actions TEXT,state TEXT DEFAULT 'idle',sent INTEGER DEFAULT 0,step INTEGER DEFAULT 0,total INTEGER DEFAULT 0)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS ultron_device(slot INTEGER PRIMARY KEY CHECK(slot=1), host TEXT NOT NULL, watch TEXT NOT NULL)").run();
   phoneReady.add(db);
  }
  if(op==='begin'||op==='pair'){
   if(limited('pair:'+(req.headers.get('CF-Connecting-IP')||'local'),'unlock'))return fail('Wait a minute before pairing again.',429);
   if(typeof code!=='string'||!/^\d{8}$/.test(code))return fail('Enter all eight digits.');
   const pin=b64(await subtle.sign('HMAC',key,encoder.encode('pair-v1|'+code)));
   if(op==='begin'){
    // A different active laptop must be disconnected locally first.
    const row=await first('INSERT INTO ultron_pair(slot,laptop,host,pin,seen,expires,ceiling) VALUES(1,?,?,?,?,?,?) ON CONFLICT(slot) DO UPDATE SET laptop=excluded.laptop,host=excluded.host,pin=excluded.pin,seen=excluded.seen,expires=excluded.expires,ceiling=excluded.ceiling,mobile=NULL,handset=NULL,attempts=0,job=NULL,actions=NULL,state=\'idle\',step=0,total=0,sent=0 WHERE expires<=? OR seen<=? OR laptop=? RETURNING slot',hash,device,pin,now,Math.min(end,now+120000),end,now,stale,hash);
    if(row)await record();
    return row?json({waiting:true}):busy();
   }
   const linked=await first('UPDATE ultron_pair SET mobile=?,handset=?,pin=NULL,ceiling=min(ceiling,?),expires=min(ceiling,?,?) WHERE slot=1 AND mobile IS NULL AND laptop<>? AND pin=? AND expires>? AND seen>? AND attempts<5 RETURNING *',hash,device,end,end,now+900000,hash,pin,now,stale);
   if(linked)return summary({...linked,...await deviceState(linked)});
   await db.prepare('UPDATE ultron_pair SET attempts=attempts+1,expires=CASE WHEN attempts>=4 THEN 0 ELSE expires END WHERE mobile IS NULL AND expires>? AND laptop<>?').bind(now,hash).run();
   return fail('Code incorrect or expired. Check Phone on your laptop.',403);
  }
  if(op==='disconnect'){
   await db.prepare('DELETE FROM ultron_pair WHERE (laptop=? AND host=?) OR (mobile=? AND handset=?)').bind(hash,device,hash,device).run();
   return json({linked:false});
  }
  if(op==='poll'){
   let r=await first('SELECT * FROM ultron_pair WHERE '+desktop,...args);
   if(!r)return gone();
   if(watch)await record();
   if(r.state==='queued'){
    const next=await first("UPDATE ultron_pair SET seen=?,state=CASE WHEN sent>? THEN 'working' ELSE 'expired' END, actions=CASE WHEN sent>? THEN actions ELSE NULL END WHERE "+desktop+" AND job=? AND state='queued' RETURNING *",now,now-12000,now-12000,...args,r.job);
    if(next?.state==='working')return json({linked:true,id:next.job,actions:next.actions.split(',')});
    if(!next)return json({linked:true});
   }else if(now-r.seen>=10000){
    const beat=await first("UPDATE ultron_pair SET seen=? WHERE "+desktop+" RETURNING slot",now,...args);
    if(!beat)return gone();
   }
   return json({linked:!!r.mobile});
  }
  if(op==='search'){
   const pair=await first('SELECT host FROM ultron_pair WHERE '+mobile,...args);
   if(!pair)return gone();
   if(!await deviceState(pair))return fail('Update your laptop to v1.17.1 and pair again.',409);
   if(limited('game:'+device,'search'))return fail('Please wait a minute before searching again.',429);
   if(!robloxTools.game(b.query)?.query)return fail('Enter a game name.');
   try{return json({games:await robloxTools.search(b.query,req.signal)})}
   catch{return fail('Search unavailable. Use the place ID or a public Roblox game link.',502)}
  }
  if(op==='status'){
   const r=await first('SELECT * FROM ultron_pair WHERE '+mobile,...args);
   if(!r)return gone();
   r.watch=(await deviceState(r))?.watch;
   if(r.state==='queued'&&r.sent<=now-12000){
    const expired=await first("UPDATE ultron_pair SET state='expired',actions=NULL WHERE "+mobile+" AND job=? AND state='queued' RETURNING *",...args,r.job);
    if(expired)return summary({...expired,watch:r.watch});
   }
   return summary(r);
  }
  if(!phoneId(id))return fail('Invalid task.');
  if(op==='send'){
   if(!Array.isArray(actions)||!actions.length||actions.length>3||actions.some(a=>!phoneActions.has(a)&&!robloxTools.phone(a)))return fail('Choose up to three laptop controls.');
   if(actions.some(robloxTools.phone)){
    if(actions.length>1)return fail('Send a single game, macro or close request.');
    const pair=await first('SELECT host FROM ultron_pair WHERE '+mobile,...args);
    if(!pair)return gone();
    if(!await deviceState(pair))return fail('Update your laptop to v1.17.1 and pair again.',409);
   }
   const row=await first("UPDATE ultron_pair SET state='queued',job=?,actions=?,total=?,step=0,sent=?,expires=min(ceiling,?) WHERE "+mobile+" AND state NOT IN ('queued','working') AND (job IS NULL OR job<>?) AND sent<=? RETURNING *",id,actions.join(','),actions.length,now,now+900000,...args,id,now-1500);
   return row?summary(row):busy();
  }
  if(op==='stop'){
   const row=await first("UPDATE ultron_pair SET state='stopped',actions=NULL WHERE "+mobile+" AND job=? AND state IN ('queued','working') RETURNING *",...args,id);
   return row?summary(row):busy();
  }
  if(op==='check'&&Number.isInteger(b.step)&&b.step>=1&&b.step<=3){
   const row=await first("UPDATE ultron_pair SET seen=?,step=? WHERE "+desktop+" AND job=? AND state='working' AND total>=? AND step=? AND sent>? RETURNING slot",now,b.step,...args,id,b.step,b.step-1,now-(b.step===1?20000:60000));
   return json({proceed:!!row});
  }
  if(op==='finish'&&['joinSent','playerSeen','monitor','needsSetup','localOnly','verified','sent','blocked','failed','busy','stopped'].includes(result)){
   const row=await first("UPDATE ultron_pair SET state=?,seen=?,actions=NULL WHERE "+desktop+" AND job=? AND state='working' RETURNING slot",result,now,...args,id);
   if(row&&watch)await record();
   return json({received:!!row});
  }
  return fail('Unknown control.');
 }catch{return unavailable()}
}
