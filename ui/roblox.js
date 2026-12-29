// Shared by the Windows app, the controller and the owner Worker.
// Only canonical decimal place IDs may reach the OS or enter a paired job.
export const robloxTools=(()=>{
 const place=s=>typeof s==='string'&&/^[1-9]\d{0,17}$/.test(s);
 const known=new Map([['fisch','16732694052'],['fish','16732694052'],['volleyball legends','73956553001240'],['vbl','73956553001240']]);
 function game(raw){
  if(typeof raw!=='string'||raw.length>400||/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(raw))return null;
  const s=raw.trim().replace(/^(?:place(?: id)?\s+|id\s+)/i,'');
  const id=s.match(/^https:\/\/(?:www\.)?roblox\.com\/games\/([1-9]\d{0,17})(?:\/[^?#\s]*)?\/?$/i)?.[1]||known.get(s.toLowerCase())||s;
  if(place(id))return {id};
  if(!/[\p{L}\p{N}]/u.test(s)||s.length>85||/^\d+$|[<>\\\/?#=&]|:\/\/|(?:\w+\.)+(?:com|net|org|exe|cmd|bat|ps1)\b|\b(?:password|token|api key|secret|pin code|private server|account number)\b|(?:gsk_|sk-|tvly-)[\w-]{8,}/i.test(s))return null;
  return {query:s};
 }
 function intent(text){
  if(typeof text!=='string')return null;
  const s=text.trim().replace(/^(?:(?:hey )?ultron[,!. ]+|please |(?:can|could|would) you )+/i,'').replace(/[.!?]+$/,'').replace(/,? (?:for me|please)$/i,'');
  if(/^(?:close|quit|exit) (?:my )?roblox(?: player)?$/i.test(s))return {kind:'leave'};
  if(/^(?:(?:is|check|show|what(?:'s| is)) (?:the |my )?)?(?:xternal |fisch )?macro(?: status| (?:still )?(?:running|working|on))$/i.test(s)||/^status of (?:my |the )?macro$/i.test(s))return {kind:'watch',value:'status'};
  if(/^(?:start overnight|(?:activate|start|run|enable) (?:my |the )?(?:fisch|fish) overnight(?: automation)?(?: mode| session)?|(?:start|run) overnight (?:fisch|fish)(?: mode| session)?|(?:launch|open|join) (?:roblox )?fisch (?:and |then )(?:start|run) (?:my |the )?(?:xternal )?(?:fisch )?macro(?: overnight)?)$/i.test(s))return {kind:'watch',value:'overnight'};
  const toggle=s.match(/^(enable|disable) (?:fisch |smart )?recovery$/i);
  if(toggle)return {kind:'watch',value:'recovery-'+(toggle[1].toLowerCase()==='enable'?'on':'off')};
  const ctrl=s.match(/^(start|open|launch|stop|restart|reset|check|close) (?:my |the )?(?:(?:xternal )?(?:fisch )?macro|xternal|fishing)$/i);
  if(ctrl)return {kind:'watch',value:({start:'start',launch:'start',open:'start',stop:'stop',close:'stop',restart:'restart',reset:'restart',check:'status'})[ctrl[1].toLowerCase()]};
  if(/^(?:play (?:music|spotify)|(?:launch|open|play) roblox(?: player)?)$/i.test(s))return null;
  const m=s.match(/^(?:join|play|open roblox (?:and )?join|launch roblox game) (.+?)(?: on roblox)?$/i)||s.match(/^(?:open|launch) (.+) on roblox$/i)||s.match(/^(?:open|launch) (fisch|volleyball legends|vbl)$/i);
  if(m||/^https:\/\/(?:www\.)?roblox\.com\/games\//i.test(s)||place(s)){
   const detail=game(m?m[1]:s);
   return detail?{kind:'game',...detail}:{kind:'invalid'};
  }
  return null;
 }
 const phone=a=>typeof a==='string'&&(/^(?:watch-(?:start|stop|status|restart|overnight|recovery-on|recovery-off)|leave-roblox)$/.test(a)||a.startsWith('join-')&&place(a.slice(5)));
 const safeText=(s,n)=>typeof s==='string'?s.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,n):'';
 const numeric=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0?String(x):place(x)?x:'';
 async function search(query,signal,send=fetch){
  const q=game(query)?.query;
  if(!q)throw Error('Enter a Roblox game name, public game link or place ID.');
  signal?.throwIfAborted();
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),7000);
  const cancel=()=>ac.abort();
  signal?.addEventListener('abort',cancel,{once:true});
  const get=async url=>{
   const r=await send(url,{signal:ac.signal,credentials:'omit',redirect:'error',headers:{Accept:'application/json'}});
   if(!r.ok||Number(r.headers.get('content-length'))>1500000)throw Error();
   const text=await r.text();if(text.length>1500000)throw Error();
   return JSON.parse(text);
  };
  try{
   const res=await get('https://apis.roblox.com/search-api/omni-search?SearchQuery='+encodeURIComponent(q)+'&SessionId='+crypto.randomUUID());
   const sections=Array.isArray(res.searchResults)?res.searchResults:[];
   const rows=sections.filter(s=>/^(?:Game|Games|Experience|Experiences)$/i.test(s?.contentGroupType)).flatMap(s=>Array.isArray(s.contents)?s.contents:[]).slice(0,16);
   const ids=rows.map(x=>numeric(x?.universeId)).filter(Boolean);
   const extra=new Map();
   if(ids.length&&rows.some(x=>!numeric(x?.rootPlaceId||x?.placeId))){
    try{
     const info=await get('https://games.roblox.com/v1/games?universeIds='+ids.join(','));
     for(const g of info.data||[])if(numeric(g?.id))extra.set(numeric(g.id),g);
    }catch{if(ac.signal.aborted)throw Error()}
   }
   signal?.throwIfAborted();
   const found=new Map();
   for(const x of rows){
    if(!x||x.isSponsored||x.isAd)continue;
    const detail=extra.get(numeric(x.universeId))||{};
    const id=numeric(detail.rootPlaceId||x.rootPlaceId||x.placeId),name=safeText(detail.name||x.name,85);
    const creator=safeText(detail.creator?.name||x.creatorName||x.creator?.name,56);
    if(id&&name&&!found.has(id))found.set(id,{id,name,creator});
   }
   return [...found.values()].slice(0,6);
  }catch{signal?.throwIfAborted();throw Error('Roblox search is unavailable. Paste a public game link or its place ID.')}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
 }
 return {intent,phone,game,place,search};
})();
