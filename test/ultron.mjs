import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeDB} from './d1.mjs';
import app from '../public/_worker.js';
import {controls} from '../public/ultron.js';
const origin='https://owner.example',password=crypto.randomUUID();
let serial=0;
function fixture(){
 const env={JARVIS_PASSWORD:password,JARVIS_ACCOUNTS:makeDB(),JARVIS_PUBLIC_ORIGIN:origin};
 const call=(path,body={},cookie='',host=origin)=>app.fetch(new Request(host+'/api/'+path,{method:'POST',headers:{Origin:host,Cookie:cookie,'Content-Type':'application/json','CF-Connecting-IP':'fixture'+(++serial)},body:JSON.stringify(body)}),env);
 async function login(){
  const r=await call('unlock',{password}),cookie=r.headers.get('set-cookie').split(';')[0],token=crypto.randomUUID();
  return {cookie,token,html:(await r.json()).html,run:(op,data={})=>call('ultron',{op,token,...data},cookie)};
 }
 return {login,env,call};
}
async function setup(){
 const f=fixture(),desktop=await f.login(),phone=await f.login(),code='01234567';
 assert.equal((await desktop.run('begin',{code})).status,200);
 const link=async()=>{const r=await phone.run('pair',{code});assert.equal(r.status,200);assert.equal((await r.json()).linked,true)};
 return {...f,desktop,phone,code,link};
}
test('ULTRON is confined to the owner dashboard and the signed-in primary site',async()=>{
 const {desktop,call,env}=await setup();
 assert.match(desktop.html,/id="ultronOpen"/);
 assert.doesNotMatch((await (await call('guest')).json()).html,/data-ultron|ultronOpen/);
 for(const path of ['ultron','guest/ultron','member/ultron'])assert.ok([401,403,404].includes((await call(path,{op:'poll',role:'owner',token:desktop.token})).status));
 assert.equal((await call('ultron',{},desktop.cookie,'https://preview.example')).status,401);
 const preview='https://preview.example';const alt=await call('unlock',{password},'',preview);
 assert.equal((await call('ultron',{},alt.headers.get('set-cookie').split(';')[0],preview)).status,403);
 assert.equal((await call('ultron',{},desktop.cookie+'broken')).status,401);
 delete env.JARVIS_ACCOUNTS;
 assert.equal((await desktop.run('poll')).status,503);
});
test('A code is used once and both ends require their device and owner session',async()=>{
 const {desktop,phone,link,code,login}=await setup();
 assert.equal((await desktop.run('pair',{code})).status,403);
 await link();
 const third=await login();
 assert.equal((await third.run('pair',{code})).status,403);
 assert.equal((await third.run('status',{token:phone.token})).status,410);
 assert.equal((await phone.run('poll',{token:desktop.token})).status,410);
 assert.equal((await phone.run('status',{token:crypto.randomUUID()})).status,410);
 assert.equal((await third.run('begin',{code})).status,409);
});
test('Five wrong codes invalidate pairing. A stale phone request never reaches the laptop',async()=>{
 const {desktop,phone,env,link,code}=await setup();
 for(let i=0;i<5;i++)assert.equal((await phone.run('pair',{code:'12345678'})).status,403);
 assert.equal((await phone.run('pair',{code})).status,403);
 await desktop.run('begin',{code});await link();
 await phone.run('send',{id:crypto.randomUUID(),actions:['roblox']});
 env.JARVIS_ACCOUNTS.prepare('UPDATE ultron_pair SET sent=sent-13000').run();
 assert.equal((await (await desktop.run('poll')).json()).actions,undefined);
 assert.equal((await (await phone.run('status')).json()).state,'expired');
 env.JARVIS_ACCOUNTS.prepare('UPDATE ultron_pair SET seen=seen-26000').run();
 assert.equal((await desktop.run('poll')).status,410);
 assert.equal((await phone.run('status')).status,410);
});
test('Atomic claim, no arbitrary actions, no replay, and minimal outcomes',async()=>{
 const {desktop,phone,link}=await setup();await link();
 const id=crypto.randomUUID(),actions=['chrome','word'];
 for(const bad of [['close'],['shell'],['chrome','type'],['chrome,word'],['toString'],[{}],[],[...actions,...actions]])assert.equal((await phone.run('send',{id,actions:bad})).status,400);
 assert.equal((await phone.run('send',{id,actions})).status,200);
 assert.equal((await phone.run('send',{id,actions})).status,409);
 const rows=await Promise.all([desktop.run('poll'),desktop.run('poll')].map(async r=>(await r).json()));
 assert.deepEqual(rows.filter(r=>r.actions),[{linked:true,id,actions}]);
 assert.equal((await (await desktop.run('check',{id,step:1})).json()).proceed,true);
 assert.equal((await (await desktop.run('check',{id,step:1})).json()).proceed,false);
 assert.equal((await desktop.run('finish',{id,result:'some file contents'})).status,400);
 await desktop.run('finish',{id,result:'verified'});
 assert.deepEqual(await (await phone.run('status')).json(),{linked:true,id,state:'verified',step:1,total:2});
 assert.equal((await (await desktop.run('check',{id,step:2})).json()).proceed,false);
});
test('Stop, lock and either disconnect prevent further steps',async()=>{
 for(const mode of ['disconnect','lock','local']){
  const {desktop,phone,link,call}=await setup();await link();
  const id=crypto.randomUUID();
  await phone.run('send',{id,actions:['up','down']});await desktop.run('poll');
  assert.equal((await phone.run('stop',{id})).status,200);
  assert.equal((await (await desktop.run('check',{id,step:1})).json()).proceed,false);
  assert.equal((await (await desktop.run('finish',{id,result:'verified'})).json()).received,false);
  if(mode==='lock')await call('lock',{},phone.cookie);
  else await (mode==='local'?desktop:phone).run('disconnect');
  assert.equal((await desktop.run('poll')).status,410);
 }
});
test('Spoken laptop controls resolve only whole supported commands',()=>{
 assert.deepEqual(controls('Ultron, open Chrome and Roblox then turn the volume down.'),['chrome','roblox','down']);
 assert.deepEqual(controls('Turn down the volume'),['down']);
 assert.deepEqual(controls('Please launch GeForce NOW, then play Spotify'),['geforce','play']);
 for(const q of ['Do not open Chrome','Open Chrome then type something','Close Roblox','pause music and open chrome and open discord and open calculator','open https://example.org','open constructor',''])assert.deepEqual(controls(q),[]);
});
import {robloxTools as games} from '../public/roblox.js';
test('Game names and supported public links reduce to fixed place IDs. No private links or executable arguments',()=>{
 for(const s of ['Join Fisch','play fish on Roblox','join https://www.roblox.com/games/16732694052/Fisch'])assert.equal(games.intent(s).id,'16732694052');
 assert.equal(games.intent('Join Volleyball Legends').id,'73956553001240');
 assert.deepEqual(games.intent('ULTRON, can you start my macro?'),{kind:'watch',value:'start'});
 for(const s of ['join https://abc.invalid/1','join https://www.roblox.com/games/2/?privateServerLinkCode=1234','join 0000','join 1&x','join data://123','join sk-demo012345'])assert.equal(games.intent(s).kind,'invalid');
 for(const s of ['0','00','01','1;',' 5','1?','./app.exe',2,{},null])assert.equal(games.place(s),false);
});
test('Public search is bounded to game entries, de-duplicates and resolves universe IDs with a fixed endpoint',async()=>{
 const urls=[];
 const rows=await games.search('My Game',null,async (url,opts)=>{
  urls.push(url);assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
  return Response.json(urls.length===1?{searchResults:[{contentGroupType:'User',contents:[{name:'User',placeId:5}]},{contentGroupType:'Game',contents:[{name:'A',rootPlaceId:123},{name:'A',placeId:123},{name:'Ad',isSponsored:true,placeId:1},{name:'B',universeId:73},{placeId:'1?foo',name:'Bad'}]}]}:{data:[{id:73,rootPlaceId:127,name:'B',creator:{name:'Creator'}}]});
 });
 assert.equal(new URL(urls[0]).hostname,'apis.roblox.com');assert.equal(urls[1],'https://games.roblox.com/v1/games?universeIds=73');
 assert.deepEqual(rows,[{id:'123',name:'A',creator:''},{id:'127',name:'B',creator:'Creator'}]);
});
test('New fixed actions require an upgraded paired desktop and a fresh phone. Coarse health never exposes file names or counters',async()=>{
 const a=await setup();await a.link();
 assert.equal((await a.phone.run('send',{id:crypto.randomUUID(),actions:['watch-start']})).status,409);
 const f=fixture(),pc=await f.login(),phone=await f.login(),other=await f.login(),code='57412389';
 assert.equal((await pc.run('begin',{code,watch:'setup'})).status,200);
 assert.equal((await (await phone.run('pair',{code})).json()).watch,'setup');
 assert.equal((await other.run('search',{token:phone.token,query:'Example'})).status,410);
 assert.equal((await other.run('send',{token:phone.token,id:crypto.randomUUID(),actions:['watch-stop']})).status,410);
 for(const actions of [['watch-start','chrome'],['join-123','join-2'],['join-3&x'],['watch-F1'],['leave-word'],['watch-restart','watch-stop']]){
  assert.equal((await phone.run('send',{actions,id:crypto.randomUUID()})).status,400);
 }
 const id=crypto.randomUUID();assert.equal((await phone.run('send',{id,actions:['watch-start']})).status,200);
 assert.deepEqual((await (await pc.run('poll',{watch:'ready'})).json()).actions,['watch-start']);
 assert.equal((await (await pc.run('check',{id,step:1})).json()).proceed,true);
 assert.equal((await (await pc.run('finish',{id,result:'monitor',watch:'observing'})).json()).received,true);
 assert.equal((await (await phone.run('status')).json()).watch,'observing');
 await pc.run('poll',{watch:'active',counts:[5,7],file:'Main.ahk'});
 await pc.run('poll',{watch:'C:/Main.ahk'});
 assert.deepEqual(await (await phone.run('status')).json(),{linked:true,watch:'active',id,state:'monitor',total:1,step:1});
});

import {fisch} from '../public/fisch.js';
const numbers=()=>({at:Date.now(),goal:424,mode:'active',reader:true,preview:true,level:356,read:Date.now(),privateText:'hidden'});
async function linked(){
 const f=fixture(),pc=await f.login(),mobile=await f.login(),code='59178251',afk=numbers();
 assert.equal((await pc.run('begin',{code,watch:'active',afk})).status,200);
 const pair=await (await mobile.run('pair',{code})).json();assert.equal(pair.afk.level,356);assert.equal(pair.afk.privateText,undefined);
 return {...f,pc,mobile};
}
test('Fisch commands, ETA and same-level XP are optional, never guessed',()=>{
 assert.equal(fisch.intent('ULTRON, what level am I in Fisch?'),'level');
 assert.equal(fisch.intent('how did my fisch grind go overnight?'),'report');
 assert.equal(fisch.intent('show my game preview'),'preview');
 const s=numbers();assert.equal(fisch.metrics(s).eta,null);
 const m=fisch.metrics({...s,first:354,since:s.read-1800000});
 assert.equal(m.gain,2);assert.equal(m.perHour,4);assert.equal(m.eta,17);
});
test('Only a paired phone can read a fresh level and only the desktop can update it',async()=>{
 const {pc,mobile,login}=await linked(),other=await login(),id=crypto.randomUUID();
 assert.equal((await other.run('send',{id,actions:['fisch-level']})).status,410);
 assert.equal((await mobile.run('send',{id,actions:['fisch-level','chrome']})).status,400);
 assert.equal((await mobile.run('send',{id,actions:['fisch-level']})).status,200);
 assert.deepEqual((await (await pc.run('poll')).json()).actions,['fisch-level']);
 assert.equal((await (await pc.run('check',{id,step:1})).json()).proceed,true);
 assert.equal((await (await pc.run('finish',{id,result:'level',afk:{...numbers(),level:357}})).json()).received,true);
 const result=await (await mobile.run('status',{afk:{...numbers(),level:1}})).json();
 assert.equal(result.state,'level');assert.equal(result.afk.level,357);
});
test('One encrypted preview goes to the right device and expires on consumption',async()=>{
 const {pc,mobile,login}=await linked(),other=await login(),id=crypto.randomUUID(),k=await fisch.keys();
 const jpeg=new Uint8Array(55000);jpeg.set([255,216,255,224]);
 assert.equal((await mobile.run('send',{id,actions:['fisch-preview'],receiver:'invalid'})).status,403);
 assert.equal((await mobile.run('send',{id,actions:['fisch-preview'],receiver:k.pub})).status,200);
 const next=await (await pc.run('poll')).json();assert.equal(next.receiver,k.pub);
 assert.equal((await (await pc.run('check',{id,step:1})).json()).proceed,true);
 const picture=await fisch.seal(jpeg,next.receiver,id);
 assert.equal((await pc.run('finish',{id,result:'picture',picture:{data:'bad'}})).status,400);
 assert.equal((await (await pc.run('finish',{id,result:'picture',picture})).json()).received,true);
 const status=await (await mobile.run('status')).json();assert.equal(status.state,'picture');assert.equal(status.picture,undefined);
 assert.equal((await other.run('picture',{id,token:mobile.token})).status,404);
 const reply=await (await mobile.run('picture',{id})).json();
 const opened=await fisch.open(reply.picture,k.secret,id);
 assert.ok(opened.startsWith('data:image/jpeg;base64,/9j/'));
 assert.deepEqual(new Uint8Array(Buffer.from(opened.split(',')[1],'base64')),jpeg);
 assert.equal((await mobile.run('picture',{id})).status,404);
});
test('An expired or disconnected preview cannot be collected, and a missing permission fails closed',async()=>{
 const {pc,mobile,env}=await linked(),k=await fisch.keys(),id=crypto.randomUUID();
 const message={id,actions:['fisch-preview'],receiver:k.pub};
 await pc.run('poll',{afk:{...numbers(),preview:false}});
 assert.equal((await mobile.run('send',message)).status,403);
 await pc.run('poll',{afk:numbers()});await mobile.run('send',message);await pc.run('poll');await pc.run('check',{id,step:1});
 const jpg=new Uint8Array(300);jpg.set([255,216,255]);
 await pc.run('finish',{id,result:'picture',picture:await fisch.seal(jpg,k.pub,id)});
 env.JARVIS_ACCOUNTS.prepare('UPDATE ultron_picture SET until=1').run();
 assert.equal((await mobile.run('picture',{id})).status,404);
 assert.equal(env.JARVIS_ACCOUNTS.prepare('SELECT * FROM ultron_picture').first(),null);
 await mobile.run('disconnect');assert.equal((await mobile.run('status')).status,410);
});
test('Disconnect discards paired data even if a sealed preview was never collected',async()=>{
 const {pc,mobile,env}=await linked(),id=crypto.randomUUID(),k=await fisch.keys();
 await mobile.run('send',{id,actions:['fisch-preview'],receiver:k.pub});
 await pc.run('poll');await pc.run('check',{id,step:1});
 const jpg=new Uint8Array(250);jpg.set([255,216,255]);
 await pc.run('finish',{id,result:'picture',picture:await fisch.seal(jpg,k.pub,id)});
 const present=name=>!!env.JARVIS_ACCOUNTS.prepare('SELECT slot FROM ultron_'+name).first();
 const slots=['stats','device','picture'];
 assert.ok(slots.every(present));
 assert.equal((await mobile.run('disconnect')).status,200);
 assert.ok(!slots.some(present));
});
test('Only the signed-in owner can open a recent report. It never contains a picture or arbitrary strings',async()=>{
 const {pc,mobile,env,login,call}=await linked();
 const afk={...numbers(),secretName:'unknown',picture:'invalid'};
 await mobile.run('disconnect');
 assert.equal((await pc.run('saveAfk',{afk})).status,200);
 const owner=await login(),r=await (await owner.run('recap')).json();assert.equal(r.afk.level,356);
 assert.equal(r.afk.picture,undefined);assert.equal(r.afk.secretName,undefined);assert.equal(r.afk.preview,false);
 assert.notEqual((await call('ultron',{token:owner.token,op:'recap'})).status,200);
 await owner.run('clearAfk');assert.equal((await (await owner.run('recap')).json()).afk,null);
 await pc.run('saveAfk',{afk});
 env.JARVIS_ACCOUNTS.prepare('UPDATE ultron_recap SET until=1').run();
 assert.equal((await (await owner.run('recap')).json()).afk,null);
});
test('Overnight and recovery commands require the active laptop grant and only allow a single fixed action',async()=>{
 for(const action of ['watch-overnight','watch-recovery-off','watch-recovery-on']){
  const {pc,mobile}=await linked(),id=crypto.randomUUID(),actions=[action];
  assert.equal((await mobile.run('send',{id,actions})).status,403);
  const stats={...numbers(),managed:true,allowed:true,autoStart:true,smart:true,stage:1,activity:Date.now(),cycles:15,recovered:3};
  await pc.run('poll',{afk:stats});
  assert.equal((await mobile.run('send',{id,actions})).status,409);
  await pc.run('poll',{afk:{...stats,stage:0}});
  const read=await (await mobile.run('status')).json();
  assert.equal(read.afk.cycles,15);assert.equal(read.afk.recovered,3);
  assert.equal(read.afk.activity,stats.activity);assert.equal(read.afk.privateText,undefined);
  for(const bad of [[action,'chrome'],['watch-F3'],['watch-F4'],['watch-overnight-2']])assert.equal((await mobile.run('send',{id,actions:bad})).status,400);
  assert.equal((await mobile.run('send',{id,actions})).status,200);
  assert.deepEqual((await (await pc.run('poll')).json()).actions,actions);
 }
});
test('New spoken actions and report counters use bounded fields',()=>{
 assert.equal(games.intent('Start Fisch overnight').value,'overnight');
 assert.equal(games.intent('Start overnight').value,'overnight');
 assert.equal(games.intent('Disable smart recovery').value,'recovery-off');
 const afk=fisch.stats({...numbers(),activity:'a path',smart:'yes',stage:9,cycles:1234,allowed:1,events:['untrusted']});
 assert.deepEqual([afk.activity,afk.smart,afk.stage,afk.cycles,afk.allowed,afk.events],[null,false,0,0,false,undefined]);
});

async function rememberPhone(){
 const f=fixture(),pc=await f.login(),phone=await f.login(),trust=crypto.randomUUID(),code='25010389';
 assert.equal((await pc.run('begin',{code,trust,watch:'active',afk:numbers()})).status,200);
 const bad=await phone.run('pair',{code:'00000000',canRemember:true});
 assert.equal(bad.status,403);assert.equal(bad.headers.get('set-cookie'),null);
 const paired=await phone.run('pair',{code,canRemember:true});
 assert.equal(paired.status,200);
 const result=await paired.json(),header=paired.headers.get('set-cookie');
 assert.equal(result.remembered,true);
 assert.match(header,/^__Host-ultron-phone=.+; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=7776000$/);
 const proof=header.split(';')[0];
 const saved=f.env.JARVIS_ACCOUNTS.prepare('SELECT * FROM ultron_trust WHERE slot=1').first();
 assert.ok(saved);assert.notEqual(saved.pc,trust);assert.notEqual(saved.browser,proof.split('=')[1]);
 assert.ok(!JSON.stringify(result).includes(trust)&&!JSON.stringify(result).includes(proof.split('=')[1]));
 assert.equal((await pc.run('poll',{confirmTrust:true}).then(r=>r.json())).remembered,true);
 assert.equal((await phone.run('pair',{code,canRemember:true})).status,403);
 const use=(mobile,op='reconnect',extra={})=>f.call('ultron',{op,token:mobile.token,...extra},mobile.cookie+'; '+proof);
 return {...f,pc,phone,trust,proof,use};
}
test('Saved browser and laptop need owner sign-in, fresh presence and matching credentials',async()=>{
 const {login,pc,phone,call,trust,proof,use}=await rememberPhone();
 const browser=await login(),laptop=await login();
 assert.equal((await call('ultron',{token:browser.token,op:'reconnect'},proof)).status,401);
 assert.equal((await (await browser.run('reconnect',{trust,proof})).json()).linked,false);
 assert.equal((await (await laptop.run('standby',{trust:crypto.randomUUID()})).json()).remembered,false);
 assert.equal((await (await use(pc)).json()).linked,false);
 await pc.run('disconnect');
 assert.deepEqual(await (await use(browser)).json(),{linked:false,remembered:true});
 assert.deepEqual(await (await laptop.run('standby',{trust,watch:'observing'})).json(),{remembered:true,waiting:true});
 const linked=await (await use(browser)).json();
 assert.equal(linked.linked,true);assert.equal(linked.watch,'observing');
 assert.equal((await phone.run('status')).status,410);
 const id=crypto.randomUUID();
 assert.equal((await browser.run('send',{actions:['up'],id})).status,200);
 assert.equal((await (await use(phone)).json()).linked,false);
 const work=await (await laptop.run('poll')).json();
 assert.equal(work.resumed,true);assert.equal(work.id,id);
 assert.equal((await (await use(phone)).json()).linked,false);
 await laptop.run('finish',{id,result:'verified'});
 assert.equal((await (await use(phone)).json()).linked,true);
 assert.equal((await browser.run('status')).status,410);
 await call('lock',{},phone.cookie);
 assert.equal((await laptop.run('poll')).status,410);
});
test('Either device can revoke. Expiry, credential rotation and stale heartbeats cannot restore access',async()=>{
 for(const side of ['desktop','mobile','expiry','stale','password']){
  const {login,env,pc,phone,trust,use,call}=await rememberPhone();
  if(side==='desktop')await pc.run('forget',{trust});
  if(side==='mobile')assert.match((await use(phone,'forget')).headers.get('set-cookie'),/Max-Age=0/);
  if(side==='expiry')env.JARVIS_ACCOUNTS.prepare('UPDATE ultron_trust SET until=0').run();
  if(side==='stale')env.JARVIS_ACCOUNTS.prepare('UPDATE ultron_pair SET seen=0').run();
  if(side==='password'){
   env.JARVIS_PASSWORD=crypto.randomUUID();
   const response=await call('unlock',{password:env.JARVIS_PASSWORD});
   const changed={token:crypto.randomUUID(),cookie:response.headers.get('set-cookie').split(';')[0]};
   assert.equal((await (await use(changed)).json()).remembered,false);
  }
  if(side==='desktop'||side==='mobile')assert.equal((await phone.run('status')).status,410);
  if(side==='password'){
   assert.equal((await use(phone)).status,401);env.JARVIS_PASSWORD=password;
   continue;
  }
  const res=await use(await login()),r=await res.json();
  assert.equal(r.linked,false);assert.equal(r.remembered,side==='stale');
  if(side!=='stale'){
   assert.match(res.headers.get('set-cookie'),/Max-Age=0/);
   assert.equal((await (await pc.run('standby',{trust})).json()).remembered,false);
  }
 }
});
test('Temporary links and older clients never issue a saved browser cookie',async()=>{
 for(const saved of [true,false]){
  const f=fixture(),pc=await f.login(),phone=await f.login(),code='12445678';
  await pc.run('begin',{code,...(saved?{trust:crypto.randomUUID()}:{})});
  const res=await phone.run('pair',{code,canRemember:!saved});
  assert.equal(res.headers.get('set-cookie'),null);
  assert.equal((await res.json()).linked,true);
  assert.equal(f.env.JARVIS_ACCOUNTS.prepare('SELECT * FROM ultron_trust').first(),null);
 }
});

test('Reopening a saved browser keeps level progress but drops initial preview and Close Roblox permissions',async()=>{
 const {login,phone,use,pc,env}=await rememberPhone(),other=await login();
 assert.equal((await (await phone.run('status')).json()).afk.preview,true);
 const r=await (await use(other)).json();
 assert.equal(r.afk.level,356);assert.equal(r.afk.preview,false);
 assert.equal((await (await other.run('status')).json()).afk.preview,false);
 assert.equal((await phone.run('status')).status,410);
 const k=await fisch.keys();
 for(const action of ['fisch-preview','leave-roblox']){
  assert.equal((await other.run('send',{id:crypto.randomUUID(),actions:[action],receiver:k.pub})).status,403);
 }
 assert.equal((await (await pc.run('poll')).json()).resumed,true);
 const live=env.JARVIS_ACCOUNTS.prepare('SELECT expires FROM ultron_pair').first();
 assert.ok(live.expires<=Date.now()+900000);
 env.JARVIS_ACCOUNTS.prepare('UPDATE ultron_pair SET expires=0').run();
 assert.equal((await other.run('status')).status,410);
 assert.equal((await (await use(other)).json()).linked,false);
});

test('Paired dashboard only receives bounded status. A remote stop matches one approved run',async()=>{
 const {desktop,phone,link,login}=await setup();await link();
 const outsider=await login(),run=crypto.randomUUID();
 assert.equal((await outsider.run('status')).status,410);
 const overview={phase:'running',step:1,total:3,mode:'Eco',gaming:false,run};
 await desktop.run('poll',{overview:{...overview,name:'SECRET',draft:'PRIVATE',file:'NOT SHARED'}});
 const view=await (await phone.run('status')).json();assert.deepEqual(view.overview,overview);
 const data={id:crypto.randomUUID(),actions:['routine-stop'],receiver:run};
 assert.equal((await outsider.run('send',data)).status,410);
 assert.equal((await phone.run('send',{...data,receiver:crypto.randomUUID()})).status,409);
 assert.equal((await phone.run('send',{...data,actions:['routine-stop','chrome']})).status,400);
 assert.equal((await phone.run('send',data)).status,200);
 const next=await (await desktop.run('poll')).json();
 assert.deepEqual(next.actions,['routine-stop']);assert.equal(next.receiver,run);
 assert.equal((await (await desktop.run('check',{id:data.id,step:1})).json()).proceed,true);
 await desktop.run('finish',{id:data.id,result:'stopped'});
 await desktop.run('poll',{overview:null});
 assert.equal((await (await phone.run('status')).json()).overview,undefined);
 await desktop.run('poll',{overview:{...overview,mode:'private words'}});
 assert.equal((await (await phone.run('status')).json()).overview,undefined);
});
test('Coursework checks run in the browser from supplied text and distinguish weak matches',async()=>{
 await import('../public/coursework.js');
 const result=globalThis.jarvisCourse.plan('P1 Explain profit margins.\nM2 Analyse customer demand.','Profit margins can be measured using turnover.','Class notes');
 assert.equal(result.rows.length,2);assert.ok(result.rows[0].quote);assert.equal(result.rows[1].quote,undefined);
 assert.match(result.text,/Class notes/);assert.match(result.revision,/M2/);
});

test('Direct ULTRON entry contains just the locked shell and launches at the owner URL',async()=>{
 const {readFileSync}=await import('node:fs');
 const page=readFileSync('public/ultron.html','utf8');
 assert.match(page,/data-ultron-entry="yes"/);
 assert.match(page,/hidden id="welcomeGate"/);
 assert.doesNotMatch(page,/<aside|id="operator"|id="ultronOpen"/);
 assert.equal(JSON.parse(readFileSync('public/ultron.webmanifest')).start_url,'/ultron');
 assert.doesNotMatch(readFileSync('public/index.html','utf8'),/data-ultron-entry/);
});
test('Writing commands, planning and course review stay distinct',async()=>{
 await import('../public/coursework.js');
 const c=globalThis.jarvisCourse;
 for(const q of ['Create me a well detailed coursework on cash flow','ULTRON, write my assignment on marketing','Can you draft an essay about the business plan?','Jarvis please write my BTEC Business course work on market research','Coursework on customer needs'])assert.ok(c.writing(q),q);
 for(const q of ['Review my Business coursework','Coursework mode','Prepare coursework','Make a checklist for my assignment','Create a plan for my essay','Open Roblox','Write an email about my homework'])assert.ok(!c.writing(q),q);
 assert.throws(()=>c.prompt('Write my coursework'),/topic/);
 assert.throws(()=>c.prompt('Business','x'.repeat(33000)),/shorter/);
});
test('A single model call produces an editable Word document, flags missing labels and respects cancellation',async()=>{
 await import('../public/coursework.js');
 const c=globalThis.jarvisCourse,office=await import('../public/office.js');
 const ac=new AbortController(),task='Write a detailed assignment on cash flow. P3 M3 D2',calls=[];
 const create=async(path,body)=>{
  calls.push({path,body});
  return {draft:{title:'Cash flow',subtitle:'',sections:[{heading:'P3',paragraphs:['A bakery pays upfront. [Evidence needed]'],bullets:[]}]}};
 };
 const args={task,work:'Opening balance £500',refs:'Smith 2025',web:true};
 const result=await c.compose(create,ac.signal,args);
 assert.equal(calls.length,1);assert.equal(calls[0].path,'create');
 assert.equal(calls[0].body.kind,'docx');assert.equal(calls[0].body.coursework,true);
 for(const expected of ['British English','Harvard','£500','Smith 2025','P3 M3 D2'])assert.ok(calls[0].body.prompt.includes(expected));
 assert.match(result.summary,/Missing labels · M3, D2/);assert.match(result.summary,/1 evidence gap/);
 for(const draft of [result.data,c.fromText(result.text)]){
  const blob=office.render('docx',draft);
  assert.ok(Buffer.from(await blob.arrayBuffer()).includes(Buffer.from('word/document.xml')));
 }
 ac.abort();await assert.rejects(c.compose(create,ac.signal,args),{name:'AbortError'});assert.equal(calls.length,1);
});
