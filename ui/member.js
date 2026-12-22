const utf=new TextEncoder();
const toHex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
export function newSalt(){return toHex(crypto.getRandomValues(new Uint8Array(16)))}
export async function memberCredential(username,password,salt){
 if(!/^[a-f0-9]{32}$/.test(salt))throw Error('Unable to verify account details.');
 const material=await crypto.subtle.importKey('raw',utf.encode(password),'PBKDF2',false,['deriveBits']);
 const domain='jarvis-login-v1\0'+username.trim().toLowerCase()+'\0'+salt;
 return toHex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:utf.encode(domain)},material,256));
}
export function memberProfile(id){
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))throw Error('Invalid account identifier.');
 return 'jarvis.member.v1.'+id;
}
