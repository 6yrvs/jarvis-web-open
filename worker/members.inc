// Members use their own session cookie, database and local vault namespace.
// The D1 binding is optional for the owner and guest routes.
const memberCookie='__Host-jarvis-member';
const memberHeader='X-Jarvis-Member';
const memberTools=['chat','speak','search','transcribe','check','create'];
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const randomHex=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const digest=async s=>hex(await subtle.digest('SHA-256',encoder.encode(s)));
const memberCookieValue=value=>memberCookie+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(value?lifetime:0);
const memberUnavailable=()=>fail('Accounts are temporarily unavailable. You can still continue as a guest.',503);
const loggedOut=()=>fail('Sign in to your account again.',401,{'X-Jarvis-Locked':'1'});
const memberSchema=[
 'CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, salt TEXT NOT NULL, verifier TEXT NOT NULL, created INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS member_sessions (token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, expires INTEGER NOT NULL)',
 'CREATE INDEX IF NOT EXISTS session_expiry ON member_sessions(expires)',
 'CREATE INDEX IF NOT EXISTS session_owner ON member_sessions(member_id)',
 'CREATE TABLE IF NOT EXISTS member_limits (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL)',
 'CREATE INDEX IF NOT EXISTS limit_expiry ON member_limits(expires)'
];
const readyDatabases=new WeakSet();
async function ensureMembers(db){
 if(readyDatabases.has(db))return;
 await db.batch(memberSchema.map(sql=>db.prepare(sql)));
 readyDatabases.add(db);
}
async function rateMember(db,action,ip,username){
 const now=Date.now(),signup=action==='register';
 const period=signup?3600000:60000;
 const keys=[['ip',ip,signup?8:action==='salt'?50:25]];
 if(action==='login')keys.push(['name',username,12]);
 const rows=await Promise.all(keys.map(async([kind,value])=>{
   // Use expiring counters for auth attempts, never store raw IP addresses.
   const bucket=await digest(['jarvis-attempts-v1',action,kind,value,Math.floor(now/period)].join('\0'));
   return db.prepare('INSERT INTO member_limits(bucket,attempts,expires) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(bucket,now+period);
 }));
 const results=await db.batch(rows);
 return results.some(({results},i)=>results[0].attempts>keys[i][2]);
}
function sessionDigest(req){
 const pair=(req.headers.get('Cookie')||'').split(/;\s*/).find(c=>c.startsWith(memberCookie+'='));
 const token=pair?.slice(memberCookie.length+1);
 if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
 return digest('jarvis-session-v1\0'+new URL(req.url).origin+'\0'+token);
}
async function credentialsBody(req){
 if(req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return;
 try{
   const data=JSON.parse(await (await read(req,2048)).text());
   if(data&&typeof data==='object'&&!Array.isArray(data))return data;
 }catch(e){if(e instanceof RangeError)throw e}
}
async function memberAuth(action,req,db,env){
 const ip=req.headers.get('CF-Connecting-IP')||'local';
 if(limited(ip,'member-'+action))return fail('Please wait before trying again.',429);
 const body=await credentialsBody(req);
 const name=typeof body?.username==='string'?body.username.trim():'';
 if(!/^[A-Za-z0-9_]{3,24}$/.test(name))return fail('Use 3–24 letters, numbers or underscores for your username.');
 const username=name.toLowerCase();
 if(['administrator','admin','jarvis','system','owner','guest','support'].includes(username))return fail('That username is reserved. Choose another.');
 const create=action==='register';
 if(action!=='salt'&&(typeof body.credential!=='string'||!/^[0-9a-f]{64}$/.test(body.credential)))return fail('Invalid account details.');
 if(create&&(typeof body.salt!=='string'||!/^[0-9a-f]{32}$/.test(body.salt)))return fail('Invalid account details.');
 await ensureMembers(db);
 if(await rateMember(db,action,ip,username))return fail(create?'Too many sign-ups. Try again later.':'Too many attempts. Wait a minute and try again.',429);
 if(action==='salt'){
   const row=await db.prepare('SELECT salt FROM members WHERE username=?').bind(username).first();
   return json({salt:row?.salt||randomHex(16)});
 }
 // The credential is already a random-salted PBKDF2 output. Retain only
 // a one-way verifier so the database itself cannot be used to log in.
 const verifier=await digest('jarvis-account-v1\0'+username+'\0'+body.credential);
 const now=Date.now();
 const member=create
   ?await db.prepare('INSERT INTO members(id,username,salt,verifier,created) VALUES(?,?,?,?,?) ON CONFLICT(username) DO NOTHING RETURNING id,username').bind(crypto.randomUUID(),name,body.salt,verifier,now).first()
   :await db.prepare('SELECT id,username FROM members WHERE username=? AND verifier=?').bind(username,verifier).first();
 if(!member)return create?fail('That username is taken. Try another or sign in.',409):fail('Check your username and password.',401);
 const token=randomHex(32);
 const tokenHash=await digest('jarvis-session-v1\0'+new URL(req.url).origin+'\0'+token);
 const previous=await sessionDigest(req);
 const batch=[
   db.prepare('DELETE FROM member_limits WHERE expires<=?').bind(now),
   db.prepare('DELETE FROM member_sessions WHERE expires<=?').bind(now)
 ];
 if(previous)batch.push(db.prepare('DELETE FROM member_sessions WHERE token_hash=?').bind(previous));
 batch.push(db.prepare('INSERT INTO member_sessions(token_hash,member_id,expires) VALUES(?,?,?)').bind(tokenHash,member.id,now+lifetime*1000));
 await db.batch(batch);
 return json({mode:'member',shared:available(req,env),id:member.id,username:member.username,maxAge:lifetime,html:DASHBOARD},200,{'Set-Cookie':memberCookieValue(token)});
}
async function members(action,req,env){
 const db=env.JARVIS_ACCOUNTS;
 if(!['register','salt','login','session','logout',...memberTools].includes(action))return fail('Unknown account action.',404);
 const id=req.headers.get(memberHeader)||'';
 if(action==='logout'){
   const hash=await sessionDigest(req);
   if(hash&&db){
     // A stale tab cannot sign out a different member.
     const deleted=await db.prepare('DELETE FROM member_sessions WHERE token_hash=? AND member_id=?').bind(hash,id).run();
     if(!deleted.meta.changes)return json({locked:true});
   }
   return json({locked:true},200,{'Set-Cookie':memberCookieValue('')});
 }
 if(!db)return memberUnavailable();
 if(['register','salt','login'].includes(action))return memberAuth(action,req,db,env);
 const hash=await sessionDigest(req);
 if(!hash||!/^[0-9a-f-]{36}$/.test(id))return loggedOut();
 const session=await db.prepare('SELECT member_id FROM member_sessions WHERE token_hash=? AND member_id=? AND expires>?').bind(hash,id,Date.now()).first();
 if(!session)return loggedOut();
 if(action==='session')return json({ok:true,id});
 return api(action,req,env);
}
