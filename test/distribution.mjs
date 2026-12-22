import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import app from '../public/_worker.js';
import {makeDB} from './d1.mjs';
const origin='https://assistant.example';
const fixture=()=>({
  JARVIS_ACCOUNTS:makeDB(),
  JARVIS_FISH_KEY:'test-fish-'+crypto.randomUUID(),
  JARVIS_GROQ_KEY:'test-groq-'+crypto.randomUUID()
});
const guest=async(env={},host=origin)=>{
 const res=await app.fetch(new Request(host+'/api/guest',{method:'POST',headers:{Origin:host,'Content-Type':'application/json'},body:'{}'}),env);
 assert.equal(res.status,200);
 return res.json();
};
test('Guest mode runs without credentials and offers source before and after sign-in',async()=>{
 const {shared,html}=await guest();
 assert.match(readFileSync('public/_worker.js','utf8'),/const SITE_DEFAULTS=\{"origin":"","voiceId":""\};/);
 assert.deepEqual(shared,{groq:false,fish:false});
 const source=new URL(process.env.JARVIS_SOURCE_URL||'https://github.com/6yrvs/jarvis-web-open').href.replaceAll('&','&amp;');
 for(const markup of [html,readFileSync('public/index.html','utf8')]){
   assert.ok(markup.includes('href="'+source+'"'));
   assert.match(markup,/Source code · AGPLv3/);
   assert.ok(!markup.includes('__SOURCE_URL__'));
 }
 assert.deepEqual(readFileSync('public/license.txt'),readFileSync('LICENSE'));
});
test('Provider keys alone cannot enable shared use on a fork',async()=>{
 const env=fixture();
 for(const url of [undefined,'',origin+'/',origin+'.invalid','https://*.example','http://assistant.example','broken']){
   const x=await guest({...env,JARVIS_PUBLIC_ORIGIN:url,JARVIS_VOICE_ID:'a'.repeat(32)});
   assert.deepEqual(x.shared,{groq:false,fish:false});
 }
});
test('Shared voice requires a separate valid ID and is restricted to the configured host',async()=>{
 const env={...fixture(),JARVIS_PUBLIC_ORIGIN:origin};
 for(const id of [undefined,'bad','',0]){
   const {shared}=await guest({...env,JARVIS_VOICE_ID:id});
   assert.deepEqual(shared,{groq:true,fish:false});
 }
 env.JARVIS_VOICE_ID='a'.repeat(32);
 const ok=await guest(env);
 assert.deepEqual(ok.shared,{groq:true,fish:true});
 assert.ok(!JSON.stringify(ok).includes(env.JARVIS_VOICE_ID));
 assert.deepEqual((await guest(env,'https://preview.assistant.example')).shared,{groq:false,fish:false});
});
