const utf8=new TextEncoder(), decode=new TextDecoder();
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const b64=a=>{
 let out='';
 const u=new Uint8Array(a);
 for(let i=0;i<u.length;i+=16384)out+=String.fromCharCode(...u.subarray(i,i+16384));
 return btoa(out);
};
const un64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const ownerID='jarvis.profile.v1';
const derive=async(pass,salt)=>{
 const root=await crypto.subtle.importKey('raw',utf8.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},root,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
};
export const exists=(storageID=ownerID)=>!!localStorage.getItem(storageID);
export async function unlock(pass,profile,storageID=ownerID){
 const aad=name=>utf8.encode(storageID+'.'+name);
 async function seal(key,name,data){
  const iv=bytes(12);
  const boxed=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(name)},key,utf8.encode(JSON.stringify(data)));
  return [b64(iv),b64(boxed)];
 }
 async function open(key,name,[iv,ct]){
  return JSON.parse(decode.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(iv),additionalData:aad(name)},key,un64(ct))));
 }
 const raw=localStorage.getItem(storageID);
 if(Boolean(raw)===Boolean(profile))throw Error('Profile changed. Reload and try again.');
 const header=raw?JSON.parse(raw):{salt:b64(bytes(16)),parts:{}};
 const key=await derive(pass,un64(header.salt));
 const data=Object.create(null);
 if(raw){
   const valid=await open(key,'test',header.test);
   if(valid!==storageID)throw Error('Incorrect password.');
   for(const [name,blob] of Object.entries(header.parts))data[name]=await open(key,name,blob);
 }else{
   data.prefs=profile;
   header.test=await seal(key,'test',storageID);
   header.parts.prefs=await seal(key,'prefs',profile);
   if(exists(storageID))throw Error('Profile already created. Reload to unlock.');
   localStorage.setItem(storageID,JSON.stringify(header));
 }
 let queue=Promise.resolve(),closed=false;
 function read(k,fallback){return closed?fallback:data[k]??fallback}
 function save(k,v){
   if(closed)return Promise.reject(Error('Locked'));
   const snapshot=structuredClone(v);
   const step=queue.then(async()=>{
     const boxed=await seal(key,k,snapshot);
     const curr=JSON.parse(localStorage.getItem(storageID));
     if(curr?.salt!==header.salt)throw Error('Profile changed. Reload J.A.R.V.I.S.');
     curr.parts[k]=boxed;
     localStorage.setItem(storageID,JSON.stringify(curr));
     data[k]=snapshot;
   });
   queue=step.catch(()=>{});
   return step;
 }
 async function close(){closed=true;await queue;for(const k of Object.keys(data))delete data[k]}
 return {read,save,close,storageID};
}
