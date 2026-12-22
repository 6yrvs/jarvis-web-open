import {test} from 'node:test';
import assert from 'node:assert/strict';
import app from '../public/_worker.js';
import {newSalt,memberCredential,memberProfile} from '../public/member.js';
import {unlock} from '../public/store.js';
import {makeDB} from './d1.mjs';
const db=makeDB(),origin='https://assistant.example';
const env={JARVIS_ACCOUNTS:db,JARVIS_PASSWORD:crypto.randomUUID()};
const post=(path,data={},headers={},vars=env)=>app.fetch(new Request(origin+'/api/'+path,{
 method:'POST',body:JSON.stringify(data),headers:{Origin:origin,'Content-Type':'application/json',...headers}
}),vars);
const username='Nova_7',password=crypto.randomUUID(),salt=newSalt(),credential=await memberCredential(username,password,salt);
const registration={username,salt,credential};
const signUp=await post('member/register',registration);
assert.equal(signUp.status,200,await signUp.clone().text().then(t=>t.slice(0,70)));
const account=await signUp.json();
const authHeaders=(id,r)=>({cookie:r.headers.get('set-cookie').split(';')[0],'X-Jarvis-Member':id});
const h=authHeaders(account.id,signUp);
test('Creates a real member, no password or session token in storage, no owner defaults',async()=>{
 assert.equal(account.mode,'member');assert.equal(account.username,username);
 assert.ok(account.html.includes('id="profile"'));
 assert.ok(!account.voice);assert.ok(!account.salt);assert.ok(!account.verifier);
 assert.match(signUp.headers.get('set-cookie'),/^__Host-jarvis-member=.*Secure; HttpOnly; SameSite=Strict/);
 const rec=JSON.stringify(db.prepare('SELECT * FROM members').first());
 assert.ok(!rec.includes(password)&&!rec.includes(credential));
 const sess=db.prepare('SELECT * FROM member_sessions').first();
 assert.notEqual(sess.token_hash,h.cookie.split('=')[1]);
 assert.equal((await post('member/session',{},h)).status,200);
 assert.equal((await post('member/register',{...registration,username:username.toLowerCase()})).status,409);
});
test('Owner, guest and member routes are independent for all cookie combinations',async()=>{
 const admin=await post('unlock',{password:env.JARVIS_PASSWORD});
 const ownerCookie=admin.headers.get('set-cookie').split(';')[0];
 assert.equal((await post('member/session',{},{...h,cookie:ownerCookie})).status,401);
 assert.equal((await post('member/session',{}, {...h,'X-Jarvis-Member':crypto.randomUUID()})).status,401);
 assert.equal((await post('session',{},h)).status,401);
 assert.equal((await post('member/unlock',{},h)).status,404);
 assert.equal((await post('guest/member/login',{},h)).status,404);
 assert.equal((await post('member/chat',{},h)).status,401);
 const mixed={...h,cookie:ownerCookie+'; '+h.cookie};
 assert.equal((await post('member/session',{},mixed)).status,200);
 assert.equal((await post('session',{},mixed)).status,200);
 assert.equal((await post('member/login',registration,{Origin:'https://other.invalid'})).status,403);
 assert.equal((await post('member/register',registration,{},{})).status,503);
 assert.equal((await post('guest',{}, {},{})).status,200);
});
test('Login from another browser checks the password and does not invalidate other devices',async()=>{
 const input={username:'nova_7'};
 const result=await (await post('member/salt',input)).json();
 assert.equal(result.salt,salt);
 const wrong=await memberCredential(input.username,'a different passphrase',result.salt);
 assert.equal((await post('member/login',{...input,credential:wrong})).status,401);
 const right=await memberCredential(input.username,password,result.salt);
 const r=await post('member/login',{...input,credential:right});
 const signed=await r.json();assert.equal(signed.id,account.id);
 const h2=authHeaders(signed.id,r);assert.notEqual(h.cookie,h2.cookie);
 assert.equal((await post('member/session',{},h2)).status,200);
 assert.equal((await post('member/session',{},h)).status,200);
 const bye=await post('member/logout',{},h2);
 assert.match(bye.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await post('member/session',{},h2)).status,401);
 assert.equal((await post('member/session',{},h)).status,200);
});
test('Validation, reserved names, server-side attempt limits and oversized input',async()=>{
 const addr={'CF-Connecting-IP':'192.0.2.45'};
 for(const name of ['OwNeR','ab','visitor with spaces','admin','test*'])assert.equal((await post('member/salt',{username:name},addr)).status,400);
 assert.equal((await post('member/login',{username,password},addr)).status,400);
 assert.equal((await post('member/login',{username,credential:'a'.repeat(4100)},addr)).status,413);
 for(let i=1;i<=13;i++)assert.equal((await post('member/login',{username:'unusedname',credential},addr)).status,i===13?429:401);
});
test('Profiles remain isolated with the same password on one browser',async()=>{
 const records=new Map();globalThis.localStorage={getItem:k=>records.get(k)||null,setItem:(k,v)=>records.set(k,v)};
 const first=memberProfile(account.id),second=memberProfile(crypto.randomUUID());
 assert.throws(()=>memberProfile('jarvis.profile.v1'));
 for(const id of [undefined,first,second]){
   const vault=await unlock(password,{name:'Private name'},id);
   await vault.save('tasks',[id||'private owner']);
   await vault.save('provider',{groq:'provider-private-key'});
   await vault.close();
 }
 assert.equal(records.size,3);
 for(const [id,rec] of records){assert.ok(!rec.includes('Private name')&&!rec.includes('provider-private-key')&&!rec.includes('private owner'));
   const vault=await unlock(password,null,id);assert.deepEqual(vault.read('tasks'),[id==='jarvis.profile.v1'?'private owner':id]);await vault.close();}
 await assert.rejects(unlock('incorrect',null,first));
});
test('Session rotation, stale sign-out and expiry',async()=>{
 const next=await post('member/login',{username,credential},h);
 const renewed=authHeaders(account.id,next);
 assert.equal((await post('member/session',{},h)).status,401);
 const stale=await post('member/logout',{},{...renewed,'X-Jarvis-Member':crypto.randomUUID()});
 assert.equal(stale.headers.get('set-cookie'),null);
 assert.equal((await post('member/session',{},renewed)).status,200);
 db.prepare('UPDATE member_sessions SET expires=0').run();
 assert.equal((await post('member/session',{},renewed)).status,401);
});
test('Member tools use the member session and only the key supplied by that member',async t=>{
 const user=await post('member/login',{username,credential});
 const auth=authHeaders(account.id,user);
 const key='member-only-groq-credential';
 globalThis.jarvisVault={memberId:account.id,read:()=>({groq:key})};
 await import('../public/engine.js');
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   if(url.startsWith('/api/')){
     assert.equal(url,'/api/member/check');
     assert.equal(init.headers['X-Jarvis-Member'],account.id);
     assert.equal(init.credentials,'same-origin');
     return app.fetch(new Request(origin+url,{...init,headers:{...init.headers,Origin:origin,cookie:auth.cookie}}),env);
   }
   assert.equal(init.headers.Authorization,'Bearer '+key);
   return Response.json({data:[{id:'openai/gpt-oss-120b'},{id:'whisper-large-v3-turbo'}]});
 });
 assert.deepEqual(await globalThis.jarvis.api('check'),{ok:true});
});
