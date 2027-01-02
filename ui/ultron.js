import {fisch} from './fisch.js';
import {robloxTools as games} from './roblox.js';
const watchLabel={setup:'Set up Xternal in Fisch on your laptop.',ready:'Ready',starting:'Starting…',observing:'Waiting for progress',active:'Recent fishing activity',idle:'Waiting to start',uncertain:'Progress unconfirmed',recovering:'Restart pending',attention:'Stopped working.',offline:'Stopped working.',stopped:'Stopped',limit:'Session or retry limit reached',paused:'Stopped working.',failed:'Stopped working.'};
const actionLabel={'watch-overnight':'Start overnight','watch-recovery-off':'Pause recovery','watch-recovery-on':'Enable recovery','watch-start':'Start macro','watch-stop':'Stop macro','watch-status':'Macro status','watch-restart':'Restart macro','leave-roblox':'Close Roblox'};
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
const statusText={level:'Fisch level checked.',picture:'Private preview requested.',disabled:'Enable this feature on the laptop first.',noFrame:'Restore one Roblox window and retry.',unreadable:'Level unconfirmed. Check the selected area on the laptop.',idle:'Laptop connected',monitor:'Macro command received. Check status below.',needsSetup:'Set up Xternal on the laptop first.',localOnly:'Enable Close Roblox when linking your phone.',joinSent:'Join sent. Game entry unconfirmed.',playerSeen:'Roblox window detected. Game entry unconfirmed.',queued:'Waiting for your laptop…',working:'Running',verified:'Window detected on your laptop.',sent:'Request sent. Check the app on your laptop.',busy:'Laptop busy. Finish the current task first.',blocked:'Game protection is on. Try after playing.',failed:'Could not complete this task. Check Activity on the laptop.',expired:'Request expired. Check the laptop before trying again.',stopped:'Stopped. Actions already sent may finish.'};
let token='',last='',remembered=false,resumed=false;
if(typeof window!=='undefined')window.addEventListener('jarvis-lock',()=>{token=last='';remembered=resumed=false});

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
 setup.append(node('p','On Windows, open ULTRON → Phone. Select Remember this phone on your own device only. Choose Link phone and enter the code within two minutes. To replace a saved browser, choose Forget phone on the laptop first.'),code,pair);
 const saved=node('div','','uSaved');
 const reconnect=button('Reconnect',()=>change('reconnect'));
 const forget=button('Forget this browser',()=>{
  if(window.confirm('Remove this browser from ULTRON? You’ll need a new code from the laptop to link it again.'))void change('forget');
 });
 const buttons=node('div','','uActions');buttons.append(reconnect,forget);
 saved.append(node('p','Remembered on this browser · Owner only','opHint'),buttons);
 const tools=node('div','','uTools'),grid=node('div','','uGrid'),detail=node('p','Keep ULTRON running on your unlocked laptop. It can stay minimised. The phone link expires after 15 minutes without a command. The local macro can continue. Use Stop macro before disconnecting to stop it.','opHint');
 const speak=button('Speak a command',voice),stop=button('Stop',halt),disconnect=button('Disconnect',unlink);
 const guide=node('p','Type or speak a command. Groq transcribes voice clips. Roblox receives game name searches.','opHint');
 const heard=node('p','','uHeard');
 for(const [id,name] of Object.entries(names))grid.append(button(name,()=>send([id])));
 const bar=node('div','','uActions');bar.append(speak,stop,disconnect);
 const form=node('form','','uCommand'),input=node('textarea'),submit=button('Send');
 input.autocomplete='off';input.rows=1;input.wrap='soft';input.placeholder='Join Fisch or open Chrome';input.setAttribute('aria-label','Laptop command');
 submit.type='submit';form.append(input,submit);
 function fit(){
  input.style.height='auto';input.style.height=Math.min(input.scrollHeight+2,196)+'px';
 }
 window.addEventListener('resize',fit,{signal});
 input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!e.repeat)form.requestSubmit()}
 };
 form.onsubmit=e=>{
  e.preventDefault();const value=input.value.trim();if(!value||pending||job||mic)return;
  if(globalThis.jarvisCourse?.writing(value))return void dispatch(value);
  if(value.length>400||value.includes('\n')){
   const previous=local.querySelector('#operatorGoal');
   if(previous?.value.trim()||previous?.hidden)return draw('Open Web and finish or clear your previous plan first. Your draft is here.');
   choose(false);
   const field=local.querySelector('#operatorGoal');
   if(field){field.value=input.value;field.dispatchEvent(new Event('input'));field.focus();input.value='';fit()}
   else choose(true);
   return;
  }
  void dispatch(value);
 };
 const results=node('div','','uMatches'),extra=node('div','','uFisch'),health=node('div','','uHealth'),row=node('div','','uGrid');
 const join=button('Join Fisch',()=>dispatch('Join Fisch')),leave=button('Close Roblox',()=>dispatch('Close Roblox'));
 let mode='';
 for(const a of ['watch-start','watch-stop','watch-restart','watch-status'])row.append(button(actionLabel[a],()=>send([a])));
 const overnight=button('Start overnight',()=>send(['watch-overnight']));
 const recovery=button('Disable recovery',()=>send([afk?.smart?'watch-recovery-off':'watch-recovery-on']));
 row.append(overnight,recovery,join,leave);extra.append(health,row);health.setAttribute('role','status');
 const dash=node('div','','uDash'),recap=node('div','','uRecap'),photo=node('div','','uPicture');
 const archived=node('div','','uDash');
 const reportButton=button('Latest overnight report',async()=>{
  if(signal.aborted||pending||token)return;
  reportButton.disabled=true;
  try{
   const {afk}=await call('recap',{token:crypto.randomUUID()});
   if(signal.aborted||token)return;
   const valid=fisch.stats(afk);archived.replaceChildren();
   if(valid){
    renderStats(archived,valid,true);
    archived.append(button('Remove online report',async()=>{
     try{
      await call('clearAfk',{token:crypto.randomUUID()});
      archived.replaceChildren(node('p','Report removed. Turn off sharing on Windows to prevent future reports.'));
     }catch(e){issue(e)}
    }));
   }else archived.append(node('p','No recent report. On Windows, open Fisch → Level reader and enable sharing.'));
  }catch(e){issue(e)}
  finally{reportButton.disabled=false}
 });
 recap.append(reportButton,archived);
 const stamp=t=>new Date(t).toLocaleString([],{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
 const alarms={goal:'Level milestone reached',power:'Check laptop power',heat:'High ACPI reading',crash:'Recovery in progress',stalled:'Stopped working.',offline:'Roblox unavailable',limit:'Session limit',unreadable:'Level unclear',stopped:'Monitoring stopped'};
 let afk=null,digest='',keypair=null,photoTimer,previewing=false,showHistory=false;
 const checkLevel=button('Check level',()=>sendRead('level')),picture=button('Game preview',()=>sendRead('preview'));
 const sensorActions=node('div','','uGrid uReadActions');sensorActions.append(checkLevel,picture);
 function clearPicture(){
  clearTimeout(photoTimer);photo.replaceChildren();keypair=null;
 }
 function eraseStats(){
  clearPicture();digest='';afk=null;showHistory=false;dash.replaceChildren();archived.replaceChildren();
 }
 function renderStats(parent,a,saved=false){
  const m=fisch.metrics(a),sum=node('div','','uSummary');
  const line=node('div','','uLabel');
  line.append(node('span',saved?'SAVED REPORT':'FISCH'),node('span',a.manual?'MANUAL':a.read?'LAST READ':'NO READING'));
  const headline=node('div',a.level?String(a.level):'—','uLevel');headline.append(node('span',' / '+a.goal));
  const progress=node('progress');progress.max=a.goal;progress.value=Math.min(a.goal,a.level||0);progress.setAttribute('aria-label','Level goal');
  sum.append(line,headline,progress,node('div',a.level?(m.remaining?m.remaining+' levels to go':'Goal reached')+' · '+stamp(a.read):'No level confirmed. Enable the reader on Windows.'));
  if(a.miss)sum.append(node('div',a.level?'Last check unclear. Showing the previous reading.':'Last check unclear. Try a smaller area on Windows.','uWarning'));
  if(saved)sum.append(node('div','Snapshot from '+stamp(a.at)+' · '+watchLabel[a.mode],'uSnapshot'));
  if(a.managed){
   const stage=a.stage?['','F1 restart','F3 check','F4 reload'][a.stage]:'';
   const activity=a.activity?'Last activity '+stamp(a.activity):'No catch or loss recorded';
   sum.append(node('div',activity,'uSnapshot'));
   if(a.start)sum.append(node('div',stage||(a.cycleDue?'Next restart '+stamp(a.cycleDue):a.timed?'Timer waiting':'Timer off'),'uSnapshot'));
   if(a.allowed)sum.append(node('div','Smart recovery '+(a.smart?'on':'off'),'uSnapshot'));
  }
  if(alarms[a.alarm]&&a.alarmAt&&(!a.managed||['goal','heat','power','limit','unreadable'].includes(a.alarm))){
   const notice=node('div',alarms[a.alarm]+(a.alarm==='goal'?' · '+a.milestone:'')+' · '+stamp(a.alarmAt),'uNotice');
   notice.setAttribute('role','status');sum.append(notice);
  }
  const grid=node('div','','uValues');
  const last=a.history[0];
  const time=a.start?fisch.duration((saved?a.at:Date.now())-a.start):last?fisch.duration(last.end-last.start):null;
  for(const [k,v] of [[a.start?'Session':'Last session',time],['Levels gained',m.gain==null?null:'+'+m.gain],['Levels / hr',m.perHour?.toFixed(1)],['To goal',m.eta?fisch.duration(m.eta*3600000):m.remaining===0?'Reached':null],['Restarts',a.managed?a.cycles:a.retries+' / 2'],['XP / hr',a.rate?.toLocaleString()]]){
   const cell=node('div');cell.append(node('span',k),node('strong',String(v??'—')));grid.append(cell);
  }
  const history=node('details');history.open=showHistory;
  history.ontoggle=()=>{if(history.isConnected)showHistory=history.open};
  history.append(node('summary','Session history & details'));
  history.append(node('p','Caught '+(a.caught??'—')+' · Lost '+(a.lost??'—')+' · XP '+(a.xp??'—')));
  history.append(node('p','Battery '+(a.battery==null?'AC or unknown':a.battery+'%')+' · ACPI '+(a.zone?a.zone+' °C':'unavailable')));
  if(a.managed)history.append(node('p','Recovered '+a.recovered+' times · Crash retries '+a.retries+' / 2'));
  if(a.until)history.append(node('p','Session limit '+stamp(a.until)));
  for(const h of a.history){
   history.append(node('p',stamp(h.start)+' · '+fisch.duration(h.end-h.start)+' · '+(h.first&&h.last?h.first+' → '+h.last:'No level data')+' · '+h.cycles+' restarts · '+h.recovered+' recoveries · '+h.retries+' crash retries'));
  }
  if(!a.history.length)history.append(node('p','No completed sessions yet.'));
  history.append(node('small','Time to goal uses at least 15 minutes of measured level progress. XP rate needs two XP readings at the same level.'));
  parent.replaceChildren(sum,grid,history);
 }
 function updateStats(input){
  const next=fisch.stats(input);if(!next)return;
  const sig=JSON.stringify(next)+Math.floor(Date.now()/60000);
  if(sig!==digest){afk=next;digest=sig;renderStats(dash,afk)}
 }
 async function sendRead(kind){
  if(job||pending||!token||mic||document.hidden||signal.aborted||!inLaptop)return;
  if(!afk?.[kind==='level'?'reader':'preview']){
   const hint=afk?.level?'Last '+(afk.manual?'entry':'reading')+' · '+afk.level+' · '+stamp(afk.read)+'. Live reading is off.':'Open Fisch → Level reader on the laptop.';
   draw(kind==='preview'?'Enable game previews when linking the phone.':hint);schedule();return;
  }
  if(kind==='level')return send(['fisch-level'],'Check level');
  clearPicture();pending=true;round++;draw('Preparing a private preview…');
  try{
   const pair=await fisch.keys();pending=false;
   if(signal.aborted||!token||!inLaptop||document.hidden)return;
   keypair=pair;await send(['fisch-preview'],'Roblox preview',pair.pub);
  }catch{pending=false;draw('Secure preview unavailable in this browser.')}
  finally{if(!signal.aborted){pending=false;schedule()}}
 }
 async function receivePicture(id){
  if(!keypair||keypair.id!==id||previewing||document.hidden)return;
  const pair=keypair;previewing=true;
  try{
   const r=await call('picture',{id});
   const src=await fisch.open(r.picture,pair.secret,id);
   if(signal.aborted||keypair!==pair||!token||!inLaptop||document.hidden)return;
   const img=node('img');img.alt='One still from your Roblox Player window';img.src=src;
   photo.replaceChildren(img,button('Hide preview',clearPicture));
   photoTimer=setTimeout(clearPicture,30000);
  }catch{if(keypair===pair)draw('Preview expired. Request another picture.')}
  finally{if(keypair===pair)keypair=null;previewing=false}
 }

 const board=node('section','','uBoard'),boardHead=node('div','','uBoardHead');
 const tag=node('strong','Desktop activity'),sync=button('Refresh',()=>refresh());
 boardHead.append(tag,sync);
 const summaryText=node('p','','uSummary'),lastSeen=node('small','','uWhen');
 const stopRun=button('Stop routine',()=>{
  if(!runId||pending||job||mic)return;
  void change('send',{id:crypto.randomUUID(),actions:['routine-stop'],receiver:runId});
 });
 let runId='';
 summaryText.setAttribute('role','status');board.setAttribute('aria-label','Desktop activity');
 board.append(boardHead,summaryText,lastSeen,stopRun);
 function dashboard(value){
  runId=value?.run||'';stopRun.hidden=!runId;
  const step=value?.total?' · '+value.step+' of '+value.total:'';
  const state={idle:'Ready',running:'Running',done:'Completed',stopped:'Stopped',failed:'Stopped working.'};
  summaryText.textContent=value?(value.gaming?'Gaming':value.mode)+' · '+state[value.phase]+step:'Enable activity sharing in Desktop → Actions → Phone dashboard.';
  lastSeen.textContent=value?'Last checked '+new Date().toLocaleTimeString('en-GB'):'';
 }
 dashboard(null);
 tools.append(board,form,bar,heard,results,photo,dash,sensorActions,extra,guide,grid,detail);
 remote.append(banner,setup,recap,tools,saved);
 root.replaceChildren(head,local,remote);
 let inLaptop,started=false,reading=false,pending=false,job='',mic,recording,timer,round=0;
 function choose(on){
  if(on===inLaptop)return;
  if(!on){clearPicture();if(mic)cancelMic()}
  clearTimeout(timer);inLaptop=on;local.hidden=on;remote.hidden=!on;
  web.setAttribute('aria-pressed',String(!on));laptop.setAttribute('aria-pressed',String(on));
  if(on){if(token){draw('Checking link…');void refresh()}else void change('reconnect');fit()}
  else if(!started){started=true;operator(local,{...env,ultron:true,busy:on=>{laptop.disabled=on}},signal)}
  if(!on)local.querySelector('#operatorGoal')?.dispatchEvent(new Event('input'));
 }
 function draw(message){
  if(signal.aborted)return;
  recap.hidden=!!token;
  if(banner.textContent!==message)banner.textContent=message;
  saved.hidden=!remembered;reconnect.hidden=!!token;reconnect.disabled=pending;forget.disabled=!!mic||pending;
  setup.hidden=!!token||remembered||pending;tools.hidden=!token;heard.textContent=last;heard.hidden=!last;
  const busy=!!(job||pending||mic);
  stopRun.disabled=sync.disabled=busy;
  for(const b of [...grid.children,...row.children,...results.children,submit,input])if(b.disabled!==busy)b.disabled=busy;
  sensorActions.hidden=!afk;checkLevel.disabled=busy||!afk?.reader;picture.disabled=busy||!afk?.preview;
  const summary=message==='Stopped working.'?'See Fisch → Log in ULTRON Desktop for the reason.':mode?'Xternal · '+watchLabel[mode]:'Connect ULTRON Desktop to check Roblox and Xternal.';
  if(health.textContent!==summary)health.textContent=summary;
  row.hidden=!mode;leave.hidden=resumed;
  overnight.hidden=!afk?.autoStart;recovery.hidden=!afk?.allowed;
  overnight.disabled=busy||!!afk?.start;
  recovery.disabled=busy||!!afk?.stage;
  recovery.textContent=afk?.smart?'Disable recovery':'Enable recovery';
  if(afk?.stage)row.children[2].disabled=true;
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
  if(!r.id||r.overview||!['queued','working'].includes(r.state))dashboard(r.overview);
  updateStats(r.afk);
  if(r.state==='picture')void receivePicture(r.id);
  if(r.state==='level'&&r.afk?.level)last='Level '+r.afk.level+' · '+stamp(r.afk.read);
  if(Object.hasOwn(watchLabel,r.watch))mode=r.watch;
  job=['queued','working'].includes(r.state)?r.id:'';
  if(!job&&watchLabel[mode]==='Stopped working.'){
   draw('Stopped working.');return;
  }
  draw((statusText[r.state]||'Check connection')+(r.state==='working'&&r.step?' · '+r.step+' of '+r.total:''));
 }
 const call=(op,data={})=>env.api('ultron',{op,token,...data},AbortSignal.any([signal,AbortSignal.timeout(10000)]));
 function issue(e){
  runId='';stopRun.hidden=true;lastSeen.textContent='Connection interrupted · refresh to check';
  if(e.status===410||e.status===401){dashboard(null);eraseStats();token=job=last=mode=input.value='';results.replaceChildren();cancelMic()}
  draw(e.status===410&&remembered?'Link ended. Tap Reconnect to continue.':e.message||'Check your connection.');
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
  const t=['pair','reconnect','forget'].includes(op)?crypto.randomUUID():token;
  draw(op==='pair'?'Checking code…':'Contacting laptop…');
  try{
   const r=await call(op,{...data,token:t});signal.throwIfAborted();pending=false;
   if(op==='disconnect'||op==='forget'){
    if(op==='forget')remembered=false;
    dashboard(null);eraseStats();token=last=job=mode=input.value=code.value='';results.replaceChildren();
    draw(op==='forget'?'Browser forgotten.':'Disconnected.');return;
   }
   if(op==='pair'||op==='reconnect'){
    eraseStats();remembered=r.remembered===true;resumed=op==='reconnect'&&!!r.linked;
    if(!r.linked){
     token=last=job=mode='';
     draw(remembered?'Laptop unavailable. Keep ULTRON open and unlocked, then tap Reconnect.':'Pair your laptop');return;
    }
   }
   token=t;code.value='';apply(r);
  }catch(e){pending=false;issue(e);if(op==='send'&&token&&!signal.aborted){job=data.id;draw('Delivery uncertain. Checking the laptop…');schedule()}}
  finally{if(op!=='send'||job)schedule()}
 }
 setup.onsubmit=e=>{
  e.preventDefault();
  if(!/^\d{8}$/.test(code.value))return draw('Enter the eight digits shown on your laptop.');
  void change('pair',{code:code.value,canRemember:true});
 };
 async function dispatch(text){
  if(!inLaptop||!token||mic||pending||job||signal.aborted||document.hidden)return;
  results.replaceChildren();
  if(globalThis.jarvisCourse?.writing(text)){
   const previous=local.querySelector('#operatorGoal');
   if(previous&&(previous.value.trim()||previous.hidden||previous.disabled||local.querySelector('.opList:not([hidden])'))){
    input.value=text;fit();return draw('Finish your previous Web task first. Your request is still here.');
   }
   choose(false);
   const field=local.querySelector('#operatorGoal');
   if(field){
    field.value=text;field.dispatchEvent(new Event('input'));input.value='';fit();
    local.querySelector('[data-submit-goal]')?.click();
   }
   return;
  }
  const reading=fisch.intent(text);
  if(reading==='report'){
   input.value='';fit();last='Fisch session report';
   if(!afk){draw('Open Fisch → Level reader on the laptop.');schedule();return}
   showHistory=true;digest='';return refresh();
  }
  if(reading)return sendRead(reading);
  const fixed=controls(text);if(fixed.length)return send(fixed);
  const req=games.intent(text);
  if(!req||req.kind==='invalid'){draw('Try “Open Chrome”, “Join Fisch”, a public Roblox link or a place ID.');schedule();return}
  if(!mode){draw('Update your laptop and link it again.');schedule();return}
  if(req.kind==='watch'){
   if(req.value==='overnight'&&!afk?.autoStart||req.value.startsWith('recovery-')&&!afk?.allowed){
    draw('This control needs approval in Fisch on Windows 1.18.0.');schedule();return;
   }
   return send(['watch-'+req.value]);
  }
  if(req.kind==='leave'){
   if(resumed)return draw('Close Roblox needs a new code and laptop approval.');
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
 window.addEventListener('jarvis-lock',eraseStats,{signal});
 input.oninput=()=>{results.replaceChildren();fit()};
 function send(actions,title,receiver){
  if(!inLaptop||!token||job||pending||mic||document.hidden||signal.aborted)return;
  last=title||actions.map(a=>names[a]||actionLabel[a]).join(' → ');input.value='';fit();results.replaceChildren();
  root.parentElement.scrollTop=0;
  const id=crypto.randomUUID();if(receiver&&keypair)keypair.id=id;
  return change('send',{id,actions,...(receiver?{receiver}:{})});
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
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);clearPicture();cancelMic()}else void refresh()},{signal});
 signal.addEventListener('abort',()=>{clearTimeout(timer);clearPicture();cancelMic();root.replaceChildren()},{once:true});
 choose(!!token);
}
