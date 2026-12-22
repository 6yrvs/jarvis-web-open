import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import app from '../public/_worker.js';
import {unlock,exists} from '../public/store.js';
import '../public/engine.js';
import {render} from '../public/office.js';
const fake=new Map();
globalThis.localStorage={getItem:k=>fake.get(k)||null,setItem:(k,v)=>fake.set(k,v)};
const origin='https://assistant.example';
const password=crypto.randomUUID(),env={JARVIS_PASSWORD:password,JARVIS_VOICE_ID:'1234567890abcdef'.repeat(2)};
const headers={Origin:origin,'Content-Type':'application/json'};
const post=(path,data,extra={},override=env)=>app.fetch(new Request(origin+'/api/'+path,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(data)}),override);
const login=await post('unlock',{password});
assert.equal(login.status,200);
const gate=await login.json();
const cookie=login.headers.get('set-cookie').split(';')[0];
test('Owner routes locked until configured, login required for private tools, logout clears browser session',async()=>{
 assert.equal((await post('unlock',{password},{},{})).status,503);
 assert.equal((await post('unlock',{password:'unrelated password'})).status,401);
 assert.equal((await post('unlock',{password},{Origin:'https://elsewhere.invalid'})).status,403);
 for(const route of ['session','check','chat','speak','create','search','transcribe'])assert.equal((await post(route,{})).status,401);
 assert.equal((await post('session',{},{cookie})).status,200);
 assert.equal((await post('session',{},{cookie},{JARVIS_PASSWORD:crypto.randomUUID()})).status,401);
 assert.equal((await post('session',{},{cookie:cookie+'bad'})).status,401);
 assert.match((await post('lock',{},{cookie})).headers.get('set-cookie'),/Max-Age=0/);
 assert.match(login.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict/);
 assert.ok(!JSON.stringify(gate).includes(password));
 assert.doesNotMatch(readFileSync('public/index.html','utf8'),/id="core"|id="panel"/);
 assert.match(gate.html,/id="core"/);
});
const req=(path,data={},more={})=>app.fetch(new Request(origin+'/api/'+path,{headers:{...headers,cookie,...more},method:'POST',body:JSON.stringify(data)}),{...env,GROQ_API_KEY:'ignore-shared',FISH_API_KEY:'ignore-shared'});
const key1='test-groq-1234567890',key2='test-fish-1234567890',voice='1234567890abcdef1234567890abcdef';
const ai=globalThis.jarvis;
test('Content has unique references and is independent of any ChatGPT site',()=>{
 const index=readFileSync('public/index.html','utf8')+gate.html;
 const ids=Array.from(index.matchAll(/\bid="([^"]+)"/g),a=>a[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const f of ['vault','console','engine','_worker']){
   const js=readFileSync('public/'+f+'.js','utf8');
   assert.doesNotMatch(js,/chatgpt|oai-authenticated|PRIVATE_TEST_NAME/i);
   for(const [,id] of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),id);
 }
 assert.doesNotMatch(index,/chatgpt|PRIVATE_TEST_NAME/i);
 assert.match(index,/body class="locked"/);
});
test('New browser can create, lock and reopen a locally encrypted profile',async()=>{
 assert.equal(exists(),false);
 const profile=await unlock('apples lemons mango',{name:'Sample visitor'});
 assert.equal(exists(),true);
 await Promise.all([profile.save('tasks',[{text:'Example task'}]),profile.save('provider',{groq:key1,fish:key2}),profile.save('history',['Sample chat'])]);
 const record=Array.from(fake.values())[0];
 for(const secret of ['Sample visitor','Example task','apples lemons mango',key1,key2,'Sample chat'])assert.ok(!record.includes(secret));
 await profile.close();
 assert.equal(profile.read('provider'),undefined);
 await assert.rejects(unlock('incorrect test password',null));
 await assert.rejects(unlock('other profile',{}));
 const live=await unlock('apples lemons mango',null);
 assert.deepEqual(live.read('tasks'),[{text:'Example task'}]);
 assert.deepEqual(live.read('history'),['Sample chat']);
 assert.equal(live.read('provider').groq,key1);
 globalThis.jarvisVault=live;
});
test('Each request uses only its intended provider credential with same-origin authentication',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async (url,init)=>{
   if(url.startsWith('/api/')){
      assert.equal(init.credentials,'same-origin');assert.equal(init.redirect,'error');
      assert.ok(!JSON.stringify(init.body).includes(key1));
      const req=new Request(origin+url,{...init,headers:{...init.headers,cookie,Origin:origin}});
      if(url==='/api/search')assert.equal(req.headers.get('Authorization'),null);
      return app.fetch(req,env);
   }
   calls.push(new URL(url).hostname);
   const sent=new Headers(init.headers).get('authorization');
   if(url.includes('groq.com')){
     assert.equal(sent,'Bearer '+key1);
     return Response.json({data:[{id:'openai/gpt-oss-120b'},{id:'whisper-large-v3-turbo'}]});
   }
   if(url.includes('fish.audio')){
     assert.equal(sent,'Bearer '+key2);
     assert.equal(JSON.parse(init.body).reference_id,voice);
     return new Response('test',{headers:{'Content-Type':'audio/mpeg'}});
   }
   assert.equal(sent,null);
   if(url.includes('wikipedia.org'))return Response.json({query:{pages:[{title:'Test',fullurl:'https://example.org',extract:'Info'}]}});
   return new Response('<rss/>');
 });
 const status=await ai.api('connect',{groq:key1,fish:key2,voice,model:'openai/gpt-oss-120b',engine:'s3-pro-free'});
 assert.equal(status.groq,true);
 assert.equal(JSON.stringify(status).includes(key1),false);
 assert.deepEqual(await ai.api('check'),{ok:true});
 assert.equal(await (await ai.api('speak',{text:'Good evening'})).text(),'test');
 assert.equal((await ai.api('search',{q:'Test'})).sources.length,1);
 assert.equal(calls.length,4);
 assert.equal((await ai.api('disconnect')).groq,false);
 await assert.rejects(ai.api('check'));
});
test('Worker refuses shared credentials, invalid origins and uploads with credentials',async()=>{
 assert.equal((await req('check')).status,401);
 assert.equal((await req('speak',{text:'hello'})).status,401);
 assert.equal((await req('check',{},{Origin:'https://example.org'})).status,403);
 assert.equal((await req('search',{q:'gsk_'+'x'.repeat(16)})).status,400);
 assert.equal((await req('other')).status,404);
});
test('File generation and chat still use the existing Groq response formats',async t=>{
 const data={title:'Example',subtitle:'Sample',sections:[{heading:'Section',paragraphs:['Body'],bullets:[]}]};
 t.mock.method(globalThis,'fetch',async (url,init)=>{
   if(url.startsWith('/api/'))return app.fetch(new Request(origin+url,{...init,headers:{...init.headers,cookie,Origin:origin}}),env);
   const b=JSON.parse(init.body);
   if(b.stream)return new Response('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
   assert.equal(b.response_format.json_schema.name,'jarvis_docx');
   return Response.json({choices:[{message:{content:JSON.stringify(data)},finish_reason:'stop'}]});
 });
 await ai.api('connect',{groq:key1,fish:'',voice,model:'openai/gpt-oss-120b',engine:'s3-pro-free'});
 const {draft}=await ai.api('create',{kind:'docx',prompt:'A sample'});
 assert.ok(render('docx',draft).size>500);
 let answer='';
 await ai.stream({messages:[{role:'user',content:'Hello'}]},new AbortController().signal,t=>answer+=t);
 assert.equal(answer,'Hi');
});
import {guestSession} from '../public/guest.js';
test('Guest landing works before setup, also ignores owner cookies, and never issues an owner session',async()=>{
 const landing=readFileSync('public/index.html','utf8');
 assert.match(landing,/Continue as guest/);assert.match(landing,/Owner sign-in/);
 for(const [opts,config] of [[{},{}],[{cookie},env]]){
   const result=await post('guest',{},opts,config);
   assert.equal(result.status,200);
   assert.equal(result.headers.get('Set-Cookie'),null);
   const view=await result.json();
   assert.equal(view.mode,'guest');assert.ok(view.html.includes('id="core"'));
   for(const sensitive of [voice,password,cookie,key1,key2])assert.equal(JSON.stringify(view).includes(sensitive),false);
 }
 assert.equal(gate.mode,'owner');assert.equal(gate.voice,voice);
 assert.equal((await post('guest',{}, {Origin:'https://elsewhere.invalid'})).status,403);
});
test('Guest API exposes only the approved tools and cannot consume owner credentials',async()=>{
 for(const path of ['session','lock','unlock','account','status','config','guest','guest/check','unknown']){
   const r=await post('guest/'+path,{password},{cookie});
   assert.equal(r.status,404);assert.equal(r.headers.get('set-cookie'),null);
 }
 for(const path of ['check','speak','transcribe','create','chat']){
   const r=await req('guest/'+path,{text:'Good morning'});
   assert.equal(r.status,401);
 }
});
test('Guest keys, preferences, tasks and history exist for one tab only',async()=>{
 const original=[...fake.entries()];
 const a=guestSession(),b=guestSession();
 for(const key of ['provider','tasks','history','timer']){
   assert.equal(a.read(key),undefined);
   await a.save(key,{sample:'temporary'});
   assert.deepEqual(a.read(key),{sample:'temporary'});
   assert.equal(b.read(key),undefined);
 }
 await a.close();
 assert.equal(a.read('provider'),undefined);
 await assert.rejects(a.save('tasks',[]));
 assert.deepEqual([...fake.entries()],original);
});
test('Guest calls omit cookies, use their own key and leave the private profile untouched',async t=>{
 const owner=globalThis.jarvisVault,profile=guestSession(),stored=[...fake.entries()];
 t.after(()=>globalThis.jarvisVault=owner);
 globalThis.jarvisVault=profile;
 assert.equal((await ai.api('status')).groq,false);
 const key='guest-only-groq-credential';
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   if(url.startsWith('/api/')){
     assert.ok(url.startsWith('/api/guest/'));assert.equal(init.credentials,'omit');
     if(url.endsWith('search'))assert.ok(!init.headers.Authorization);
     return app.fetch(new Request(origin+url,{...init,headers:{...init.headers,Origin:origin}}),{});
   }
   if(url.includes('groq.com')){
     assert.equal(init.headers.Authorization,'Bearer '+key);
     return Response.json({data:[{id:'openai/gpt-oss-120b'},{id:'whisper-large-v3-turbo'}]});
   }
   assert.ok(!init.headers.Authorization);
   return url.includes('wikipedia')?Response.json({query:{pages:[{title:'Sample',fullurl:'https://example.org'}]}}):new Response('<rss/>');
 });
 await assert.rejects(ai.api('check'));
 assert.equal((await ai.api('search',{q:'Example'})).sources.length,1);
 await ai.api('connect',{groq:key,fish:'',voice:'',engine:'s3-pro-free',model:'openai/gpt-oss-120b'});
 assert.deepEqual(await ai.api('check'),{ok:true});
 await profile.close();
 assert.equal((await ai.api('status')).groq,false);
 assert.deepEqual([...fake.entries()],stored);
});
