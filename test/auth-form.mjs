import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {makeDB} from './d1.mjs';
import app from '../public/_worker.js';

const env={JARVIS_ACCOUNTS:makeDB(),JARVIS_PASSWORD:crypto.randomUUID()};
const html=readFileSync('public/index.html','utf8'),origin='https://assistant.example';
const password=crypto.randomUUID(),username='member_Tester';
const storage=new Map(),cookies=new Map();
globalThis.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
globalThis.fetch=async (path,init)=>{
 if(path.startsWith('/api/member/'))assert.ok(!init.body.includes(password));
 const headers={Origin:origin,...init.headers};
 if(init.credentials!=='omit')headers.cookie=[...cookies.values()].join('; ');
 const r=await app.fetch(new Request(origin+path,{...init,headers}),env);
 const cookie=r.headers.get('set-cookie')?.split(';')[0];
 if(cookie)cookies.set(cookie.split('=')[0],cookie);
 return r;
};
// Test the real form controller with only those DOM methods it uses.
// Skip unrelated audio, rendering and dashboard startup in this Node test.
registerHooks({load(url,context,next){
 if(/\/public\/(console|engine|format|orbit)\.js$/.test(url))return {shortCircuit:true,format:'module',source:'export {}'};
 return next(url,context);
}});
globalThis.window={};
globalThis.addEventListener=globalThis.dispatchEvent=()=>{};
globalThis.setTimeout=()=>{};
globalThis.location={reload(){}};
const submit={preventDefault(){}};
async function gate(){
 let markup='';
 const elements=new Map(Array.from(html.matchAll(/<[^>]+ id="([^"]+)"[^>]*>/g),([tag,id])=>[id,{
   id,value:'',hidden:tag.includes(' hidden'),disabled:tag.includes(' disabled'),dataset:{},
   childNodes:[],replaceChildren(){},focus(){},select(){},remove(){},setAttribute(){},removeAttribute(){},querySelectorAll(){return []},
   insertAdjacentHTML(pos,str){markup=str}
 }]));
 globalThis.document={getElementById:id=>elements.get(id),addEventListener(){},removeEventListener(){},querySelector(){return null},body:{classList:{add(){},remove(){},toggle(){}}}};
 await import('../public/vault.js?test='+crypto.randomUUID());
 const field=id=>elements.get(id);
 const action=id=>field(id).onclick();
 const fill=(pw=password)=>{field('memberName').value=username;field('memberPass').value=pw;field('repeatPass').value=pw};
 const send=()=>field('memberFields').onsubmit(submit);
 return {field,action,fill,send,shown:()=>markup.includes('id="core"')&&markup.includes('id="updates"')};
}
test('Sign-up form and separate sign-in forms, guest access, private saved tasks and local sign-out',async()=>{
 let ui=await gate();
 ui.action('createAccount');
 assert.equal(ui.field('repeatPass').disabled,false);
 assert.equal(ui.field('ownerFields').hidden,true);
 ui.fill('short');await ui.send();assert.match(ui.field('problem').textContent,/12 characters/);
 ui.fill();ui.field('repeatPass').value='wrong';await ui.send();assert.match(ui.field('problem').textContent,/match/);
 ui.action('switchMode');assert.equal(ui.field('repeatPass').disabled,true);assert.equal(ui.field('memberPass').value,'');
 ui.action('switchMode');ui.fill();await ui.send();
 assert.ok(ui.shown(),ui.field('problem').textContent);
 assert.equal(window.jarvisVault.accountName,username);
 assert.equal(ui.field('memberPass').value,'');assert.equal(ui.field('repeatPass').value,'');
 await window.jarvisVault.save('tasks',['test task']);await window.jarvisVault.lock();
 ui=await gate();ui.action('chooseMember');ui.fill('bad password');await ui.send();
 assert.match(ui.field('problem').textContent,/username and password/);
 assert.equal(ui.shown(),false);
 ui.fill();await ui.send();assert.ok(ui.shown(),ui.field('problem').textContent);
 assert.deepEqual(window.jarvisVault.read('tasks'),['test task']);
 await window.jarvisVault.lock();
 ui=await gate();ui.action('chooseOwner');ui.action('gateBack');
 assert.equal(ui.field('ownerFields').hidden,true);
 await ui.action('asGuest');assert.equal(window.jarvisVault.guest,true);
 assert.equal(window.jarvisVault.read('tasks'),undefined);await window.jarvisVault.lock();
 ui=await gate();ui.action('chooseOwner');ui.field('pass').value=crypto.randomUUID();
 await ui.field('ownerFields').onsubmit(submit);assert.equal(ui.shown(),false);
 assert.equal(ui.field('pass').value,'');assert.match(ui.field('problem').textContent,/password/);
 ui.field('pass').value=env.JARVIS_PASSWORD;
 await ui.field('ownerFields').onsubmit(submit);assert.ok(ui.shown());
 assert.equal(window.jarvisVault.storageID,'jarvis.profile.v1');
 let finalWrite=false;
 window.jarvisVault.flushOwner=async()=>{await window.jarvisVault.save('prefs',{name:'Taylor'});finalWrite=true};
 assert.equal(window.jarvisVault.read('tasks'),undefined);
 await window.jarvisVault.lock();
 assert.equal(finalWrite,true);
 ui=await gate();ui.action('chooseOwner');ui.field('pass').value=env.JARVIS_PASSWORD;
 await ui.field('ownerFields').onsubmit(submit);
 assert.equal(window.jarvisVault.read('prefs').name,'Taylor');
 await window.jarvisVault.lock();
 assert.equal(env.JARVIS_ACCOUNTS.prepare('SELECT count(*) AS n FROM member_sessions').first().n,0);
 env.JARVIS_ACCOUNTS.prepare('DELETE FROM members WHERE username=?').bind(username.toLowerCase()).run();
 assert.equal(env.JARVIS_ACCOUNTS.prepare('SELECT count(*) AS n FROM members').first().n,0);
});
