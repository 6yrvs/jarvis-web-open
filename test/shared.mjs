import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeDB} from './d1.mjs';
import app from '../public/_worker.js';
import {guestSession} from '../public/guest.js';
import '../public/engine.js';
const base='https://assistant.example',originHeaders={Origin:base,'Content-Type':'application/json'};
const enabled={'X-Jarvis-Shared':'1'};
const setup=()=>({JARVIS_PUBLIC_ORIGIN:base,JARVIS_VOICE_ID:"1234567890abcdef".repeat(2),JARVIS_ACCOUNTS:makeDB(),JARVIS_PASSWORD:crypto.randomUUID(),JARVIS_GROQ_KEY:'gsk_'+crypto.randomUUID(),JARVIS_FISH_KEY:'sk-fish-'+crypto.randomUUID()});
const post=(env,path,body={},headers={},origin=base)=>app.fetch(new Request(origin+'/api/'+path,{method:'POST',body:body instanceof Blob?body:JSON.stringify(body),headers:{...originHeaders,Origin:origin,...headers}}),env);
const cookie=r=>r.headers.get('set-cookie').split(';')[0];
const audio=new Blob([new Uint8Array(512)],{type:'audio/webm'});
const prompt={messages:[{role:'user',content:'What colour is the sky?'}]};
const mp3=()=>new Response('voice-data',{headers:{'Content-Type':'audio/mpeg'}});
function provider(env,seen){
 return async(url,init)=>{
  const fish=url.startsWith('https://api.fish.audio/');
  assert.equal(init.headers.Authorization,'Bearer '+(fish?env.JARVIS_FISH_KEY:env.JARVIS_GROQ_KEY));
  assert.equal(init.redirect,'manual');
  seen.push(url);
  if(fish){
   assert.equal(init.headers.model,'s3-pro-free');
   assert.equal(JSON.parse(init.body).reference_id,'1234567890abcdef1234567890abcdef');
   return mp3();
  }
  assert.ok(url.startsWith('https://api.groq.com/openai/v1/'));
  if(url.endsWith('/models'))return Response.json({data:[{id:'openai/gpt-oss-120b'},{id:'whisper-large-v3-turbo'}]});
  if(url.endsWith('transcriptions')){
   assert.equal(init.body.get('model'),'whisper-large-v3-turbo');
   return Response.json({text:'Voice test'});
  }
  const json=JSON.parse(init.body);
  assert.equal(json.model,'openai/gpt-oss-120b');
  if(!json.stream)return Response.json({choices:[{finish_reason:'stop',message:{content:'{"title":"test"}'}}]});
  return new Response('data: {"choices":[{"delta":{"content":"Blue"}}]}\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
 }
}
test('Only named production secrets enable site services. No secret or voice identifier reaches a visitor',async()=>{
 const env=setup();
 for(const [path,b] of [['guest',{}],['member/register',{username:'NewUser',credential:'d'.repeat(64),salt:'b'.repeat(32)}],['unlock',{password:env.JARVIS_PASSWORD}]]){
  const response=await post(env,path,b);
  assert.equal(response.status,200);
  const result=await response.json();
  assert.deepEqual(result.shared,{groq:true,fish:true});
  for(const secret of [env.JARVIS_GROQ_KEY,env.JARVIS_FISH_KEY,env.JARVIS_PASSWORD])assert.ok(!JSON.stringify(result).includes(secret));
  if(path!=='unlock')assert.ok(!JSON.stringify(result).includes('1234567890abcdef1234567890abcdef'));
 }
 for(const [vars,origin] of [[{...env,JARVIS_ACCOUNTS:null},base],[env,'https://preview.assistant.example'],[{...env,JARVIS_GROQ_KEY:env.JARVIS_PASSWORD,JARVIS_FISH_KEY:''},base]]){
  const view=await (await post(vars,'guest',{}, {},origin)).json();
  assert.deepEqual(view.shared,{groq:false,fish:false});
  assert.equal((await post(vars,'guest/chat',prompt,enabled,origin)).status,503);
 }
 assert.deepEqual((await (await post({...env,JARVIS_FISH_KEY:null},'guest')).json()).shared,{groq:true,fish:false});
});
test('Guest front end chats, transcribes, creates files and plays speech without any client secret',async t=>{
 const env=setup(),seen=[];
 globalThis.jarvisVault=guestSession();
 jarvisVault.shared=(await (await post(env,'guest')).json()).shared;
 const upstream=provider(env,seen);
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(!url.startsWith('/api/'))return upstream(url,init);
  assert.ok(url.startsWith('/api/guest/'));
  assert.equal(init.credentials,'omit');
  assert.equal(init.headers.Authorization,undefined);
  assert.equal(init.headers['X-Jarvis-Shared'],'1');
  return app.fetch(new Request(base+url,{...init,headers:{Origin:base,...init.headers}}),env)
 });
 const api=globalThis.jarvis;
 const state=await api.api('status');assert.ok(state.groq&&state.fish&&state.sharedGroq&&state.sharedFish&&!state.temporary);
 assert.deepEqual(await api.api('check'),{ok:true});
 assert.deepEqual(await api.api('transcribe',audio),{text:'Voice test'});
 let answer='';await api.stream(prompt,new AbortController().signal,x=>answer+=x);assert.equal(answer,'Blue');
 assert.equal((await api.api('create',{kind:'docx',prompt:'Test document'})).draft.title,'test');
 assert.equal(await (await api.api('speak',{text:'One test'})).text(),'voice-data');
 assert.equal(seen.length,5);
 assert.equal(jarvisVault.read('provider'),undefined);
});
test('Authenticated members and owner can use shared services. Only the owner sees usage totals',async t=>{
 const env=setup(),seen=[];
 t.mock.method(globalThis,'fetch',provider(env,seen));
 const r=await post(env,'member/register',{username:'Member123',credential:'d'.repeat(64),salt:'b'.repeat(32)});
 const headers={cookie:cookie(r),'X-Jarvis-Member':(await r.json()).id,...enabled};
 assert.equal((await post(env,'member/speak',{text:'Hello'},{...headers,'X-Jarvis-Voice':'0'.repeat(32),'X-Jarvis-Engine':'s3-pro'})).status,200);
 assert.equal((await post(env,'member/chat',prompt,headers)).status,200);
 assert.equal((await post(env,'member/usage',{},headers)).status,404);
 assert.equal((await post(env,'usage',{},headers)).status,401);
 assert.equal((await post(env,'guest/usage')).status,404);
 const owner={cookie:cookie(await post(env,'unlock',{password:env.JARVIS_PASSWORD}))};
 assert.equal((await post(env,'speak',{text:'Hello'},{...owner,...enabled,'X-Jarvis-Engine':'s3-pro'})).status,200);
 assert.equal((await post(env,'transcribe',audio,{...owner,...enabled,'Content-Type':'audio/webm'})).status,200);
 const totals=await (await post(env,'usage',{},owner)).json();
 assert.deepEqual(totals.usage.map(i=>i.used),[1,0,40]);
 assert.deepEqual(totals.usage.map(i=>i.limit),[120,60,12000]);
 assert.equal((await post(env,'member/chat',prompt,enabled)).status,401);
 assert.equal(seen.length,4);
});
test('Only an authenticated owner can use AI when the site and network allowances are full',async t=>{
 const env={...setup(),JARVIS_CHAT_LIMIT:'2',JARVIS_MIC_LIMIT:'1',JARVIS_SPEECH_LIMIT:'40'};
 const seen=[];t.mock.method(globalThis,'fetch',provider(env,seen));
 const network={...enabled,'CF-Connecting-IP':'192.0.2.201'};
 const login=await post(env,'unlock',{password:env.JARVIS_PASSWORD},network);
 const owner={...network,cookie:cookie(login)};
 const registration=await post(env,'member/register',{username:'Reader201',credential:'d'.repeat(64),salt:'b'.repeat(32)},network);
 const member={...network,cookie:cookie(registration),'X-Jarvis-Member':(await registration.json()).id};
 const getUsage=async()=>((await (await post(env,'usage',{},owner)).json()).usage.map(row=>row.used));
 const send=(path,b,h)=>post(env,path,b,b===audio?{...h,'Content-Type':'audio/webm'}:h);
 const jobs=[['chat',prompt],['create',{kind:'docx',prompt:'Sample'}],['create',{kind:'study',prompt:'Maths'}],
   ['create',{kind:'operator',prompt:'Make a note'}],['transcribe',audio],['speak',{text:'Hello'}]];
 for(const [path,b] of jobs)assert.equal((await send(path,b,owner)).status,200,path);
 assert.deepEqual(await getUsage(),[0,0,0]);
 assert.equal((await send('guest/chat',prompt,network)).status,200);
 assert.equal((await send('member/chat',prompt,member)).status,200);
 assert.equal((await send('guest/transcribe',audio,network)).status,200);
 assert.equal((await send('member/speak',{text:'Hello'},member)).status,200);
 assert.deepEqual(await getUsage(),[2,1,40]);
 const before=seen.length;
 for(const [path,b] of jobs){
   const expected=b.kind==='operator'?403:429;
   assert.equal((await send('guest/'+path,b,owner)).status,expected,path);
   assert.equal((await send('member/'+path,b,member)).status,expected,path);
 }
 assert.equal((await send('chat',prompt,member)).status,401);
 assert.equal((await send('guest/chat',{...prompt,ownerSession:true},{...network,'X-Jarvis-Owner':'1'})).status,429);
 assert.equal(seen.length,before);
 for(const [path,b] of jobs)assert.equal((await send(path,b,owner)).status,200,path);
 assert.equal(seen.length,before+jobs.length);
 assert.deepEqual(await getUsage(),[2,1,40]);
 env.JARVIS_PASSWORD=crypto.randomUUID();
 assert.equal((await send('chat',prompt,owner)).status,401);
 assert.equal(seen.length,before+jobs.length);
});
test('Owner planning is independent of visitor burst limits and still respects provider failures and disabled services',async t=>{
 const env=setup(),seen=[],network={...enabled,'CF-Connecting-IP':'192.0.2.202'};
 const owner={...network,cookie:cookie(await post(env,'unlock',{password:env.JARVIS_PASSWORD},network))};
 const draft={kind:'operator',prompt:'Calculate a total'};
 let busy=false;
 t.mock.method(globalThis,'fetch',async(url,init)=>busy?new Response(null,{status:429}):provider(env,seen)(url,init));
 for(let i=0;i<10;i++)assert.equal((await post(env,'guest/create',{kind:'study',prompt:'Revision'},network)).status,i<6?200:429);
 assert.equal((await post(env,'guest/create',draft,network)).status,429);
 for(let i=0;i<12;i++)assert.equal((await post(env,'create',draft,owner)).status,200);
 assert.equal(seen.length,18);
 for(const [key,path,body] of [['JARVIS_CHAT_LIMIT','create',draft],['JARVIS_MIC_LIMIT','transcribe',audio],['JARVIS_SPEECH_LIMIT','speak',{text:'Test'}]]){
   const h=body===audio?{...owner,'Content-Type':'audio/webm'}:owner;
   assert.equal((await post({...env,[key]:'0'},path,body,h)).status,503);
 }
 assert.equal(seen.length,18);
 busy=true;
 const failed=await post(env,'create',draft,owner);
 assert.equal(failed.status,429);
 assert.match((await failed.json()).error,/Groq/);
});
test('Shared voice errors distinguish access, credit and outages without exposing provider data',async t=>{
 const env=setup();
 let status,calls=0;
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   assert.equal(init.headers.model,'s3-pro-free');
   calls++;
   return new Response(env.JARVIS_FISH_KEY,{status,headers:{'X-Private':env.JARVIS_VOICE_ID}});
 });
 const cases=[[400,/speech request/],[401,/key/],[402,/credit/],[403,/access/],[404,/find/],
  [413,/too long/],[422,/process/],[429,/busy/],[502,/temporarily/]];
 for(const [code,reason] of cases){
   status=code;
   const r=await post(env,'guest/speak',{text:'Hello.'},enabled);
   assert.equal(r.status,code===429?429:503);
   assert.equal(r.headers.get('X-Private'),null);
   const body=await r.text();
   assert.match(JSON.parse(body).error,reason);
   assert.ok(!body.includes(env.JARVIS_FISH_KEY)&&!body.includes(env.JARVIS_VOICE_ID));
 }
 assert.equal(calls,cases.length);
});
test('Site and network caps are enforced across concurrent requests and reloads before a provider call',async t=>{
 const env={...setup(),JARVIS_SPEECH_LIMIT:'2500',JARVIS_CHAT_LIMIT:'2',JARVIS_MIC_LIMIT:'1'};
 const seen=[];t.mock.method(globalThis,'fetch',provider(env,seen));
 const results=await Promise.all(Array.from({length:5},(_,n)=>post(env,'guest/chat',prompt,{...enabled,'CF-Connecting-IP':'192.0.2.'+n})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,200,429,429,429]);
 const requestVoice=(n,ip)=>post(env,'guest/speak',{text:'a'.repeat(n)},{...enabled,'CF-Connecting-IP':ip});
 assert.equal((await requestVoice(1200,'192.0.2.21')).status,200);
 assert.equal((await requestVoice(1200,'192.0.2.21')).status,200);
 assert.equal((await requestVoice(41,'192.0.2.21')).status,429);
 assert.equal((await requestVoice(100,'192.0.2.22')).status,200);
 assert.equal((await requestVoice(41,'192.0.2.23')).status,429);
 const mic=()=>post(env,'guest/transcribe',audio,{...enabled,'Content-Type':'audio/webm'});
 assert.equal((await mic()).status,200);assert.equal((await mic()).status,429);
 assert.equal(seen.length,6);
 const db=env.JARVIS_ACCOUNTS;
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM shared_usage').run()).includes('192.0.2.'));
 db.prepare('UPDATE shared_usage SET day=day-1').run();
 assert.equal((await mic()).status,200);
 assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM shared_usage').first()).count,1);
});
test('No provider calls when storage, validation, billing controls or origin checks fail',async t=>{
 const env=setup();let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;return mp3()});
 for(const [vars,body,h,status] of [
  [{...env,JARVIS_ACCOUNTS:{}},prompt,enabled,503],
  [{...env,JARVIS_CHAT_LIMIT:'0'},prompt,enabled,503],
  [{...env,JARVIS_CHAT_LIMIT:'invalid'},prompt,enabled,503],
  [env,prompt,{},401],[env,prompt,{...enabled,Authorization:'Bearer no-fallback'},400],
  [env,prompt,{...enabled,Origin:'https://example.org'},403],
  [env,{messages:[]},enabled,400]
 ])assert.equal((await post(vars,'guest/chat',body,h)).status,status);
 assert.equal((await post(env,'guest/speak',{text:'too long'.repeat(200)},enabled)).status,400);
 assert.equal((await post(env,'guest/transcribe',new Blob([new Uint8Array(1024*1024+1)]),{...enabled,'Content-Type':'audio/webm'})).status,413);
 assert.equal(calls,0);
});
test('Personal provider overrides cannot spend shared quota or leak its credentials on error',async t=>{
 const env=setup(), own='gsk_'+crypto.randomUUID();
 globalThis.jarvisVault=guestSession();jarvisVault.shared={groq:true,fish:true};
 const pass=await jarvis.api('connect',{groq:own,fish:''});
 assert.ok(pass.ownGroq&&pass.sharedFish&&!pass.sharedGroq);
 const refs=[];
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   if(url.startsWith('/api/'))return app.fetch(new Request(base+url,{...init,headers:{Origin:base,...init.headers}}),env);
   refs.push(init.headers.Authorization);
   return new Response(env.JARVIS_GROQ_KEY,{status:401})
 });
 await assert.rejects(jarvis.api('check'),/Check your API key/);
 assert.deepEqual(refs,['Bearer '+own]);
 const after=await jarvis.api('disconnect');assert.ok(after.sharedGroq&&after.sharedFish&&!after.temporary);
 await assert.rejects(jarvis.api('check'),e=>e.message.startsWith('Shared Groq')&&!e.message.includes(env.JARVIS_GROQ_KEY));
 assert.equal(refs.length,2);
});
test('Adaptive reasoning, quiz, and sourced answers each use a single capped provider request',async t=>{
 const env=setup(),bodies=[],seen=[],fake=provider(env,seen);
 t.mock.method(globalThis,'fetch',async(url,init)=>{bodies.push(JSON.parse(init.body));return fake(url,init)});
 for(const [q,mode,research,effort] of [['Hello','auto',false,'low'],['Compare two solutions','auto',false,'medium'],['Quiz me on this','study',false,'medium'],['Compare the extracts','careful',true,'medium'],['Compare the extracts','quick',false,'low']]){
   const r=await post(env,'guest/chat',{messages:[{role:'user',content:q}],mode,research},enabled);
   assert.equal(r.status,200);await r.text();const body=bodies.at(-1);
   assert.equal(body.reasoning_effort,effort);assert.equal(body.max_completion_tokens,2000);
   if(research)assert.match(body.messages[0].content,/untrusted data/);
   if(mode==='study')assert.match(body.messages[0].content,/ONE question/);
 }
 assert.equal(seen.length,5);
});

test('Owner sync isolates access, encrypts saved chats and merges concurrent changes',async()=>{
 const {ownerClient}=await import('../public/owner-sync.js');
 const env=setup(),password=env.JARVIS_PASSWORD;
 const headers={Cookie:cookie(await post(env,'unlock',{password}))};
 assert.equal((await post(env,'owner-sync')).status,401);
 for(const path of ['guest/owner-sync','member/owner-sync'])assert.equal((await post(env,path,{},headers)).status,404);
 assert.equal((await post(env,'owner-sync',{},headers,'https://another.example')).status,401);
 assert.equal((await post(env,'owner-sync',{revision:0,payload:'plain text'},headers)).status,400);
 const send=async body=>{
   const r=await post(env,'owner-sync',body,headers);
   assert.equal(r.status,200);return r.json();
 };
 const a=await ownerClient(password,send),b=await ownerClient(password,send);
 const chat=(q)=>({id:crypto.randomUUID(),at:Date.now(),rows:[{question:q,answer:'Welcome',key:'ignored',sources:[{url:'private'}]}]});
 const one=chat('hello'),two=chat('world');
 const prefs={name:'Taylor',hour:true,volume:75,saveHistory:true,motion:false,speech:false};
 await a.exchange({prefs:{...prefs,apiKey:'private'},chats:[one,chat('password is secret')]});
 const db=env.JARVIS_ACCOUNTS.prepare('SELECT * FROM owner_sync').first();
 assert.equal(db.revision,1);assert.ok(!db.payload.includes('Taylor'));
 const data=await b.pull();
 assert.deepEqual(data.prefs,prefs);assert.equal(data.chats.length,1);
 assert.deepEqual(Object.keys(data.chats[0].rows[0]),['question','answer','local']);
 await assert.rejects((await ownerClient(crypto.randomUUID(),send)).pull());
 const x={base:prefs,prefs:{...prefs,name:'Alex'},chats:[one]};
 const y={base:prefs,prefs:{...prefs,volume:40},chats:[two]};
 await Promise.all([a.exchange(x),b.exchange(y)]);
 const both=await a.pull();
 assert.equal(both.prefs.volume,40);assert.equal(both.prefs.name,'Alex');assert.equal(both.chats.length,2);
 await b.exchange({...y,removed:[one.id]});
 assert.deepEqual((await a.exchange(x)).chats.map(c=>c.id),[two.id]);
 a.close();await assert.rejects(a.pull());
 assert.equal((await post({...env,JARVIS_ACCOUNTS:null},'owner-sync',{},headers)).status,503);
});
test('Shared voice receives the name as a spoken word',async t=>{
 const env=setup();
 let spoken='';
 t.mock.method(globalThis,'fetch',async(url,init)=>{spoken=JSON.parse(init.body).text;return mp3()});
 const response=await post(env,'guest/speak',{text:'Hello from J.A.R.V.I.S. Web'},enabled);
 assert.equal(response.status,200);
 assert.equal(spoken,'Hello from Jarvis Web');
});

test('Preferences learn only when enabled and recall is bounded to saved, relevant, non-sensitive conversations',async()=>{
 const {read,learn,context}=(await import('../public/insight.js'),globalThis.jarvisInsight);
 const prefs=read('');
 assert.equal(learn(prefs,'I prefer short answers'),false);
 prefs.learn=true;assert.equal(learn(prefs,'I prefer short answers'),true);
 assert.equal(prefs.style,'Concise');
 assert.equal(learn(prefs,'I do not want detailed answers'),false);
 const q='How do supplier contracts affect revenue?';
 const chat={id:'another',rows:[{question:'Explain supplier revenue',answer:'Prior context.'}]};
 const sensitive={id:'secret',rows:[{question:'Supplier contracts revenue',answer:'My password is private'}]};
 const hidden={id:'current',rows:[{question:'Supplier contracts revenue rates',answer:'Current thread'}]};
 const chats=[hidden,chat,sensitive];
 assert.equal(context(prefs,q,chats,'current',true).previous,undefined);
 prefs.recall=true;
 assert.equal(context(prefs,q,chats,'current',false).previous,undefined);
 assert.equal(context(prefs,'Give me some music',chats,'current',true).previous,undefined);
 assert.equal(context(prefs,q,chats,'current',true).previous.answer,'Prior context.');
 assert.equal(read(JSON.stringify({brief:'My password'})).brief,'');
});
test('Interrupting needs sustained input above the normal listening threshold',async()=>{
 const voice=globalThis.jarvis;
 const monitor=voice.detector(true),normal=voice.detector();
 for(let i=0;i<8;i++){normal(.025,i*32);assert(!monitor(.025,i*32).heard)}
 assert(normal(.025,300).heard);assert(!monitor(.1,400).heard);
 for(let i=0;i<7;i++)monitor(.07,500+i*32);
 assert(monitor(0,800).heard);assert(monitor(0,1700).complete);
});
test('Speech failure falls back to a local voice only, in order, with no extra provider calls after switching',async()=>{
 const voice=globalThis.jarvis;
 const old=globalThis.speechSynthesis,ctor=globalThis.SpeechSynthesisUtterance;
 let calls=0,notify=0;const spoken=[];
 try{
   globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
   globalThis.speechSynthesis={
    getVoices:()=>[{localService:false,lang:'en-GB'},{localService:true,lang:'en-US'}],
    speak(item){assert(item.voice.localService);spoken.push(item.text);queueMicrotask(()=>item.onend())},cancel(){}
   };
   const n=voice.narration({fallback:true,synthesize:async()=>{calls++;throw Error('offline')},onbackup:()=>notify++});
   n.write('Hello from J.A.R.V.I.S. now. Next sentence. Last sentence.');
   assert(await n.finish());
   assert.equal(notify,1);assert(calls<=2);
   assert.match(spoken.join(' '),/Hello from Jarvis now\. Next sentence\. Last sentence\./);
   let stop=0;globalThis.speechSynthesis.speak=()=>{};globalThis.speechSynthesis.cancel=()=>stop++;
   const other=voice.narration({fallback:true,deviceOnly:true});
   other.write('Cancel this. ');const done=other.finish();await new Promise(r=>setImmediate(r));
   other.cancel();assert.equal(await done,false);assert.equal(stop,1);
   globalThis.speechSynthesis.getVoices=()=>[{localService:false,lang:'en-GB'}];assert.equal(voice.hasLocalVoice(),false);
 }finally{globalThis.speechSynthesis=old;globalThis.SpeechSynthesisUtterance=ctor}
});

test('Guest study generation uses the capped, structured request and research omits personal preferences',async t=>{
 const env=setup(),bodies=[],seen=[],fake=provider(env,seen);
 t.mock.method(globalThis,'fetch',async(url,init)=>{bodies.push(JSON.parse(init.body));return fake(url,init)});
 const response=await post(env,'guest/create',{kind:'study',prompt:'Revision about revenue'},enabled);
 assert.equal(response.status,200);
 const schema=bodies[0].response_format.json_schema;
 assert(schema.strict);assert.deepEqual(schema.schema.required,['topic','notes','cards','exam']);
 const personal={style:'Detailed',brief:'Personal sample'};
 for(const research of [false,true]){
   const r=await post(env,'guest/chat',{...prompt,personal,deep:research,research},enabled);
   assert.equal(r.status,200);await r.text();
   const system=bodies.at(-1).messages[0].content;
   assert.equal(system.includes('Personal sample'),!research);
   if(research)assert.match(system,/two different sites/);
 }
 assert.equal(seen.length,3);
});

test('Only the owner receives the Voice Operator shortcut',async()=>{
 const env=setup();
 for(const [route,body] of [['unlock',{password:env.JARVIS_PASSWORD}],['guest',{}],['member/register',{username:'VoiceTester',credential:'e'.repeat(64),salt:'c'.repeat(32)}]]){
   const r=await post(env,route,body);assert.equal(r.status,200);
   const {html}=await r.json();
   assert.equal(html.includes('id="operatorVoice"'),route==='unlock');
   assert.equal(html.includes('data-operator="voice"'),route==='unlock');
 }
});
test('Operator only plans structured Groq actions and rejects unfinished output',async t=>{
 const env=setup(),seen=[];
 let reason='stop';
 t.mock.method(globalThis,'fetch',async (url,init)=>{
   const body=JSON.parse(init.body);
   assert.equal(body.response_format.json_schema.name,'jarvis_operator');
   assert.equal(body.response_format.json_schema.strict,true);
   await provider(env,seen)(url,init);
   return Response.json({choices:[{finish_reason:reason,message:{content:'{"steps":[{"action":"timer","title":"Focus","text":"10"}]}'}}]});
 });
 const login=await post(env,'unlock',{password:env.JARVIS_PASSWORD});
 const headers={cookie:cookie(login),...enabled};
 const group=await post(env,'member/register',{username:'OperatorTester',credential:'d'.repeat(64),salt:'b'.repeat(32)});
 const member={cookie:cookie(group),'X-Jarvis-Member':(await group.json()).id,...enabled};
 const request={kind:'operator',prompt:'Focus for ten minutes'};
 assert.equal((await post(env,'guest/create',request,enabled)).status,403);
 assert.equal((await post(env,'guest/create',request,headers)).status,403);
 assert.equal((await post(env,'member/create',request,member)).status,403);
 assert.equal((await post(env,'create',request,member)).status,401);
 assert.equal((await post(env,'create',request,enabled)).status,401);
 assert.equal((await post(env,'guest/create',{...request,kind:['operator']},enabled)).status,400);
 assert.equal(seen.length,0);
 const plan=()=>post(env,'create',request,headers);
 assert.equal((await (await plan()).json()).draft.steps[0].text,'10');
 reason='length';assert.equal((await plan()).status,422);assert.equal(seen.length,2);
});
test('Operator validates the whole plan before enabling actions',async()=>{
 const {validate}=await import('../public/operator.js');
 const item=(action,text)=>({action,text,title:'Revision'});
 const ok=[item('task','Revise'),item('timer','25'),item('docx','Sample paragraph.'),item('pptx','Topic|Sales|Costs\nSummary|Profit'),item('xlsx','Subject|Score\nEnglish|7')];
 assert.equal((await validate(ok)).length,5);
 for(const s of [item('launch','shell'),item('timer','0'),item('search','https://example.org'),item('task','Use my password'),item('note','gsk_123456789'),{...ok[0],url:'other'},item('timer','14')]){
   await assert.rejects(validate([ok[1],s]));
 }
 await assert.rejects(validate(Array(9).fill(ok[0])));
});

test('Operator takes calculator input from explicit requests and ignores model-supplied answers',async()=>{
 const {validate,localSteps}=await import('../public/operator.js');
 const calc=s=>({'18*7':'= 126','144/12':'= 12','8+3':'= 11'})[s.replaceAll(' ','')]||null;
 const math=(text,title='Calculation')=>({action:'calculate',title,text});
 const note={action:'note',title:'Note',text:'Review cash flow'};
 const goal='First calculate 18 * 7 using the calculator. Then draft a note. Finally calculate 144 / 12 using the calculator.';
 const steps=await validate([math('126'),note,math('144 / 12 = 17')],calc,goal);
 assert.deepEqual(steps.map(s=>s.text),['18 * 7','Review cash flow','144 / 12']);
 for(const raw of ['18×7 = 999','18x7','18 times 7','18 * 7 =','18*7']){
   const [s]=await validate([math(raw)],calc);
   assert.equal(calc(s.text),'= 126');
 }
 const [s]=await validate([math('126','18*7')],calc);
 assert.equal(s.text,'18*7');
 const local=localSteps('Calculate 18 * 7\nNote: Review cash flow\n144 ÷ 12',calc);
 assert.deepEqual((await validate(local,calc)).map(s=>s.action),['calculate','note','calculate']);
 assert.equal(localSteps('Calculate 18 * 7, then open a file',calc),null);
 for(const bad of ['126','1 8*7','1/0','18*7 + bad','18*7 = call()']){
   await assert.rejects(validate([note,math(bad)],calc));
 }
 await assert.rejects(validate([math('126'),math('12')],calc,'Calculate 18*7'));
});
