// Shared by the web and Windows clients. Never serialise an entire device profile.
const encode=new TextEncoder(),decode=new TextDecoder();
const context=encode.encode('JARVIS owner sync v1');
const privateText=/\b(?:gsk_|sk-|sk_|tvly-|ek-fish-|ghp_|github_pat_)[\w.~+-]{8,}|\b(?:password|passcode|api key|security code|secret key|pin code|bearer|recovery phrase)\b/i;
const validId=id=>typeof id==='string'&&/^[\w-]{8,80}$/.test(id);
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function base64(data){
 let s='';
 for(let i=0;i<data.length;i+=8192)s+=String.fromCharCode(...data.subarray(i,i+8192));
 return btoa(s);
}
function preferences(raw={}){
 const out={};
 if(typeof raw.name==='string'&&!privateText.test(raw.name))out.name=raw.name.trim().slice(0,18);
 for(const k of ['hour','speech','motion','saveHistory'])if(typeof raw[k]==='boolean')out[k]=raw[k];
 if(typeof raw.coach==='string'&&raw.coach.length<=1400&&!privateText.test(raw.coach)){
   try{
     const value=JSON.parse(raw.coach);
     if(value&&typeof value==='object'&&!Array.isArray(value)){
       const {learn,style,recall,brief}=value;
       if(typeof learn==='boolean'&&typeof recall==='boolean'&&['Balanced','Concise','Detailed','Plain English','Step by step'].includes(style)
           &&typeof brief==='string'&&brief.length<=320)out.coach=JSON.stringify({learn,style,recall,brief});
     }
   }catch{}
 }
 if(Number.isFinite(raw.volume))out.volume=Math.max(0,Math.min(100,Math.round(raw.volume)));
 return out;
}
function cleanChat(chat){
 if(!validId(chat?.id)||!Number.isSafeInteger(chat.at)||chat.at<=0||!Array.isArray(chat.rows))return;
 const rows=[];
 for(const r of chat.rows.slice(-16)){
   if(typeof r?.question!=='string'||typeof r.answer!=='string'||!r.question||!r.answer||privateText.test(r.question+' '+r.answer))continue;
   rows.push({question:r.question.slice(0,8000),answer:r.answer.slice(0,6600),local:r.local===true});
 }
 if(rows.length)return {id:chat.id,at:chat.at,rows};
}
function merge(remote,local){
 const prefs=preferences(remote.prefs),base=preferences(local.base);
 for(const [k,v] of Object.entries(preferences(local.prefs))){
   if(!(k in prefs)||(k in base&&v!==base[k])||(k==='name'&&!prefs.name&&!(k in base)&&v))prefs[k]=v;
 }
 const removed=[...new Set([...(local.removed||[]),...remote.removed].filter(validId))].slice(0,512);
 const byId=new Map();
 for(const item of [...remote.chats,...local.chats]){
   const c=cleanChat(item);
   if(c&&!removed.includes(c.id)&&(!byId.has(c.id)||c.at>byId.get(c.id).at))byId.set(c.id,c);
 }
 let remaining=1040000;
 const chats=[];
 for(const c of [...byId.values()].sort((a,b)=>b.at-a.at)){
   const cost=encode.encode(JSON.stringify(c)).length+1;
   if(cost>remaining||chats.length===20)break;
   remaining-=cost;chats.push(c);
 }
 return {version:1,prefs,chats,removed};
}
export async function ownerClient(password,send){
 const root=await crypto.subtle.importKey('raw',encode.encode(password),'PBKDF2',false,['deriveKey']);
 password=null;
 let salt,key,cached,revision,closed=false;
 const check=()=>{if(closed)throw Error('Owner sync closed.')};
 async function pull(){
   check();
   const packet=await send({revision});
   check();
   if(!Number.isSafeInteger(packet.revision)||packet.revision<0||bytes(packet.salt).length!==16)throw Error('Invalid owner storage.');
   if(packet.revision===revision&&packet.salt===salt&&cached)return cached;
   if(packet.salt!==salt){
     key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:bytes(packet.salt),iterations:600000},root,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
     salt=packet.salt;
   }
   let data={version:1,prefs:{},chats:[],removed:[]};
   if(packet.revision!==0){
     const raw=bytes(packet.payload);
     const text=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12),additionalData:context},key,raw.slice(12));
     data=JSON.parse(decode.decode(text));
     if(data.version!==1||!Array.isArray(data.chats)||!Array.isArray(data.removed)||!data.prefs)throw Error('Unsupported owner data.');
   }
   check();revision=packet.revision;cached=data;
   return data;
 }
 async function exchange(local){
   for(let attempt=0;attempt<4;attempt++){
     const remote=await pull(),next=merge(remote,local),text=JSON.stringify(next);
     if(text===JSON.stringify(remote))return next;
     const iv=crypto.getRandomValues(new Uint8Array(12));
     const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context},key,encode.encode(text));
     const envelope=new Uint8Array(12+encrypted.byteLength);
     envelope.set(iv);envelope.set(new Uint8Array(encrypted),12);
     check();
     const saved=await send({revision,payload:base64(envelope)});
     check();
     if(saved.conflict)continue;
     if(saved.revision!==revision+1)throw Error('Sync could not be confirmed.');
     revision=saved.revision;cached=next;
     return next;
   }
   throw Error('Owner profile busy. Try again shortly.');
 }
 return {pull,exchange,close(){closed=true;key=null;cached=null;send=null}};
}
