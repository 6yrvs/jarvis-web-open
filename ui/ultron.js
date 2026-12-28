import {robloxTools as games} from './roblox.js';
const watchLabel={setup:'Set up Xternal in Fisch on your laptop.',ready:'Ready',starting:'Starting…',observing:'Waiting for progress',active:'Recent fishing activity',idle:'Waiting to start',uncertain:'Progress unconfirmed',recovering:'Restart pending',attention:'Check the laptop',offline:'Check Roblox on the laptop',stopped:'Stopped',limit:'Session or retry limit reached',paused:'Check laptop power',failed:'Check the laptop'};
const actionLabel={'watch-start':'Start macro','watch-stop':'Stop macro','watch-status':'Macro status','watch-restart':'Restart macro','leave-roblox':'Close Roblox'};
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
const statusText={idle:'Laptop connected',monitor:'Macro command received. Check status below.',needsSetup:'Set up Xternal on the laptop first.',localOnly:'Enable Close Roblox when linking your phone.',joinSent:'Join sent. Game entry unconfirmed.',playerSeen:'Roblox window detected. Game entry unconfirmed.',queued:'Waiting for your laptop…',working:'Running',verified:'Window detected on your laptop.',sent:'Request sent. Check the app on your laptop.',busy:'Laptop busy. Finish the current task first.',blocked:'Game protection is on. Try after playing.',failed:'Could not complete this task. Check Activity on the laptop.',expired:'Request expired. Check the laptop before trying again.',stopped:'Stopped. Actions already sent may finish.'};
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
 const tools=node('div','','uTools'),grid=node('div','','uGrid'),detail=node('p','Keep ULTRON running on your unlocked laptop. It can stay minimised. The phone link expires after 15 minutes without a command. The local macro can continue. Use Stop macro before disconnecting to stop it.','opHint');
 const speak=button('Speak a command',voice),stop=button('Stop',halt),disconnect=button('Disconnect',unlink);
 const guide=node('p','Type or speak a command. Groq transcribes voice clips. Roblox receives game name searches.','opHint');
 const heard=node('p','','uHeard');
 for(const [id,name] of Object.entries(names))grid.append(button(name,()=>send([id])));
 const bar=node('div','','uActions');bar.append(speak,stop,disconnect);
 const form=node('form','','uCommand'),input=node('input'),submit=button('Send');
 input.autocomplete='off';input.maxLength=400;input.placeholder='Join Fisch or open Chrome';input.setAttribute('aria-label','Laptop command');
 submit.type='submit';form.append(input,submit);
 form.onsubmit=e=>{e.preventDefault();if(input.value.trim())void dispatch(input.value.trim())};
 const results=node('div','','uMatches'),extra=node('div','','uFisch'),health=node('div','','uHealth'),row=node('div','','uGrid');
 const join=button('Join Fisch',()=>dispatch('Join Fisch')),leave=button('Close Roblox',()=>dispatch('Close Roblox'));
 let mode='';
 for(const a of ['watch-start','watch-stop','watch-restart','watch-status'])row.append(button(actionLabel[a],()=>send([a])));
 row.append(join,leave);extra.append(health,row);health.setAttribute('role','status');
 tools.append(form,bar,heard,results,extra,guide,grid,detail);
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
  for(const b of [...grid.children,...row.children,...results.children,submit,input])if(b.disabled!==busy)b.disabled=busy;
  health.textContent=mode?'Xternal · '+watchLabel[mode]:'Update Windows to v1.17.1 for Roblox and Xternal controls.';
  row.hidden=!mode;
  if(mode==='setup')for(const b of [...row.children].slice(0,3))b.disabled=true;
  pair.disabled=pending;speak.disabled=busy;speak.hidden=!!(job||mic);stop.hidden=!job&&!mic;stop.disabled=pending;disconnect.disabled=pending;
  // One active microphone and one task surface at a time.
  web.disabled=!!mic||pending;
 }
 function schedule(){
  clearTimeout(timer);
  if(!signal.aborted&&inLaptop&&token&&!document.hidden)timer=setTimeout(refresh,job?1200:15000);
 }
 function apply(r){
  if(Object.hasOwn(watchLabel,r.watch))mode=r.watch;
  job=['queued','working'].includes(r.state)?r.id:'';
  draw((statusText[r.state]||'Check connection')+(r.state==='working'&&r.step?' · '+r.step+' of '+r.total:''));
 }
 const call=(op,data={})=>env.api('ultron',{op,token,...data},AbortSignal.any([signal,AbortSignal.timeout(10000)]));
 function issue(e){
  if(e.status===410||e.status===401){token=job=last=mode=input.value='';results.replaceChildren();cancelMic()}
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
   if(op==='disconnect'){token=last=job=mode=input.value='';results.replaceChildren();draw('Disconnected.');return}
   token=t;code.value='';apply(r);
  }catch(e){pending=false;issue(e);if(op==='send'&&token&&!signal.aborted){job=data.id;draw('Delivery uncertain. Checking the laptop…');schedule()}}
  finally{if(op!=='send'||job)schedule()}
 }
 setup.onsubmit=e=>{
  e.preventDefault();
  if(!/^\d{8}$/.test(code.value))return draw('Enter the eight digits shown on your laptop.');
  void change('pair',{code:code.value});
 };
 async function dispatch(text){
  if(!inLaptop||!token||mic||pending||job||signal.aborted||document.hidden)return;
  results.replaceChildren();
  const fixed=controls(text);if(fixed.length)return send(fixed);
  const req=games.intent(text);
  if(!req||req.kind==='invalid'){draw('Try “Open Chrome”, “Join Fisch”, a public Roblox link or a place ID.');schedule();return}
  if(!mode){draw('Update your laptop and link it again.');schedule();return}
  if(req.kind==='watch')return send(['watch-'+req.value]);
  if(req.kind==='leave'){
   if(window.confirm('Close Roblox and stop the managed macro on your laptop?'))return send(['leave-roblox']);
   draw('Close cancelled.');schedule();return;
  }
  if(req.id)return send(['join-'+req.id],req.id==='16732694052'?'Join Fisch':'Join place '+req.id);
  pending=true;round++;clearTimeout(timer);last='';draw('Searching Roblox…');
  try{
   const r=await call('search',{query:req.query});signal.throwIfAborted();if(!token||!inLaptop)return;
   const rows=(r.games||[]).filter(g=>games.place(g.id));
   for(const g of rows){
    const pick=button(g.name,()=>send(['join-'+g.id],'Join '+g.name));
    pick.append(node('small',(g.creator?g.creator+' · ':'')+g.id));results.append(pick);
   }
   pending=false;draw(rows.length?'Choose a game to join.':'No matches. Try a public link or place ID.');
  }catch(e){pending=false;issue(e)}
  finally{pending=false;schedule()}
 }
 input.oninput=()=>results.replaceChildren();
 function send(actions,title){
  if(!inLaptop||!token||job||pending||mic||document.hidden||signal.aborted)return;
  last=title||actions.map(a=>names[a]||actionLabel[a]).join(' → ');input.value='';results.replaceChildren();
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
   await dispatch(text);
  }catch(e){if(mic===ac){cancelMic();issue(e)}}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);cancelMic()}else void refresh()},{signal});
 signal.addEventListener('abort',()=>{clearTimeout(timer);cancelMic();root.replaceChildren()},{once:true});
 choose(!!token);
}
