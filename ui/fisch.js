// Shared validation for owner reports and temporary one-picture messages.
export const fisch=(()=>{
 const modes='setup ready starting observing active idle uncertain recovering attention offline stopped limit paused failed'.split(' ');
 const alerts='none power heat goal crash stalled closed offline limit unreadable paused stopped'.split(' ');
 const n=(x,max,min=0)=>Number.isSafeInteger(x)&&x>=min&&x<=max?x:null;
 const level=x=>n(x,9999,1);
 const time=x=>n(x,4102444800000,1);
 function session(s){
  if(!s||!time(s.start)||!time(s.end)||s.end<s.start||s.end-s.start>12*3600000)return null;
  return {start:s.start,end:s.end,cycles:n(s.cycles,99)||0,recovered:n(s.recovered,999)||0,first:level(s.first),last:level(s.last),retries:n(s.retries,2)||0,mode:modes.includes(s.mode)?s.mode:'stopped'};
 }
 function stats(s){
  if(!s||!time(s.at)||!level(s.goal)||!modes.includes(s.mode))return null;
  return {at:s.at,goal:s.goal,mode:s.mode,
   cycleDue:time(s.cycleDue),activity:time(s.activity),stage:n(s.stage,3)||0,cycles:n(s.cycles,99)||0,recovered:n(s.recovered,999)||0,
   smart:s.smart===true,timed:s.timed===true,allowed:s.allowed===true,managed:s.managed===true,autoStart:s.autoStart===true,level:level(s.level),read:time(s.read),manual:s.manual===true,
   reader:s.reader===true,auto:s.auto===true,quiet:s.quiet===true,miss:s.miss===true,preview:s.preview===true,
   start:time(s.start),first:level(s.first),since:time(s.since),xp:n(s.xp,999999999),rate:n(s.rate,999999999),
   caught:n(s.caught,99999999),lost:n(s.lost,99999999),retries:n(s.retries,2)||0,
   until:time(s.until),battery:n(s.battery,100),zone:n(s.zone,125,5),
   alarm:alerts.includes(s.alarm)?s.alarm:'none',milestone:level(s.milestone),alarmAt:time(s.alarmAt),
   history:Array.isArray(s.history)?s.history.slice(0,5).map(session).filter(Boolean):[]};
 }
 function metrics(s){
  const finished=!s.start&&s.history?.[0];
  const first=finished?finished.first:s.first,last=finished?finished.last:s.level;
  const gain=first&&last&&last>=first?last-first:null;
  const hours=s.read&&s.since?(s.read-s.since)/3600000:0;
  const perHour=gain>0&&hours>=.25&&(!finished||s.read<=finished.end&&s.since>=finished.start)?gain/hours:null;
  const remaining=s.level?Math.max(0,s.goal-s.level):null;
  return {gain,perHour,remaining,eta:remaining&&perHour?remaining/perHour:null};
 }
 const duration=ms=>{const m=Math.max(0,Math.floor(ms/60000));return m>=60?Math.floor(m/60)+'h '+m%60+'m':m+'m'};
 function intent(text){
  if(typeof text!=='string')return null;
  const q=text.trim().toLowerCase().replace(/^(?:(?:hey )?ultron[ ,.!]+|please |(?:could|can|would) you |tell me )+/,'').replace(/[.!?]+$/,'').replace(/ (?:please|for me)$/,'');
  if(/^(?:(?:what(?:'s| is)?|check|read|show|refresh)(?: me)? )?(?:my |the )?(?:current )?(?:fisch )?(?:level|lvl)(?: am i(?: (?:at|on))?)?(?: (?:in|on) fisch)?(?: right now| now| currently)?$/.test(q))return 'level';
  if(/^(?:(?:show|send|get|take)(?: me)? )?(?:a |my |the )?(?:(?:roblox|fisch|game) (?:window )?)?(?:preview|screenshot|screen|picture)(?: (?:of )?(?:my )?(?:game|fisch|roblox))?$/.test(q)&&/game|fisch|roblox|preview/.test(q))return 'preview';
  if(/^(?:(?:how did (?:my )?(?:fisch )?(?:grind|session|afk) go(?: overnight)?)|(?:(?:show|read|check)(?: me)? )?(?:my |the )?(?:afk|fisch|overnight|session) (?:status|progress|history|report|summary|recap))$/.test(q))return 'report';
  return null;
 }
 // Both ends use temporary P-256 keys. The relay sees public keys and sealed bytes.
 const validKey=k=>typeof k==='string'&&/^[A-Za-z0-9+/]{87}=$/.test(k)&&atob(k).charCodeAt(0)===4;
 const b64=bytes=>{let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.slice(i,i+8192));return btoa(out)};
 const raw=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const alg={name:'ECDH',namedCurve:'P-256'};
 async function keys(){
  const k=await crypto.subtle.generateKey(alg,false,['deriveKey']);
  return {pub:b64(new Uint8Array(await crypto.subtle.exportKey('raw',k.publicKey))),secret:k.privateKey};
 }
 async function aes(secret,pub){
  if(!validKey(pub))throw Error('Invalid receiver.');
  const peer=await crypto.subtle.importKey('raw',raw(pub),alg,false,[]);
  return crypto.subtle.deriveKey({name:'ECDH',public:peer},secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 }
 const context=(iv,id)=>({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('ULTRON preview '+id)});
 const packet=p=>p&&validKey(p.pub)&&typeof p.iv==='string'&&/^[A-Za-z0-9+/]{16}$/.test(p.iv)&&typeof p.data==='string'&&p.data.length>64&&p.data.length<=92000&&/^[A-Za-z0-9+/]+={0,2}$/.test(p.data)?{pub:p.pub,iv:p.iv,data:p.data}:null;
 async function seal(jpeg,pub,id){
  if(!(jpeg instanceof Uint8Array)||jpeg.length>68000||jpeg[0]!==255||jpeg[1]!==216)throw Error('Preview unavailable.');
  const k=await keys(),iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt(context(iv,id),await aes(k.secret,pub),jpeg);
  return {pub:k.pub,iv:b64(iv),data:b64(new Uint8Array(data))};
 }
 async function open(p,secret,id){
  if(!packet(p))throw Error('Missing picture.');
  const jpg=new Uint8Array(await crypto.subtle.decrypt(context(raw(p.iv),id),await aes(secret,p.pub),raw(p.data)));
  if(jpg[0]!==255||jpg[1]!==216)throw Error('Bad picture.');
  return 'data:image/jpeg;base64,'+b64(jpg);
 }
 return {stats,metrics,duration,intent,keys,validKey,seal,open,packet};
})();
