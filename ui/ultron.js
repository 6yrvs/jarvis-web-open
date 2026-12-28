// Everything kept here lives for just this signed-in page. No background microphone.
const names={chrome:'Chrome',roblox:'Roblox',discord:'Discord',calculator:'Calculator',notepad:'Notepad',word:'Word',excel:'Excel',powerpoint:'PowerPoint',spotify:'Spotify',edge:'Edge',steam:'Steam',geforce:'GeForce NOW',up:'Volume up',down:'Volume down',play:'Play Spotify',pause:'Pause Spotify'};
const words=new Map(Object.entries(names).map(([k,v])=>[v.toLowerCase(),k]));
export function controls(text){
 if(typeof text!=='string'||text.length>180)return [];
 const line=text.toLowerCase().trim().replace(/^(?:(?:hey )?ultron[,.! ]+|please |(?:can|could|would) you )+/,'').replace(/[.!?]+$/,'').replace(/,? (?:for me|please)$/,'');
 const parts=line.split(/(?:,\s*(?:(?:and )?then |and )?|\s+(?:and then|and|then)\s+)/);
 const ids=parts.map(part=>{
  const app=part.replace(/^(?:open(?: up)?|launch|start) /,'').replace(/^(?:my |the )/,'').replace(/^(?:google chrome|browser)$/,'chrome').replace(/^microsoft /,'').replace(/^(?:roblox player|road blocks)$/,'roblox').replace(/^ge force now$/,'geforce now');
  if(/^turn (up|down) (?:the |my )?volume$/.test(part))return part.split(' ')[1];
  if(/^(?:turn (?:the )?)?volume (up|down)$/.test(part))return part.split(' ').at(-1);
  if(/^(play|pause) (?:music|spotify)$/.test(part))return part.split(' ')[0];
  const id=words.get(app);
  return ['up','down','play','pause'].includes(id)?undefined:id;
 });
 return ids.length<=3&&ids.every(Boolean)?ids:[];
}
const node=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;el.className=cls;return el};
const button=(label,click)=>{const el=node('button',label,'opBtn');el.type='button';el.onclick=click;return el};
const statusText={idle:'Connected. Choose a control or speak.',queued:'Waiting for your laptop…',working:'Running',verified:'Window detected on your laptop.',sent:'Request sent. Check the app on your laptop.',busy:'Laptop busy. Finish the current task first.',blocked:'Game protection is on. Try after playing.',failed:'Could not complete this task. Check Activity on the laptop.',expired:'Request expired. Check the laptop before trying again.',stopped:'Stopped. Actions already sent may finish.'};
let token='',last='';
if(typeof window!=='undefined')window.addEventListener('jarvis-lock',()=>{token=last=''});

export async function mount(root,env,signal,operator){
 const session=await env.api('session',{},signal);
 signal.throwIfAborted();
 if(session?.ok!==true)throw Error('Sign in as owner.');
 if(!document.getElementById('operatorSkin')){
  const link=node('link');link.id='operatorSkin';link.rel='stylesheet';link.href='./operator.css';document.head.append(link);
 }
 const head=node('div','','uHead'),label=node('div');
 label.append(node('strong','ULTRON'),node('small','OWNER ACCESS'));
 const web=button('Web',()=>choose(false)),laptop=button('Laptop',()=>choose(true));
 head.append(label,web,laptop);
 const local=node('div','','uWeb'),remote=node('div','','uRemote');
 const banner=node('p','','uStatus');banner.setAttribute('role','status');
 const setup=node('form','','uSetup'),code=node('input');
 code.type='text';code.inputMode='numeric';code.maxLength=8;code.autocomplete='off';code.placeholder='8-digit code';code.setAttribute('aria-label','Laptop pairing code');
 const pair=button('Pair laptop');pair.type='submit';
 setup.append(node('p','On Windows, open ULTRON → Phone → Link phone. Enter the code here within two minutes.'),code,pair);
 const tools=node('div','','uTools'),grid=node('div','','uGrid'),detail=node('p','Keep ULTRON running on your unlocked laptop. It can stay minimised. The link ends after 15 minutes without a command.','opHint');
 const speak=button('Speak a command',voice),stop=button('Stop',halt),disconnect=button('Disconnect',unlink);
 const guide=node('p','Try “Open Chrome and Roblox” or “Volume down”. Speak up to three controls. Groq transcribes each clip, then matching controls run immediately.','opHint');
 const heard=node('p','','uHeard');
 for(const [id,name] of Object.entries(names))grid.append(button(name,()=>send([id])));
 const bar=node('div','','uActions');bar.append(speak,stop,disconnect);
 tools.append(bar,guide,heard,grid,detail);
 remote.append(banner,setup,tools);
 root.replaceChildren(head,local,remote);
 let inLaptop,started=false,reading=false,pending=false,job='',mic,recording,timer,round=0;
 function choose(on){
  if(on===inLaptop)return;
  if(!on&&mic)cancelMic();
  clearTimeout(timer);inLaptop=on;local.hidden=on;remote.hidden=!on;
  web.setAttribute('aria-pressed',String(!on));laptop.setAttribute('aria-pressed',String(on));
  if(on){draw(token?'Checking link…':'Pair your laptop');if(token)void refresh()}
  else if(!started){started=true;operator(local,{...env,ultron:true,busy:on=>{laptop.disabled=on}},signal)}
 }
 function draw(message){
  if(signal.aborted)return;
  banner.textContent=message;setup.hidden=!!token;tools.hidden=!token;heard.textContent=last;heard.hidden=!last;
  const busy=!!(job||pending||mic);
  for(const b of grid.children)b.disabled=busy;
  pair.disabled=pending;speak.disabled=busy;speak.hidden=!!(job||mic);stop.hidden=!job&&!mic;stop.disabled=pending;disconnect.disabled=pending;
  // One active microphone and one task surface at a time.
  web.disabled=!!mic||pending;
 }
 function schedule(){
  clearTimeout(timer);
  if(!signal.aborted&&inLaptop&&token&&!document.hidden)timer=setTimeout(refresh,job?1200:15000);
 }
 function apply(r){
  job=['queued','working'].includes(r.state)?r.id:'';
  draw((statusText[r.state]||'Check connection')+(r.state==='working'&&r.step?' · '+r.step+' of '+r.total:''));
 }
 const call=(op,data={})=>env.api('ultron',{op,token,...data},AbortSignal.any([signal,AbortSignal.timeout(10000)]));
 function issue(e){
  if(e.status===410||e.status===401){token=job=last='';cancelMic()}
  draw(e.message||'Check your connection.');
 }
 async function refresh(){
  if(signal.aborted||!token||!inLaptop||document.hidden)return;
  if(reading||pending||mic){schedule();return}
  const n=round;reading=true;
  try{const r=await call('status');if(n===round&&!signal.aborted){if(job&&r.id!==job)last='';apply(r)}}
  catch(e){if(n===round)issue(e)}
  finally{reading=false;schedule()}
 }
 async function change(op,data={}){
  if(pending||signal.aborted)return;
  pending=true;round++;clearTimeout(timer);
  const t=op==='pair'?crypto.randomUUID():token;
  draw(op==='pair'?'Checking code…':'Contacting laptop…');
  try{
   const r=await call(op,{...data,token:t});signal.throwIfAborted();pending=false;
   if(op==='disconnect'){token=last=job='';draw('Disconnected.');return}
   token=t;code.value='';apply(r);
  }catch(e){pending=false;issue(e);if(op==='send'&&token&&!signal.aborted){job=data.id;draw('Delivery uncertain. Checking the laptop…');schedule()}}
  finally{if(op!=='send'||job)schedule()}
 }
 setup.onsubmit=e=>{
  e.preventDefault();
  if(!/^\d{8}$/.test(code.value))return draw('Enter the eight digits shown on your laptop.');
  void change('pair',{code:code.value});
 };
 function send(actions){
  if(!inLaptop||!token||job||pending||mic||document.hidden||signal.aborted)return;
  last=actions.map(a=>names[a]).join(' → ');
  root.parentElement.scrollTop=0;
  void change('send',{id:crypto.randomUUID(),actions});
 }
 function cancelMic(){
  if(!mic)return;
  mic.abort();mic=null;recording=null;env.release();draw('Microphone off.');schedule();
 }
 function halt(){
  if(mic)return cancelMic();
  if(job)void change('stop',{id:job});
 }
 function unlink(){cancelMic();void change('disconnect')}
 async function voice(){
  if(mic||pending||job||!token||document.hidden)return;
  const ac=mic=new AbortController();round++;last='';
  try{
   draw('Starting microphone…');
   recording=env.capture(ac.signal,()=>{},()=>{if(mic===ac)draw('Listening… Pause to send.')});
   const blob=await recording.result;ac.signal.throwIfAborted();env.release();recording=null;
   if(!blob)throw Error('No speech detected.');
   draw('Transcribing…');
   const {text}=await env.api('transcribe',blob,ac.signal);ac.signal.throwIfAborted();
   mic=null;
   const actions=controls(text);
   if(!actions.length){last='';draw('No action sent. Say a control shown below.');schedule();return}
   send(actions);
  }catch(e){if(mic===ac){cancelMic();issue(e)}}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);cancelMic()}else void refresh()},{signal});
 signal.addEventListener('abort',()=>{clearTimeout(timer);cancelMic();root.replaceChildren()},{once:true});
 choose(!!token);
}
