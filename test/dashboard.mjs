import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import app from '../public/_worker.js';
const src=path=>readFileSync('public/'+path,'utf8');
const origin='https://assistant.example';
const {html}=await (await app.fetch(new Request(origin+'/api/guest',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'}),{})).json();
const event={preventDefault(){}};
const later=()=>new Promise(r=>setImmediate(r));

async function dashboard(ownerSync,memberId='',releasePrefs,keepWelcome=false){
 const listeners={},saved=new Map(),calls=[],downloads=[];
 class Node {
  constructor(tag){this.tag=tag;this.value='';this.style={};this.dataset={};this.children=[];this.text='';this.html='';this.events={};this.innerHTML='';this.scrollTop=0;this.hidden=false;
   this.classList={add(){},remove(){},toggle(){},contains:x=>this.className===x}}
  get childElementCount(){return this.children.length}
  get firstElementChild(){return this.children[0]}
  get lastElementChild(){return this.children.at(-1)}
  get textContent(){return this.text+this.children.map(t=>t.textContent||t).join('')}
  set textContent(s){this.text=String(s);this.children=[]}
  setAttribute(k,v){this[k]=v}
  removeAttribute(k){delete this[k]}
  focus(){}
  closest(){return null}
  querySelector(){return new Node('match')}
  addEventListener(k,cb){this.events[k]=cb}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.text='';this.children=nodes}
  remove(){}
  click(){if(this.download)downloads.push(this.download);return this.onclick?.(event)}
  showModal(){this.open=true}
  close(){this.open=false;this.events.close?.(event)}
 }
 const nodes=new Map(),buttons=[],sections=[];
 for(const [,tag,attr] of html.matchAll(/<([a-z0-9]+)\b([^>]*)>/gi)){
   const id=attr.match(/\bid="([^"]+)"/)?.[1];
   const n=new Node(tag);n.id=id;n.hidden=/\bhidden\b/.test(attr);
   if(id)nodes.set(id,n);
   if(tag==='button')buttons.push(n);
   if(tag==='section')sections.push(n);
   for(const [,k,v] of attr.matchAll(/data-([\w-]+)="([^"]+)"/g))n.dataset[k]=v;
 }
 const $=k=>{assert(nodes.has(k),'Missing '+k);return nodes.get(k)};
 $('network').append(new Node('span'));$('minutes').value='25';
 const document={
   body:new Node('body'),getElementById:$,createElement:t=>new Node(t),
   querySelectorAll:q=>q==='#inside>section'?sections:q==='[data-panel]'?buttons.filter(b=>b.dataset.panel):q==='[data-min]'?buttons.filter(b=>b.dataset.min):[],
   querySelector:()=>null,addEventListener:(k,f)=>listeners[k]=f,
 };
 const env=vm.createContext({document,console,crypto,AbortController,Blob,URL:class extends URL{static createObjectURL(b){env.result=b;return 'blob:test'}static revokeObjectURL(){}},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},matchMedia:()=>({matches:false}),navigator:{onLine:true},innerWidth:1300,innerHeight:750,TextEncoder,addEventListener:(k,f)=>listeners[k]=f,confirm:()=>true,
  orbit:{motion(){},show(){},active(){},level(){}},
  jarvis:{async api(k){calls.push(k);return {groq:true,fish:false}},setVolume(){},turns:()=>[],async stream(data,s,write){calls.push('stream');write('AI response')}},
  jarvisFormat:(el,t)=>{el.textContent=t},jarvisVault:{guest:!ownerSync&&!memberId,ownerSync,memberId,read:(k,d)=>k==='releasePrefs'&&releasePrefs?releasePrefs:d,async save(k,v){saved.set(k,structuredClone(v))}}});
 env.window=env;
 for(const name of ['day.js','console.js'])vm.runInContext(src(name),env,{filename:name});
 await later();
 if(!keepWelcome&&$('panel').open)$('releaseDone').click();
 return {$,saved,calls,downloads,env,listeners,buttons,submit:async q=>{$('query').value=q;$('bar').onsubmit(event);await later()},open:id=>buttons.find(b=>b.dataset.panel===id).click()};
}
test('Ctrl K, filter, keyboard selection, add, complete, undo, My day and timer presets stay local',async()=>{
 const {$,listeners,submit,calls,buttons}=await dashboard();
 listeners.keydown({...event,key:'k',ctrlKey:true});assert($('panel').open);assert.equal($('actions').hidden,false);
 $('actionQuery').value='my tasks';$('actionQuery').oninput();$('actionQuery').onkeydown({...event,key:'Enter'});
 assert.equal($('tasks').hidden,false);
 $('task').value='first task';$('todo').onsubmit(event);
 assert.match($('taskList').textContent,/1. first task/);
 $('panel').close();
 await submit('done 1');assert.equal($('taskProgress').textContent,'1 of 1 completed');
 $('undoTask').click();assert.equal($('taskProgress').textContent,'0 of 1 completed');
 await submit('my day');assert.match($('feed').textContent,/first task/);
 await submit('20% off £50');assert.match($('feed').textContent,/£40\.00/);
 buttons.find(b=>b.dataset.min==='5').click();assert.equal($('timer').textContent,'05:00');
 assert.deepEqual(calls,['status']);
});
test('Unsent text and attachments follow their conversation, stay off disk and clear on logout',async()=>{
 const {$,open,submit,saved,listeners}=await dashboard();
 await submit('Calculate 2*3');
 $('query').value='bring this back';$('attachment').files=[{name:'notes.txt',size:7,text:async()=> 'secret!'}];
 await $('attachment').onchange();
 $('new').click();assert.equal($('query').value,'');assert($('holding').hidden);
 open('history');assert(!$('drafts').hidden);
 $('drafts').children[0].children[0].click();assert.equal($('query').value,'bring this back');assert(!$('holding').hidden);
 assert(!JSON.stringify([...saved]).includes('bring this back'));assert(!JSON.stringify([...saved]).includes('secret!'));
 listeners['jarvis-lock']();assert.equal($('query').value,'');assert($('holding').hidden);
});
test('New unsent chats are recoverable, late file reads cannot cross chats and exports omit drafts',async()=>{
 const {$,open,submit,downloads,env}=await dashboard();
 let resolve;const pending=new Promise(r=>{resolve=r});
 $('query').value='pending draft';$('attachment').files=[{name:'old.txt',size:4,text:()=>pending}];const ready=$('attachment').onchange();
 $('new').click();resolve('test');await ready;assert($('holding').hidden);
 await submit('Test a response');$('query').value='not sent';$('exportChat').click();
 assert.equal(downloads.length,1);assert.equal(await env.result.text(),'YOU\nTest a response\n\nJ.A.R.V.I.S.\nAI response\n');
 open('history');$('drafts').children[0].children[0].click();
 assert.equal($('query').value,'pending draft');
});
test('Interrupting an answer parks only the original draft and file. No resend or late reply crosses chats',async()=>{
 const {$,open,submit,env,calls,saved}=await dashboard();
 let finish;
 env.jarvis.stream=async(_,signal,write)=>{
   calls.push('stream');write('incomplete');await new Promise(resolve=>finish=resolve);write('late output');
 };
 $('attachment').files=[{name:'reference.txt',size:4,text:async()=>'text'}];await $('attachment').onchange();
 await submit('Review this document');
 $('new').click();finish();await later();
 assert.equal($('query').value,'');assert($('holding').hidden);assert.doesNotMatch($('feed').textContent,/incomplete|late output/);
 open('history');$('drafts').children[0].children[0].click();
 assert.equal($('query').value,'Review this document');assert(!$('holding').hidden);
 assert.deepEqual(calls,['status','stream']);assert(!JSON.stringify([...saved]).includes('incomplete'));
});
test('A connection failure restores an unanswered question without overwriting a newer draft',async()=>{
 const {$,submit,env}=await dashboard();
 env.jarvis.stream=async()=>{throw Error('Offline')};
 await submit('Explain gravity');assert.equal($('query').value,'Explain gravity');
 env.jarvis.stream=async()=>{$('query').value='Next message';throw Error('Offline')};
 await submit('Try again');assert.equal($('query').value,'Next message');
});
test('The decorative surface stays within 1080p on a 4K display and pauses when hidden',()=>{
 let painted=0,running=0;
 const ctx={arc(){painted++},setTransform(){},beginPath(){},fill(){}};
 const events={},stars={getContext:()=>ctx},core={style:{}},wave={getContext:()=>ctx,clientWidth:0,clientHeight:0};
 const document={hidden:false,body:{classList:{toggle(){}},dataset:{}},createElement:()=>stars,
   addEventListener:(n,f)=>events[n]=f,querySelector:s=>({'#wave':wave,'#core':core,'#sky':{append(){}}})[s]};
 const env=vm.createContext({document,innerWidth:3840,innerHeight:2160,devicePixelRatio:1,matchMedia:()=>({matches:false}),
   requestAnimationFrame(){running++;return true},cancelAnimationFrame(id){if(id)running--},
   addEventListener:(n,f)=>events[n]=f,ResizeObserver:class{observe(){}}});
 env.window=env;vm.runInContext(src('orbit.js'),env);
 assert.equal(stars.width,1920);assert.equal(stars.height,1080);assert.equal(running,1);
 const first=painted;assert.equal(first,720);events.resize();assert.equal(painted,first);
 document.hidden=true;events.visibilitychange();assert.equal(running,0);
 env.innerWidth=1280;env.innerHeight=720;events.resize();assert.equal(painted,first);
 document.hidden=false;events.visibilitychange();assert.equal(running,1);
 assert.equal(stars.width,1280);assert.equal(stars.height,720);assert(painted>first);
 env.orbit.motion(false);assert.equal(running,0);env.orbit.show(false);assert.equal(running,0);
});
test('Research shares just the topic, links only real results and includes the sources in exports and Office briefs',async()=>{
 const {$,submit,env}=await dashboard();
 let request;
 await submit('First conversation');
 env.jarvis.api=async(k,b)=>{
  assert.equal(k,'search');assert.equal(b.q,'recycling');
  return {sources:[
   {url:'https://news.example/first',title:'First article',excerpt:'Recycling figures.'},
   {url:'javascript:wrong',title:'Bad link',excerpt:'n/a'},
   {url:'https://news.example/first#no',title:'Duplicate',excerpt:'n/a'},
   {url:'https://other.example/more',title:'Second article',excerpt:'More evidence.'}
  ]};
 };
 env.jarvis.turns=(a,b)=>{assert.equal(a.length,0);return [{role:'user',content:b}]};
 env.jarvis.stream=async(data,s,write)=>{request=data;write('A finding [1].')};
 await submit('Research recycling');
 assert(request.research);assert.match(request.messages[0].content,/\[2\] Second article/);
 assert.doesNotMatch(request.messages[0].content,/Bad link|Duplicate|First conversation/);
 assert.match($('feed').textContent,/2 sources/);
 $('exportChat').click();const text=await env.result.text();assert.match(text,/https:\/\/news.example\/first/);assert.doesNotMatch(text,/javascript:wrong/);
 await submit('Turn that into a PowerPoint');
 assert.equal($('format').value,'pptx');assert.match($('brief').value,/A finding/);assert.match($('brief').value,/other.example/);
});
test('No extra AI charge on missing research sources, cancelled confirmations or late search completion',async()=>{
 const {$,submit,env,calls}=await dashboard();
 env.jarvis.api=async()=>({sources:[]});
 await submit('Research no results');assert.match($('feed').textContent,/No usable sources/);
 env.confirm=()=>false;await submit('Research cancelled');assert.equal($('query').value,'Research cancelled');
 env.confirm=()=>true;
 let finish;
 env.jarvis.api=()=>new Promise(r=>finish=r);await submit('Research slow');
 $('new').click();finish({sources:[{url:'https://example.org',title:'Example',excerpt:'Late evidence'}]});await later();
 assert.deepEqual(calls,['status']);assert.doesNotMatch($('feed').textContent,/Late evidence/);
});
test('Maths carry-over is scoped to the active chat. Mode reaches the API and local data stays off the request',async()=>{
 const {$,submit,env,calls}=await dashboard();
 await submit('15% off £80');await submit('Divide that by 4');assert.match($('feed').textContent,/£17.00/);assert.deepEqual(calls,['status']);
 let request,context;
 env.jarvis.turns=(a,b)=>{context=b;assert.equal(a.length,0);return [{role:'user',content:b}]};
 env.jarvis.stream=async(d,s,write)=>{request=d;write('An answer')};
 $('answerMode').value='study';$('answerMode').onchange();
 await submit('Show your working');assert.equal(request.mode,'study');assert.match(context,/17.00/);
 $('new').click();await submit('Double that');assert.equal(context,'Double that');
 await submit('Make a PowerPoint about Rome');assert.equal($('brief').value,'Make a PowerPoint about Rome');
});
test('Owner settings and chats appear together. Private turns stay out of later saves.',async()=>{
 const input=[];
 const ownerSync={exchange:async x=>{
   input.push(structuredClone(x));
   return {prefs:{...x.prefs,name:'Alex',saveHistory:input.length===1?true:x.prefs.saveHistory},chats:x.chats};
 },close(){}};
 const {$,submit,saved}=await dashboard(ownerSync);
 assert.equal($('ownerPanel').hidden,false);assert.equal($('alias').value,'Alex');
 assert.equal($('saveHistory').checked,true);
 await submit('what time is it');
 $('saveHistory').checked=false;$('saveHistory').onchange();
 await submit('unsaved session question');
 $('saveHistory').checked=true;$('saveHistory').onchange();
 await submit('what is the date');
 await $('syncOwner').click();
 const chats=input.at(-1).chats;
 assert.equal(chats.length,1);assert.equal(chats[0].rows.length,2);
 assert.ok(!JSON.stringify(chats).includes('unsaved session'));
 assert.equal(saved.get('prefs').name,'Alex');
 $('erase').click();await $('syncOwner').click();
 assert.equal(input.at(-1).removed[0],chats[0].id);
});
test('Member saving only persists turns made while saving was on, including after reopening history',async()=>{
 const {$,submit,saved}=await dashboard(null,'test-member');
 const saving=on=>{$('saveHistory').checked=on;$('saveHistory').onchange()};
 await submit('session only one');
 saving(true);await submit('save this one');
 assert.deepEqual(saved.get('history')[0].rows.map(r=>r.question),['save this one']);
 saving(false);await submit('session only two');
 assert.equal(saved.get('history').length,1);
 saving(true);await submit('save this too');
 assert.deepEqual(saved.get('history')[0].rows.map(r=>r.question),['save this one','save this too']);
 $('new').click();saving(false);await submit('unsaved conversation');
 $('new').click();saving(true);await submit('new saved chat');
 assert.equal(saved.get('history').length,2);
 assert.ok(!JSON.stringify(saved.get('history')).includes('unsaved'));
});
test('Locking immediately after an owner edit flushes the last change first',async()=>{
 const changes=[];
 const {$,env}=await dashboard({exchange:async x=>{changes.push(x.prefs.name);return x},close(){}});
 env.jarvisVault.lock=async()=>{await env.jarvisVault.flushOwner();changes.push('locked')};
 $('alias').value='Taylor';$('alias').onchange();await $('signout').click();
 assert.deepEqual(changes.slice(-2),['Taylor','locked']);
});
test('Dashboard startup shows the current log for every role even when the sign-in screen predates the release',async()=>{
 const {updates}=await import('../public/updates.js');
 const {version,date}=updates[0];
 assert.ok(html.includes('datetime="'+date+'"'));
 assert.ok(html.includes('J.A.R.V.I.S. Web v'+version));
 assert.doesNotMatch(html,/__WEB_VERSION__|__RELEASE_NOTES__/);
 for(const group of ['Added','Removed','Fixed','Being improved'])assert.ok(html.includes(group+'</h3>'));
 const owner={exchange:async x=>x,close(){}};
 for(const role of ['guest','member','owner']){
   const {$,env,saved}=await dashboard(role==='owner'?owner:null,role==='member'?'demo':'',undefined,true);
   assert.equal($('updates').hidden,false);assert.equal($('panel').open,true);
   assert.equal($('updates').dataset.version,version);
   assert.equal($('releaseChoice').hidden,role==='guest');
   assert.equal($('panelTitle').textContent,'What’s new');
   $('onlyNew').checked=true;$('onlyNew').onchange();
   assert.equal(saved.has('releasePrefs'),role!=='guest');
   $('releaseDone').click();assert.equal($('panel').open,false);
   $('settings').click();$('updatesLink').click();assert.equal($('updates').hidden,false);
   $('close').click();$('quick').click();$('actionQuery').value='changelog';$('actionQuery').oninput();
   $('actionResults').children[0].click();assert.equal($('updates').hidden,false);
 }
});
test('Only show new versions hides a repeat and opens the next update',async()=>{
 const {updates}=await import('../public/updates.js');
 for(const version of [updates[0].version,'0.0.1']){
   const {$,env,saved}=await dashboard(null,'test-member',{onlyNew:true,version},true);
   assert.equal(!!$('panel').open,version!==updates[0].version);
   if($('panel').open)assert.equal(saved.get('releasePrefs').version,updates[0].version);
 }
});
test('The dotted brand appears in the gate and conversation, and both command spellings work',async()=>{
 const page=src('index.html');
 assert.ok(page.includes('<title>J.A.R.V.I.S. · Personal AI Assistant</title>'));
 assert.ok(page.includes('alt="J.A.R.V.I.S."'));
 assert.ok(html.includes('<h2>J.A.R.V.I.S.</h2>'));
 assert.equal(src('title.svg').match(/<circle /g).length,6);
 const {submit,$,calls}=await dashboard();
 await submit('J.A.R.V.I.S., add task Read a chapter');
 await submit('Hey Jarvis, add task Write a summary');
 await submit('J.A.R.V.I.S., my day');
 assert.match($('feed').textContent,/Read a chapter/);
 assert.match($('feed').textContent,/Write a summary/);
 assert.deepEqual(calls,['status']);
});

test('Multiline composer keeps paragraphs, protects shortcuts and sends a long plan exactly once',async()=>{
 const {env,$,submit}=await dashboard();
 assert.doesNotMatch(html.match(/<textarea id="query"[^>]*>/)[0],/maxlength/i);
 const field=$('query'),calls=[];
 env.jarvis.turns=(_,q)=>[{role:'user',content:q}];
 env.jarvis.stream=async(d,s,write)=>{calls.push(d.messages.at(-1).content);write('Ready')};
 const q='Add task test notes\n\n'+'line with detail 🚀\n'.repeat(700)+'LAST';
 field.scrollHeight=500;field.oninput();assert.equal(field.style.height,'192px');
 field.value=q;let submits=0;$('bar').requestSubmit=()=>submits++;
 for(const flags of [{shiftKey:true},{repeat:true},{isComposing:true},{}])field.onkeydown({...event,key:'Enter',...flags});
 assert.equal(submits,1);await submit(q);
 assert.deepEqual(calls,[q]);assert.equal(field.value,'');
});
test('Long plans visit every section, retain Unicode and restore the full draft on interruption',async()=>{
 const {env,$,submit}=await dashboard();
 const ui=env.jarvis;
 vm.runInContext(src('engine.js'),env);env.jarvis=ui;
 const input='x'.repeat(17999)+'🚀\n'+'Compact notes.\n'.repeat(3500)+'LAST LINE';
 const parts=[];
 ui.turns=(_,q)=>[{role:'user',content:q}];
 ui.stream=async(d,s,write)=>{
  const prompt=d.messages.at(-1).content;
  parts.push(prompt);write('Notes '+parts.length);
 };
 await submit(input);
 assert.match(parts.pop(),/^Answer the user once/);
 assert(parts.length>2&&parts.every(p=>p.length<=20000&&p.isWellFormed()));
 assert.equal(parts.map(p=>p.slice(p.indexOf('\n\n')+2)).join(''),input);
 let reads=0;
 ui.stream=async(d,s,write)=>{reads++;if(reads===2)throw Error('Disconnected');write('Notes')};
 await submit(input);
 assert.equal(reads,2);assert.equal($('query').value,input);
});
