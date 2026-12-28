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
