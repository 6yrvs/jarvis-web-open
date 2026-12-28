const cookieName='__Host-jarvis';
const b64=x=>btoa(String.fromCharCode(...new Uint8Array(x)));
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const subtle=crypto.subtle;
const lifetime=8*60*60;
const makeCookie=token=>cookieName+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(token?lifetime:0);
async function getKey(secret){
 const material=await subtle.digest('SHA-256',encoder.encode('jarvis-web-v1\0'+secret));
 return subtle.importKey('raw',material,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function valid(req,key,origin){
 try{
   const part=(req.headers.get('Cookie')||'').split(/;\s*/).find(c=>c.startsWith(cookieName+'='));
   if(!part||part.length>200)return false;
   const [expires,nonce,tag,other]=part.slice(cookieName.length+1).split('.');
   if(other!=null||!/^\d{13}$/.test(expires)||Number(expires)<=Date.now())return false;
   return await subtle.verify('HMAC',key,un64(tag),encoder.encode(origin+'\n'+expires+'.'+nonce));
 }catch{return false}
}
async function service(req,env){
 const {origin,pathname}=new URL(req.url);
 const path=pathname.slice(5);
 if(req.method!=='POST'||req.headers.get('Origin')!==origin)return fail('Open J.A.R.V.I.S. directly.',403);
 if(path.startsWith('member/'))return members(path.slice(7),req,env);
 // Guest routes are independent of owner authentication, even if the browser has a cookie.
 if(path==='guest'){
   if(limited(req.headers.get('CF-Connecting-IP')||'local','guest'))return fail('Please wait a minute before opening a new session.',429);
   return json({mode:'guest',html:DASHBOARD,shared:available(req,env)});
 }
 if(path.startsWith('guest/')){
   const op=path.slice(6);
   if(!['search','create','speak','check','transcribe','chat'].includes(op))return fail('Unknown guest tool.',404);
   return api(op,req,env);
 }
 if(path==='lock'){await unlinkPhone(req,env);return json({locked:true},200,{'Set-Cookie':makeCookie('')})}
 const secret=env.JARVIS_PASSWORD;
 if(typeof secret!=='string'||secret.trim().length<14||secret.length>256)return fail('Owner sign-in is not configured. You can still continue as a guest.',503);
 const key=await getKey(secret);
 if(path==='unlock'){
   const uid=req.headers.get('CF-Connecting-IP')||'local';
   if(limited(uid,'unlock'))return fail('Wait a minute before trying again.',429);
   if(req.headers.get('Content-Type')!=='application/json')return fail('Invalid request.',415);
   let pass;
   try{pass=JSON.parse(await (await read(req,2048)).text()).password}catch{}
   if(typeof pass!=='string'||pass.length>256)return fail('Check your J.A.R.V.I.S. password.',401);
   const challenge=encoder.encode('Check JARVIS login');
   const signature=await subtle.sign('HMAC',await getKey(pass),challenge);
   if(!await subtle.verify('HMAC',key,signature,challenge))return fail('Check your J.A.R.V.I.S. password.',401);
   const token=(Date.now()+lifetime*1000)+'.'+b64(crypto.getRandomValues(new Uint8Array(16)));
   const tag=await subtle.sign('HMAC',key,encoder.encode(origin+'\n'+token));
   return json({html:OWNER_DASHBOARD,mode:'owner',shared:available(req,env),voice:siteVoice(env),maxAge:lifetime},200,{'Set-Cookie':makeCookie(token+'.'+b64(tag))});
 }
 if(!await valid(req,key,origin))return fail('Unlock J.A.R.V.I.S. again.',401,{'X-Jarvis-Locked':'1'});
 if(path==='ultron')return ultron(req,env,origin,key);
 if(path==='session')return json({ok:true});
 if(path==='owner-sync')return ownerSync(req,env,origin);
 if(path==='usage')return sharedUsage(req,env);
 return api(path,req,env,true);
}

// Only the authenticated owner on the configured site reaches this mailbox.
// The database holds one encrypted snapshot. Updates require the last seen revision.
const readyOwnerDB=new WeakSet();
async function ownerSync(req,env,origin){
 const site=env.JARVIS_PUBLIC_ORIGIN||SITE_DEFAULTS.origin;
 if(site&&origin!==site)return fail('Use the main website for owner sync.',403);
 if(limited(req.headers.get('CF-Connecting-IP')||'local','owner-sync'))return fail('Try syncing again in a minute.',429);
 if(req.headers.get('Content-Type')!=='application/json')return fail('Invalid request.',415);
 const db=env.JARVIS_ACCOUNTS;
 if(!db)return fail('Owner storage is unavailable.',503);
 let body;
 try{body=JSON.parse(await (await read(req,1450100)).text())}catch{return fail('Invalid sync request.')}
 if(!body||typeof body!=='object'||Array.isArray(body))return fail('Invalid sync request.');
 const {revision,payload}=body;
 if(revision!==undefined&&(!Number.isSafeInteger(revision)||revision<0))return fail('Invalid revision.');
 if(payload!==undefined&&(revision===undefined||typeof payload!=='string'||payload.length<40||payload.length>1450000||payload.length%4||/[^A-Za-z0-9+/=]/.test(payload)))return fail('Invalid sync packet.');
 try{
   if(!readyOwnerDB.has(db)){
     await db.prepare('CREATE TABLE IF NOT EXISTS owner_sync (slot INTEGER PRIMARY KEY CHECK(slot=1), revision INTEGER NOT NULL, salt TEXT NOT NULL, payload TEXT NOT NULL)').run();
     await db.prepare("INSERT OR IGNORE INTO owner_sync(slot,revision,salt,payload) VALUES(1,0,?,'')").bind(b64(crypto.getRandomValues(new Uint8Array(16)))).run();
     readyOwnerDB.add(db);
   }
   if(payload!==undefined){
     const written=await db.prepare('UPDATE owner_sync SET revision=revision+1,payload=? WHERE slot=1 AND revision=? RETURNING revision').bind(payload,revision).first();
     return json(written||{conflict:true});
   }
   const row=await db.prepare("SELECT revision,salt,CASE WHEN revision=? THEN NULL ELSE payload END AS payload FROM owner_sync WHERE slot=1").bind(revision??-1).first();
   if(row)return json(row);
 }catch{}
 return fail('Owner storage is unavailable.',503);
}
