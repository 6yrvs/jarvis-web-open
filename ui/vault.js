import {guestSession} from './guest.js';
const $=id=>document.getElementById(id);
let opened=false,busy=false,view='home',returnTo;
const trouble=s=>$('problem').textContent=s;
async function auth(path,body={},memberId=''){
 const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(memberId?{'X-Jarvis-Member':memberId}:{})},cache:'no-store',signal:AbortSignal.timeout(path==='member/logout'||path==='lock'?4000:20000),credentials:path==='guest'?'omit':'same-origin',redirect:'error',body:JSON.stringify(body)});
 if(!r.headers.get('Content-Type')?.includes('application/json'))throw Error('The J.A.R.V.I.S. service is unavailable. Reload and try again.');
 const result=await r.json();
 if(!r.ok)throw Error(result.error||'Unable to sign in.');
 return result;
}
function clearSecrets(){
 for(const id of ['pass','memberPass','repeatPass'])$(id).value='';
}
const directUltron=document.documentElement?.dataset?.ultronEntry==='yes';
function navigate(next){
 if(directUltron&&next!=='owner'){if(!busy&&!opened)location.assign('/');return}
 if(busy||opened)return;
 if(view==='home')returnTo=document.activeElement;
 clearSecrets();trouble('');view=next;
 const home=next==='home',signup=next==='register',owner=next==='owner';
 $('welcomeGate').hidden=!home;
 $('gateNav').hidden=home;
 $('ownerFields').hidden=!owner;
 $('memberFields').hidden=home||owner;
 $('repeatField').hidden=$('repeatPass').disabled=!signup;
 $('memberPass').autocomplete=signup?'new-password':'current-password';
 $('memberPass').placeholder=signup?'At least 12 characters':'Your password';
 $('memberPass').minLength=signup?12:1;
 $('memberName').placeholder=signup?'3–24 letters, numbers or _':'Your username';
 $('memberSubmit').textContent=signup?'Create account':'Sign in';
 $('gateTitle').textContent=owner?'Owner sign-in':$('memberSubmit').textContent;
 $('switchNote').textContent=signup?'Already have an account?':'New to J.A.R.V.I.S.?';
 $('switchMode').textContent=signup?'Sign in':'Create account';
 $('accountHint').textContent=signup?'Use a unique password and keep it safe. There’s no email reset. Your chats, tasks and keys stay in this browser.':'Sign in on any device. Saved chats, tasks and keys stay in the browser where you saved them.';
 if(home){
   delete $('unlock').dataset.view;
   $('memberName').value='';
   returnTo?.focus();
 }else{
   $('unlock').dataset.view=next;
   $(owner?'pass':$('memberName').value?'memberPass':'memberName').focus();
 }
}
$('chooseOwner').onclick=()=>navigate('owner');
$('chooseMember').onclick=()=>navigate('login');
$('createAccount').onclick=()=>navigate('register');
$('switchMode').onclick=()=>navigate(view==='login'?'register':'login');
$('gateBack').onclick=()=>navigate('home');
$('asGuest').onclick=()=>start('guest');
$('memberFields').onsubmit=e=>{e.preventDefault();if(view==='register'||view==='login')return start(view)};
$('ownerFields').onsubmit=e=>{e.preventDefault();if(view==='owner')return start('owner')};
const onEscape=e=>{if(e.key==='Escape'&&view!=='home')navigate('home')};
document.addEventListener('keydown',onEscape);
async function start(mode){
 if(directUltron&&mode!=='owner')return;
 if(busy||opened)return;
 const guest=mode==='guest',member=mode==='login'||mode==='register',signup=mode==='register';
 const username=member?$('memberName').value.trim():'';
 const password=guest?'':$(member?'memberPass':'pass').value;
 if(signup){
   if(password.trim().length<12){trouble('Use a password with at least 12 characters.');$('memberPass').focus();return}
   if(password!==$('repeatPass').value){trouble('Passwords don’t match. Enter the same password twice.');$('repeatPass').select();return}
   if(password.toLowerCase()===username.toLowerCase()){trouble('Choose a password different from your username.');return}
 }
 trouble('');busy=true;
 const chosen=$(guest?'asGuest':member?'memberSubmit':'enter');
 const label=Array.from(chosen.childNodes);
 chosen.textContent=guest?'Starting guest session…':member?(signup?'Creating account…':'Signing in…'):'Unlocking…';
 const enabled=[...$('entry').querySelectorAll('button:enabled,input:enabled')];
 for(const el of enabled)el.disabled=true;
 $('entry').setAttribute('aria-busy','true');
 let v,markup,maxAge,shared,authorised=false,memberId='',accountName='',registered=false;
 const revoke=()=>auth(member?'member/logout':'lock',{},memberId).catch(()=>{});
 try{
   if(guest){
     const result=await auth('guest');
     if(result.mode!=='guest'||!result.html)throw Error('Guest access is unavailable.');
     markup=result.html;shared=result.shared||{};
     v=guestSession();
   }else{
     if(!crypto.subtle)throw Error('Open J.A.R.V.I.S. over HTTPS to sign in.');
     const {exists,unlock}=await import('./store.js');
     let result,storageID;
     if(member){
       const {newSalt,memberCredential,memberProfile}=await import('./member.js');
       const salt=signup?newSalt():(await auth('member/salt',{username})).salt;
       const credential=await memberCredential(username,password,salt);
       result=await auth('member/'+mode,{username,credential,...(signup?{salt}:{})});
       if(result.mode!=='member'||!result.html||!result.username)throw Error('Account sign-in unavailable.');
       storageID=memberProfile(result.id);
       memberId=result.id;accountName=result.username;registered=signup;
     }else{
       result=await auth('unlock',{password});
       if(result.mode!=='owner'||!result.html)throw Error('Owner sign-in unavailable.');
     }
     authorised=true;
     await auth(member?'member/session':'session',{},memberId);
     markup=result.html;shared=result.shared||{};maxAge=result.maxAge;
     v=await unlock(password,exists(storageID)?null:{name:''},storageID);
     if(!member){
       v.defaultVoice=result.voice;
       const {ownerClient}=await import('./owner-sync.js');
       v.ownerSync=await ownerClient(password,body=>auth('owner-sync',body));
     }
   }
 }catch(err){
   if(authorised)await revoke();
   for(const el of enabled)el.disabled=false;
   $('entry').removeAttribute('aria-busy');
   chosen.replaceChildren(...label);busy=false;
   if(registered)navigate('login');
   const message=err.name==='OperationError'?'Your saved profile uses a different password. Use a fresh browser profile to start separately.':err.name==='TypeError'?'Couldn’t reach J.A.R.V.I.S. Check your connection and try again.':err.message||'Couldn’t sign in.';
   trouble(registered?'Account created. Allow cookies and browser storage, then sign in.':message);
   if(!guest)$(member?'memberPass':'pass').focus();
   return
 }finally{clearSecrets()}
 try{
   const channel=!guest&&'BroadcastChannel' in window?new BroadcastChannel(member?'jarvis-members-v1':'jarvis-lock-v1'):null;
   async function lock(send=true){
     if(!opened)return;
     opened=false;document.body.classList.add('locked');
     document.querySelector('dialog[open]')?.close();
     // Hide private content immediately. Give queued edits a short chance
     // to finish before clearing the key and revoking this owner session.
     if(send&&window.jarvisVault.flushOwner){
       let timer;
       try{await Promise.race([window.jarvisVault.flushOwner(),new Promise(resolve=>{timer=setTimeout(resolve,1800)})])}
       catch{}finally{clearTimeout(timer)}
     }
     dispatchEvent(new Event('jarvis-lock'));
     if(send)channel?.postMessage('lock');
     channel?.close();
     await Promise.all([v.close(),!guest&&send?revoke():null]);
     location.reload();
   }
   if(channel)channel.onmessage=e=>{if(e.data==='lock')lock(false)};
   if(member)channel?.postMessage('lock');
   window.jarvisVault={...v,guest,memberId,accountName,lock,shared:{groq:shared.groq===true,fish:shared.fish===true}};
   // Only the Worker provides this build-time template. No user input goes into it.
   $('unlock').insertAdjacentHTML('afterend',markup);
   document.removeEventListener('keydown',onEscape);
   returnTo=null;$('unlock').remove();
   document.body.classList.toggle('guest',guest);
   document.body.classList.remove('locked');
   await Promise.all([import('./coursework.js'),import('./engine.js'),import('./format.js'),import('./orbit.js'),import('./day.js')]);
   await import('./console.js');
   opened=true;
   addEventListener('pageshow',e=>{if(e.persisted)lock(false)});
   if(guest){
     addEventListener('pagehide',()=>{v.close();document.body.classList.add('locked')},{once:true});
   }else{
     const until=Date.now()+maxAge*1000;
     setTimeout(()=>lock(false),maxAge*1000);
     let hidden=0;
     document.addEventListener('visibilitychange',()=>{
       if(document.hidden)hidden=Date.now();
       else if(Date.now()>until||hidden&&Date.now()-hidden>=15*60000)lock();
     });
     addEventListener('storage',ev=>{if((!ev.key||ev.key===v.storageID)&&!ev.newValue)lock(false)});
   }
 }catch{
   await v.close();
   if(!guest)await revoke();
   document.body.classList.add('locked');
   const retry=document.createElement('button');
   retry.className='primary';retry.textContent='Couldn’t open J.A.R.V.I.S. Reload';retry.onclick=()=>location.reload();
   document.body.replaceChildren(retry);
 }
}

if(directUltron){
 $('gateBack').setAttribute('aria-label','Back to J.A.R.V.I.S.');
 navigate('owner');
}
