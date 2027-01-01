// This route is reached only after owner cookie and same-origin validation.
// The single paired slot accepts fixed actions. Only sealed preview bytes enter the temporary picture slot.
const watchStates=new Set(['setup','ready','starting','observing','active','idle','uncertain','recovering','attention','offline','stopped','limit','paused','failed']);
const phoneReady=new WeakSet();
// Opt-in, ephemeral and restricted to fixed labels. Never accept a task name,
// app list, file path, coursework, commands or desktop conversation here.
function overviewOf(x){
 if(!x||!['idle','running','stopped','done','failed'].includes(x.phase)||
  !['Automatic','Eco','Balanced','Performance','Gaming'].includes(x.mode)||
  !Number.isInteger(x.step)||!Number.isInteger(x.total)||x.step<0||x.total<x.step||x.total>16||typeof x.gaming!=='boolean')return null;
 return {phase:x.phase,mode:x.mode,step:x.step,total:x.total,gaming:x.gaming,...(x.phase==='running'&&phoneId(x.run)?{run:x.run}:{})};
}
const trustedCookie='__Host-ultron-phone',trustSeconds=90*86400;
function phoneCookie(value){
 return {'Set-Cookie':trustedCookie+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(value?trustSeconds:0)};
}
function phoneProof(req){
 const value=(req.headers.get('Cookie')||'').split(/;\s*/).find(c=>c.startsWith(trustedCookie+'='))?.slice(trustedCookie.length+1)||'';
 const ids=value.split('.');
 return ids.length===2&&ids.every(phoneId)?value:'';
}
const phoneActions=new Set(['chrome','roblox','discord','calculator','notepad','word','excel','powerpoint','spotify','edge','steam','geforce','up','down','play','pause']);
const phoneId=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
async function phoneSession(req){
 const cookie=(req.headers.get('Cookie')||'').split(/;\s*/).find(x=>x.startsWith(cookieName+'='));
 return {hash:b64(await subtle.digest('SHA-256',encoder.encode(cookie))),end:Number(cookie.slice(cookieName.length+1).split('.')[0])};
}
// Discard the previous link's numeric snapshot and sealed frame. The optional
// owner report lives separately so it can be read after a phone disconnect.
async function cleanLink(db,now){
 const live="EXISTS(SELECT 1 FROM ultron_pair WHERE expires>? AND seen>? AND host=";
 await db.batch([
  db.prepare("DELETE FROM ultron_picture WHERE until<=? OR NOT "+live+"ultron_picture.host AND job=ultron_picture.job)").bind(now,now,now-25000),
  db.prepare("DELETE FROM ultron_overview WHERE NOT "+live+"ultron_overview.host)").bind(now,now-25000),
  db.prepare("DELETE FROM ultron_stats WHERE NOT "+live+"ultron_stats.host)").bind(now,now-25000),
  db.prepare("DELETE FROM ultron_device WHERE NOT "+live+"ultron_device.host)").bind(now,now-25000)
 ]);
}
async function unlinkPhone(req,env){
 if(!env.JARVIS_ACCOUNTS||!(req.headers.get('Cookie')||'').includes(cookieName+'='))return;
 try{
  const {hash}=await phoneSession(req);
  await env.JARVIS_ACCOUNTS.prepare('DELETE FROM ultron_pair WHERE laptop=? OR mobile=?').bind(hash,hash).run();
  await cleanLink(env.JARVIS_ACCOUNTS,Date.now());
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
 try{b=JSON.parse(await (await read(req,99000)).text())}catch{return fail('Invalid request.')}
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
 const afk=fisch.stats(b.afk);
 const watch=watchStates.has(b.watch)?b.watch:null;
 const overview=async row=>{
  const item=await first('SELECT data FROM ultron_overview WHERE slot=1 AND host=?',row.host);
  return item?overviewOf(JSON.parse(item.data)):null;
 };
 const record=async()=>{
  if(Object.hasOwn(b,'overview')){
   const data=overviewOf(b.overview);
   if(data)await db.prepare('INSERT OR REPLACE INTO ultron_overview(slot,host,data) SELECT 1,host,? FROM ultron_pair WHERE '+desktop).bind(JSON.stringify(data),...args).run();
   else await db.prepare('DELETE FROM ultron_overview WHERE slot=1 AND host IN (SELECT host FROM ultron_pair WHERE '+desktop+')').bind(...args).run();
  }
  if(watch)await db.prepare("INSERT OR REPLACE INTO ultron_device(slot,host,watch) SELECT 1,host,? FROM ultron_pair WHERE "+desktop).bind(watch,...args).run();
 };
 const statsFor=async r=>{
  const row=await first("SELECT data FROM ultron_stats WHERE slot=1 AND host=?",r.host);
  return row?fisch.stats(JSON.parse(row.data)):null;
 };
 const setStats=async()=>{
  if(afk)await db.prepare('INSERT OR REPLACE INTO ultron_stats(slot,host,data) SELECT 1,host,? FROM ultron_pair WHERE '+desktop).bind(JSON.stringify(afk),...args).run();
 };
 const deviceState=r=>first("SELECT watch FROM ultron_device WHERE slot=1 AND host=?",r.host);
 const summary=(r,remembered=false,headers={})=>json({...(r.overview?{overview:r.overview}:{}),...(remembered?{remembered:true}:{}),...(r.afk?{afk:r.afk}:{}),...(r.watch?{watch:r.watch}:{}),linked:!!r.mobile,id:r.job,state:r.state,step:r.step,total:r.total},200,headers);
 try{
  if(!phoneReady.has(db)){
   await db.prepare("CREATE TABLE IF NOT EXISTS ultron_pair (slot INTEGER PRIMARY KEY CHECK(slot=1), laptop TEXT NOT NULL,host TEXT NOT NULL, mobile TEXT,handset TEXT,pin TEXT,attempts INTEGER DEFAULT 0,seen INTEGER,expires INTEGER,ceiling INTEGER,job TEXT,actions TEXT,state TEXT DEFAULT 'idle',sent INTEGER DEFAULT 0,step INTEGER DEFAULT 0,total INTEGER DEFAULT 0)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS ultron_device(slot INTEGER PRIMARY KEY CHECK(slot=1), host TEXT NOT NULL, watch TEXT NOT NULL)").run();
   await db.prepare('CREATE TABLE IF NOT EXISTS ultron_stats (slot INTEGER PRIMARY KEY CHECK(slot=1), host TEXT NOT NULL, data TEXT NOT NULL)').run();
   await db.prepare('CREATE TABLE IF NOT EXISTS ultron_recap (slot INTEGER PRIMARY KEY CHECK(slot=1), until INTEGER NOT NULL, data TEXT NOT NULL)').run();
   await db.prepare('CREATE TABLE IF NOT EXISTS ultron_picture (slot INTEGER PRIMARY KEY CHECK(slot=1), host TEXT NOT NULL, job TEXT NOT NULL, until INTEGER NOT NULL, packet TEXT NOT NULL)').run();
   // Slot 0 exists only during code entry. Slot 1 holds a single confirmed browser.
   await db.prepare("CREATE TABLE IF NOT EXISTS ultron_trust(slot INTEGER PRIMARY KEY CHECK(slot IN (0,1)),pc TEXT NOT NULL,browser TEXT,host TEXT NOT NULL,until INTEGER NOT NULL)").run();
   await db.prepare('CREATE TABLE IF NOT EXISTS ultron_overview(slot INTEGER PRIMARY KEY CHECK(slot=1), host TEXT NOT NULL, data TEXT NOT NULL)').run();
   phoneReady.add(db);
  }
  if(['recap','saveAfk','clearAfk'].includes(op)){
   if(limited('report:'+hash,'search'))return fail('Try again in a minute.',429);
   if(op==='saveAfk'){
    if(!afk)return fail('Invalid report.');
    await db.prepare('INSERT OR REPLACE INTO ultron_recap(slot,until,data) VALUES(1,?,?)').bind(now+86400000,JSON.stringify({...afk,preview:false})).run();
    return json({saved:true});
   }
   if(op==='clearAfk'){await db.prepare('DELETE FROM ultron_recap WHERE slot=1').run();return json({cleared:true})}
   const item=await first('SELECT data,until FROM ultron_recap WHERE slot=1');
   if(item&&item.until<=now)await db.prepare('DELETE FROM ultron_recap WHERE slot=1 AND until<=?').bind(now).run();
   return json({afk:item&&item.until>now?fisch.stats(JSON.parse(item.data)):null});
  }
  // Both credentials are independent of the one-use PIN and the live page token.
  // They can only establish a new link inside a valid owner session.
  const fingerprint=async(kind,value)=>b64(await subtle.sign('HMAC',key,encoder.encode('ultron-trust-v1|'+kind+'|'+value)));
  const until=now+trustSeconds*1000;
  if(op==='forget'){
   const pc=phoneId(b.trust),value=pc?b.trust:phoneProof(req);
   if(value){
    const kind=pc?'pc':'browser',proof=await fingerprint(kind,value);
    const match='slot=1 AND '+kind+'=?';
    await db.batch([
     db.prepare('DELETE FROM ultron_pair WHERE host IN (SELECT host FROM ultron_trust WHERE '+match+')').bind(proof),
     db.prepare('DELETE FROM ultron_trust WHERE '+match).bind(proof)
    ]);
    await cleanLink(db,now);
   }
   return json({remembered:false,linked:false},200,pc?{}:phoneCookie(''));
  }
  if(op==='standby'){
   if(!phoneId(b.trust))return fail('Invalid laptop.');
   const pc=await fingerprint('pc',b.trust);
   const [active]=await db.batch([
    db.prepare("INSERT INTO ultron_pair(slot,laptop,host,seen,expires,ceiling) SELECT 1,?,?,?,min(until,?),min(until,?) FROM ultron_trust WHERE slot=1 AND pc=? AND until>? ON CONFLICT(slot) DO UPDATE SET laptop=excluded.laptop,host=excluded.host,seen=excluded.seen,expires=excluded.expires,ceiling=excluded.ceiling,pin=NULL,mobile=NULL,handset=NULL,attempts=0,job=NULL,actions=NULL,state='idle',step=0,total=0,sent=0 WHERE expires<=? OR seen<=? OR laptop=excluded.laptop OR host=(SELECT host FROM ultron_trust WHERE slot=1 AND pc=?) RETURNING host").bind(hash,device,now,end,end,pc,now,now,stale,pc),
    db.prepare('UPDATE ultron_trust SET host=? WHERE slot=1 AND pc=? AND until>? AND EXISTS(SELECT 1 FROM ultron_pair WHERE '+desktop+' AND pin IS NULL)').bind(device,pc,now,...args)
   ]);
   if(!active.results.length){
    const valid=await first('SELECT slot FROM ultron_trust WHERE slot=1 AND pc=? AND until>?',pc,now);
    return valid?busy():json({remembered:false});
   }
   await cleanLink(db,now);await record();await setStats();
   return json({remembered:true,waiting:true});
  }
  if(op==='reconnect'){
   const proof=phoneProof(req);
   if(!proof)return json({linked:false,remembered:false});
   const browser=await fingerprint('browser',proof);
   const match='slot=1 AND browser=? AND until>?';
   // The non-PIN marker disables first-link privileges before the next laptop poll.
   const [updated]=await db.batch([
    db.prepare("UPDATE ultron_pair SET mobile=?,handset=?,pin='resumed',ceiling=min(ceiling,?),expires=min(ceiling,?,?),job=NULL,state='idle',actions=NULL,sent=0,step=0,total=0 WHERE slot=1 AND host IN (SELECT host FROM ultron_trust WHERE "+match+") AND laptop<>? AND (pin IS NULL OR pin='resumed') AND expires>? AND seen>? AND state NOT IN ('queued','working') RETURNING *").bind(hash,device,end,end,now+900000,browser,now,hash,now,stale),
    db.prepare('UPDATE ultron_trust SET until=? WHERE '+match+' AND host IN (SELECT host FROM ultron_pair WHERE '+mobile+')').bind(until,browser,now,...args)
   ]);
   const row=updated.results[0];
   if(!row){
    const known=!!await first('SELECT slot FROM ultron_trust WHERE '+match,browser,now);
    return json({linked:false,remembered:known},200,known?{}:phoneCookie(''));
   }
   await cleanLink(db,now);
   const stats=await statsFor(row);
   return summary({...row,overview:await overview(row),afk:stats&&{...stats,preview:false},...await deviceState(row)},true,phoneCookie(proof));
  }
  if(op==='begin'||op==='pair'){
   if(limited('pair:'+(req.headers.get('CF-Connecting-IP')||'local'),'unlock'))return fail('Wait a minute before pairing again.',429);
   if(typeof code!=='string'||!/^\d{8}$/.test(code))return fail('Enter all eight digits.');
   const pin=b64(await subtle.sign('HMAC',key,encoder.encode('pair-v1|'+code)));
   if(op==='begin'){
    // A different active laptop must be disconnected locally first.
    const row=await first('INSERT INTO ultron_pair(slot,laptop,host,pin,seen,expires,ceiling) VALUES(1,?,?,?,?,?,?) ON CONFLICT(slot) DO UPDATE SET laptop=excluded.laptop,host=excluded.host,pin=excluded.pin,seen=excluded.seen,expires=excluded.expires,ceiling=excluded.ceiling,mobile=NULL,handset=NULL,attempts=0,job=NULL,actions=NULL,state=\'idle\',step=0,total=0,sent=0 WHERE expires<=? OR seen<=? OR laptop=? RETURNING slot',hash,device,pin,now,Math.min(end,now+120000),end,now,stale,hash);
    if(row){
     if(phoneId(b.trust)){
      await db.prepare('INSERT OR REPLACE INTO ultron_trust(slot,pc,host,until) SELECT 0,?,host,expires FROM ultron_pair WHERE '+desktop+' AND pin=?').bind(await fingerprint('pc',b.trust),...args,pin).run();
     }else await db.prepare('DELETE FROM ultron_trust WHERE slot=0 AND host=?').bind(device).run();
     await cleanLink(db,now);await record();await setStats();
    }
    return row?json({waiting:true}):busy();
   }
   const match='slot=1 AND mobile IS NULL AND laptop<>? AND pin=? AND expires>? AND seen>? AND attempts<5';
   const params=[hash,pin,now,stale],batch=[];
   const proof=b.canRemember===true?crypto.randomUUID()+'.'+crypto.randomUUID():'';
   if(proof){
    batch.push(db.prepare('INSERT OR REPLACE INTO ultron_trust(slot,pc,browser,host,until) SELECT 1,pc,?,host,? FROM ultron_trust WHERE slot=0 AND until>? AND host IN (SELECT host FROM ultron_pair WHERE '+match+') RETURNING slot').bind(await fingerprint('browser',proof),until,now,...params));
   }
   batch.push(db.prepare('UPDATE ultron_pair SET mobile=?,handset=?,pin=NULL,ceiling=min(ceiling,?),expires=min(ceiling,?,?) WHERE '+match+' RETURNING *').bind(hash,device,end,end,now+900000,...params));
   batch.push(db.prepare('DELETE FROM ultron_trust WHERE slot=0 AND (until<=? OR host IN (SELECT host FROM ultron_pair WHERE pin IS NULL))').bind(now));
   const done=await db.batch(batch),linked=done.at(-2).results[0];
   if(linked){
    const saved=!!proof&&!!done[0].results.length;
    return summary({...linked,overview:await overview(linked),afk:await statsFor(linked),...await deviceState(linked)},saved,saved?phoneCookie(proof):{});
   }
   await db.prepare('UPDATE ultron_pair SET attempts=attempts+1,expires=CASE WHEN attempts>=4 THEN 0 ELSE expires END WHERE mobile IS NULL AND expires>? AND laptop<>?').bind(now,hash).run();
   return fail('Code incorrect or expired. Check Phone on your laptop.',403);
  }
  if(op==='disconnect'){
   await db.prepare('DELETE FROM ultron_pair WHERE (laptop=? AND host=?) OR (mobile=? AND handset=?)').bind(hash,device,hash,device).run();
   await cleanLink(db,now);
   return json({linked:false});
  }
  if(op==='poll'){
   let r=await first('SELECT * FROM ultron_pair WHERE '+desktop,...args);
   if(!r){await cleanLink(db,now);return gone()}
   if(watch||Object.hasOwn(b,'overview'))await record();
   if(afk)await setStats();
   const flags=r.pin==='resumed'?{resumed:true}:{};
   if(r.mobile&&b.confirmTrust===true&&await first('SELECT slot FROM ultron_trust WHERE slot=1 AND host=? AND until>?',device,now))flags.remembered=true;
   if(r.state==='queued'){
    const next=await first("UPDATE ultron_pair SET seen=?,state=CASE WHEN sent>? THEN 'working' ELSE 'expired' END, actions=CASE WHEN sent>? THEN actions ELSE NULL END WHERE "+desktop+" AND job=? AND state='queued' RETURNING *",now,now-12000,now-12000,...args,r.job);
    if(next?.state==='working'){
     const [names,receiver]=next.actions.split(':');
     return json({...flags,linked:true,id:next.job,actions:names.split(','),...(receiver?{receiver}:{})});
    }
    if(!next)return json({...flags,linked:true});
   }else if(now-r.seen>=10000){
    const beat=await first("UPDATE ultron_pair SET seen=? WHERE "+desktop+" RETURNING slot",now,...args);
    if(!beat)return gone();
    if(r.state==='picture'&&now-r.sent>=30000&&now-r.sent<90000)
     await db.prepare('DELETE FROM ultron_picture WHERE host=? AND job=? AND until<=?').bind(r.host,r.job,now).run();
   }
   return json({...flags,linked:!!r.mobile});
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
   r.overview=await overview(r);r.watch=(await deviceState(r))?.watch;r.afk=await statsFor(r);if(r.pin==='resumed'&&r.afk)r.afk.preview=false;
   if(r.state==='queued'&&r.sent<=now-12000){
    const expired=await first("UPDATE ultron_pair SET state='expired',actions=NULL WHERE "+mobile+" AND job=? AND state='queued' RETURNING *",...args,r.job);
    if(expired)return summary({...expired,overview:r.overview,watch:r.watch,afk:r.afk});
   }
   return summary(r);
  }
  if(!phoneId(id))return fail('Invalid task.');
  if(op==='picture'){
   const row=await first("DELETE FROM ultron_picture WHERE slot=1 AND job=? AND host=(SELECT host FROM ultron_pair WHERE "+mobile+" AND job=? AND state='picture') RETURNING packet,until",id,...args,id);
   if(!row||row.until<=now)return fail('Preview unavailable. Request another.',404);
   return json({picture:JSON.parse(row.packet)});
  }
  if(op==='send'){
   const stopping=Array.isArray(actions)&&actions.length===1&&actions[0]==='routine-stop';
   const special=stopping||Array.isArray(actions)&&actions.length===1&&['fisch-level','fisch-preview'].includes(actions[0]);
   let arg='';
   if(stopping){
    const pair=await first('SELECT host FROM ultron_pair WHERE '+mobile,...args);
    if(!pair)return gone();
    if(!phoneId(b.receiver)||(await overview(pair))?.run!==b.receiver)return fail('That run has ended. Refresh your dashboard.',409);
    arg=':'+b.receiver;
   }else if(special){
    const pair=await first('SELECT host,pin FROM ultron_pair WHERE '+mobile,...args);
    if(!pair)return gone();
    const stats=await statsFor(pair);
    if(actions[0]==='fisch-preview'){
     if(pair.pin==='resumed'||!stats?.preview||!fisch.validKey(b.receiver))return fail('Enable Roblox preview when linking the phone.',403);
     arg=':'+b.receiver;
    }else if(!stats?.reader)return fail('Enable the level reader in Fisch on the laptop.',403);
   }
   if(!Array.isArray(actions)||!actions.length||actions.length>3||!special&&actions.some(a=>!phoneActions.has(a)&&!robloxTools.phone(a)))return fail('Choose up to three laptop controls.');
   if(actions.some(robloxTools.phone)){
    if(actions.length>1)return fail('Send a single game, macro or close request.');
    const pair=await first('SELECT host,pin FROM ultron_pair WHERE '+mobile,...args);
    if(!pair)return gone();
    if(!await deviceState(pair))return fail('Update your laptop to v1.17.1 and pair again.',409);
    if(pair.pin==='resumed'&&actions[0]==='leave-roblox')return fail('Close Roblox needs a new code and laptop approval.',403);
    if(['watch-overnight','watch-recovery-off','watch-recovery-on'].includes(actions[0])){
     const caps=await statsFor(pair);
     if(!caps?.managed||!(actions[0]==='watch-overnight'?caps.autoStart:caps.allowed))return fail('Control unavailable on this laptop.',403);
     if(caps.stage||actions[0]==='watch-overnight'&&caps.start)return busy();
    }
   }
   const row=await first("UPDATE ultron_pair SET state='queued',job=?,actions=?,total=?,step=0,sent=?,expires=min(ceiling,?) WHERE "+mobile+" AND state NOT IN ('queued','working') AND (job IS NULL OR job<>?) AND sent<=? RETURNING *",id,actions.join(',')+arg,actions.length,now,now+900000,...args,id,now-1500);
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
  if(op==='finish'&&['picture','level','unreadable','noFrame','disabled','joinSent','playerSeen','monitor','needsSetup','localOnly','verified','sent','blocked','failed','busy','stopped'].includes(result)){
   if(result==='picture'){
    const sealed=fisch.packet(b.picture);
    if(!sealed)return fail('Invalid preview.');
    const stored=await first("INSERT OR REPLACE INTO ultron_picture(slot,host,job,until,packet) SELECT 1,host,job,?,? FROM ultron_pair WHERE "+desktop+" AND job=? AND state='working' AND step=1 RETURNING slot",now+30000,JSON.stringify(sealed),...args,id);
    if(!stored)return json({received:false});
   }
   const row=await first("UPDATE ultron_pair SET state=?,seen=?,actions=NULL WHERE "+desktop+" AND job=? AND state='working' RETURNING slot",result,now,...args,id);
   if(row&&watch)await record();
   if(row&&afk)await setStats();
   return json({received:!!row});
  }
  return fail('Unknown control.');
 }catch{return unavailable()}
}
