// On-demand web Operator. A plan is validated in full before any step becomes runnable.
const labels={task:'Add task',timer:'Start focus timer',search:'Search the web',calculate:'Calculate',note:'Draft a note',docx:'Make a Word document',pptx:'Make a PowerPoint',xlsx:'Make a spreadsheet'};
const privateText=/\b(?:gsk_|sk[-_]|tvly-|ek-fish-|ghp_|github_pat_|pk_)[\w.~+-]{6,}|\b(?:password|passcode|api key|security code|secret|pin code|bearer|recovery phrase|access token)\b|[\w.+-]{1,128}@[\w.-]+\.|[\x00-\x08\x0b-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/i;
const check=(ok,note='I couldn’t make a supported plan. Try a smaller goal.')=>{if(!ok)throw Error(note)};
const safe=(s,len=Infinity)=>typeof s==='string'&&s.trim()&&s.length<=len&&!privateText.test(s);
const file=s=>['docx','xlsx','pptx'].includes(s.action);
function shape({action,title,text}){
 const lines=text.split('\n').map(s=>s.trim()).filter(Boolean);
 if(action==='docx')return {title,subtitle:'',sections:[{heading:'',paragraphs:lines,bullets:[]}]};
 const rows=lines.map(l=>l.split('|').map(s=>s.trim()));
 check(rows.every(row=>row.every(Boolean)),'Empty table cells or slide points. Ask for a simpler draft.');
 if(action==='pptx')return {title,subtitle:'',slides:rows.map(([title,...points])=>({title,points,notes:''}))};
 const [headers,...body]=rows;
 check(body.length&&body.every(r=>r.length===headers.length));
 const formats=headers.map((_,i)=>body.every(r=>/^-?\d+(\.\d+)?$/.test(r[i]))?'number':'text');
 return {title,headers,formats,rows:body.map(cells=>({cells}))};
}
// Only the local calculator evaluates an expression. Never use a model's answer as the result.
function expression(value,calc){
 const s=value.trim().replace(/^(?:please\s+)?(?:what is|what's|calculate|compute|evaluate|calc)\b[:\s]*/i,'')
   .replace(/[?.]$/,'').replace(/(\d|\))\s*[xX×]\s*(?=\d|\()/g,'$1*')
   .replace(/\b(?:times|multiplied by)\b/gi,'*').replace(/\bdivided by\b/gi,'/')
   .replace(/\bplus\b/gi,'+').replace(/\bminus\b/gi,'-').replace(/÷/g,'/').replace(/−/g,'-').trim();
 if(!s||s.length>200||/\d\s+\d/.test(s)||!/^[\d.()+*/%\s-]+$/.test(s))return '';
 return /^= /.test(calc(s)||'')?s:'';
}
// Explicit arithmetic and literal notes can be reviewed even with no shared AI units left.
export function localSteps(goal,calc){
 const lines=goal.trim().split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 if(!lines.length||lines.length>8)return null;
 const steps=[];
 for(const line of lines){
   const note=/^note:\s*(.+)$/i.exec(line);
   if(note){steps.push({action:'note',title:'Note',text:note[1]});continue}
   const text=expression(line,calc);
   if(!text)return null;
   steps.push({action:'calculate',title:'Calculation',text});
 }
 return steps;
}
function requestedMath(goal,calc){
 // Use only bounded arithmetic written in the instruction, never arbitrary numbers from a draft.
 const clauses=goal.split(/[,;\n]|\.\s+|\b(?:then|finally|and)\b/i);
 return clauses.map(c=>{
   const math=/\b(?:calculate|compute|evaluate|calc|what is)\s+(.+?)\s*(?:using (?:the )?calculator)?[.?]?$/i.exec(c.trim());
   return math?expression(math[1],calc):'';
 }).filter(Boolean);
}
export async function validate(data,calc,goal=''){
 check(Array.isArray(data)&&data.length&&data.length<=8);
 let total=0,timers=0,searches=0,files=0,mathIndex=0;
 const count=data.filter(step=>step?.action==='calculate').length;
 const requested=count?requestedMath(goal,calc):[];
 const rows=[];
 for(const item of data){
   check(item&&Object.keys(item).length===3&&typeof item.action==='string'&&Object.hasOwn(labels,item.action));
   const {action,title,text}=item;
   check(safe(title,88)&&safe(text,3200)&&(total+=text.length)<=4200);
   const s={action,title:title.trim(),text:text.trim()};
   if(action==='task')check(s.text.length<=180&&!/\n/.test(s.text));
   if(action==='timer')check(++timers===1&&/^[1-9]\d{0,2}$/.test(s.text)&&+s.text<=180);
   if(action==='search')check(++searches<=2&&s.text.length<=220&&!/\n|@|:\/\/|\d{9}/.test(s.text));
   if(action==='calculate'){
     const raw=s.text.replace(/\s*=\s*(?:[+\-−]?\d+(?:\.\d+)?|\?)?$/,'');
     const direct=expression(raw,calc);
     const supplied=requested.length===count?requested[mathIndex]:'';
     const resultOnly=/^(?:(?:result|answer)\s*[:=]?\s*)?[+\-−]?\d+(?:\.\d+)?[.]?$/i.test(s.text);
     // Prefer operations stated in order in the request. A bare answer is never an expression.
     const source=supplied||(!resultOnly?direct:expression(s.title,calc));
     check(source,'I need a calculation like 18 * 7. Enter it on a separate line to calculate locally.');
     s.text=source;mathIndex++;
   }
   if(file(s)){
     check(++files<=3);
     const office=await import('./office.js');
     office.clean(s.action,shape(s));
   }
   rows.push(Object.freeze(s));
 }
 return Object.freeze(rows);
}
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el};
function button(text,click,cls='opBtn'){
 const el=make('button',text,cls);el.type='button';el.onclick=click;return el;
}
export function mount(root,env,outer,initial='',quickVoice=false){
 if(!document.getElementById('operatorSkin')){
   const link=make('link');link.id='operatorSkin';link.rel='stylesheet';link.href='./operator.css';document.head.append(link);
 }
 let plan=[],finished=[],state='idle',job,recording,busy=false,hold=false;
 const urls=[];
 const band=make('div','','opBand'),tag=make('span','GROQ','opModel'),status=make('span','Ready','opStatus');
 status.setAttribute('role','status');band.append(tag,status);
 const intro=make('p','Ask for a Word draft or describe a task. Review planned actions before they run. Shift + Enter adds a line.','opIntro');
 const field=make('textarea');field.value=initial;field.rows=3;field.wrap='soft';field.setAttribute('aria-keyshortcuts','Shift+Enter');
 const fit=()=>{field.style.height='auto';field.style.height=Math.min(field.scrollHeight+2,220)+'px'};
 function caption(){
   if(!busy&&!plan.length)submit.textContent=globalThis.jarvisCourse?.writing(field.value)?'Draft coursework':'Plan steps';
 }
 field.oninput=()=>{fit();caption()};
 window.addEventListener('resize',fit,{signal:outer});
 field.id='operatorGoal';
 field.setAttribute('aria-label','Operator instructions');
 const samples=make('div','','opSamples');
 for(const [title,goal] of [
  ['Coursework','Write a detailed Business assignment on how a bakery can improve its cash flow.'],
  ['Revision session','Add two tasks to revise cash flow, make a short revision guide in Word and start a 25-minute timer.'],
  ['Prepare a pitch','Draft a four-slide PowerPoint pitch for a local gaming café and add a task to practise presenting it.'],
  ['Build a budget','Create a sample three-month budget spreadsheet in pounds and add a task to check the costs.']
 ])samples.append(button(title,()=>{field.value=goal;fit();caption();field.focus()}));
 const list=make('ol','','opList'),actions=make('div','','opBar'),report=make('div','','opReport');
 const mic=button('Speak',()=>voice(!!env.ultron)),submit=button('Plan steps',prepare,'opBtn opMain'),run=button('Run steps',start,'opBtn opMain');
 const pause=button('Pause',()=>{hold=true;state='pausing';draw('Pausing after this step…')});
 const stop=button('Stop',halt,'opBtn opStop'),reset=button('New goal',clear);
 const controls=make('div','','opBar');controls.append(mic,submit);submit.dataset.submitGoal='yes';
 const privacy=make('p','For local steps, enter a calculation like 18 * 7 or “Note: Review cash flow” on each line. Other goals, revisions and submitted voice clips go to Groq. Owner plans have no J.A.R.V.I.S. quota. Groq limits and charges still apply. Searches use Wikipedia and Bing News. Save downloads before closing.','opHint');
 const scope=make('p',env.ultron?'Web tasks run here. Choose Laptop to control your linked computer.':'Web Operator works inside J.A.R.V.I.S. For PC apps and window controls, use Operator in Windows.','opHint');
 // Keep New goal away from Pause so a late click cannot discard a just-completed run.
 band.append(reset);actions.append(run,pause,stop);
 root.replaceChildren(band,intro,samples,list,report,actions,field,controls,privacy,scope);
 function revoke(){for(const url of urls.splice(0))URL.revokeObjectURL(url)}
 function clear(){
   if(busy)return;
   revoke();tag.textContent='GROQ';plan=[];finished=[];state='idle';field.value='';draw('Ready');field.focus();
 }
 function release(){if(recording||quickVoice)env.release();recording=null}
 function halt(){
   const hadWork=finished.length>0;
   job?.abort();job=null;release();busy=false;hold=false;
   plan=[];state='stopped';
   draw(hadWork?'Stopped. Completed actions remain in place.':'Stopped. No more actions will run.');
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&busy)halt()},{signal:outer});
 outer.addEventListener('abort',()=>{job?.abort();release();revoke();root.replaceChildren()},{once:true});
 function label(s){return labels[s.action]+(s.action==='timer'?' · '+s.text+' min':file(s)?' · '+s.title:'')}
 function draw(message,problem=false){
   if(outer.aborted)return;
   env.busy?.(busy);
   const running=state==='running'||state==='pausing';
   const hasPlan=plan.length>0;
   band.classList.toggle('listening',!!recording);
   tag.textContent=recording?'MIC ON':tag.textContent==='MIC ON'?'GROQ':tag.textContent;
   status.textContent=message;status.classList.toggle('warn',problem);
   intro.hidden=samples.hidden=!!finished.length||hasPlan||busy;
   field.hidden=controls.hidden=running||state==='done';if(!field.hidden&&field.value!==field.lastSized){fit();field.lastSized=field.value}
   field.disabled=busy;field.placeholder=hasPlan?'Change the remaining steps…':'What would you like me to do?';
   mic.disabled=busy&&!recording;mic.textContent=recording?'Finish speaking':'Speak';
   submit.disabled=busy;submit.textContent=state==='planning'?'Planning…':hasPlan?'Revise plan':'Plan steps';caption();
   list.replaceChildren();list.hidden=!finished.length&&!hasPlan;
   const row=(s,i,done)=>{
     const li=make('li','',done?'complete':running&&i===0?'current':'');
     const num=make('span',done?'✓':String(finished.length+i+1).padStart(2,'0'),'opNum');
     const detail=make('div','','opDetail');detail.append(make('strong',label(s)));
     if(s.action!=='timer'&&(!done||s.action==='note'||!file(s)))detail.append(make('p',s.text));
     li.append(num,detail);list.append(li);
     if(!done&&!busy){
       const skip=button('Skip',()=>{plan=plan.filter((_,n)=>n!==i);state=plan.length?'review':finished.length?'done':'idle';draw(plan.length?'Review remaining steps':'No steps left')},'opSkip');
       skip.setAttribute('aria-label','Skip '+label(s));li.append(skip);
     }
     return detail;
   };
   finished.forEach(({step,result},i)=>row(step,i,true).append(result));
   plan.forEach((s,i)=>row(s,i,false));
   if(running)list.querySelector('.current')?.scrollIntoView({block:'nearest'});
   run.hidden=!hasPlan||busy;run.textContent=state==='paused'?'Resume':state==='failed'?'Retry remaining':'Run steps';
   pause.hidden=!running;pause.disabled=hold;stop.hidden=!busy&&!hasPlan;
   reset.hidden=busy||(!hasPlan&&!finished.length);
   actions.hidden=[run,pause,stop].every(b=>b.hidden);
   report.textContent=running?'Running step '+(finished.length+1)+' of '+(finished.length+plan.length):hasPlan?'Review all text and actions before running.':'';
   report.hidden=!report.textContent;
 }
 async function voice(direct){
   if(recording){recording.submit();return}
   if(busy)return;
   const ac=job=new AbortController();busy=true;
   try{
     if(direct){
       draw('Checking owner access…');
       const active=await env.api('session',{},ac.signal);ac.signal.throwIfAborted();
       check(active?.ok===true,'Sign in as owner again to use Voice Operator.');
     }
     check(!document.hidden,'Return to this tab to use the microphone.');
     recording=env.capture(ac.signal,()=>{},()=>{if(job===ac)draw(direct?'Listening… Pause to plan with Groq.':'Listening…')});
     draw('Opening microphone…');
     const blob=await recording.result;ac.signal.throwIfAborted();
     release();draw('Transcribing…');
     if(!blob)throw Error('No speech detected. Try again.');
     const {text}=await env.api('transcribe',blob,ac.signal);ac.signal.throwIfAborted();
     check(typeof text==='string'&&text.trim(),'No speech detected. Try again.');

     if(direct){
       if(/^(stop|cancel|never mind|stop listening|cancel operator)[.!?]*$/i.test(text.trim()))return halt();
       field.value=text.trim();busy=false;job=null;
       return prepare();
     }
     field.value=text;busy=false;draw('Check the transcript before planning.');field.focus();
   }catch(e){if(!ac.signal.aborted){release();busy=false;draw(e.message,true)}}
   finally{if(job===ac)job=null}
 }
 async function prepare(){
   if(busy)return;
   const goal=field.value.trim();
   if(!safe(goal))return draw('Enter a goal without sensitive details.',true);
   if(!plan.length&&globalThis.jarvisCourse?.writing(goal)){
     const ac=job=new AbortController();busy=true;state='planning';tag.textContent='GROQ';draw('Drafting coursework…');
     try{
       const course=await globalThis.jarvisCourse.compose(env.api,ac.signal,{task:goal,web:true});
       const office=await import('./office.js');ac.signal.throwIfAborted();
       const a=make('a','Download Word copy'),out=make('div','','opResult');
       const details=make('details');details.append(make('summary','Read draft'),make('div',course.text,'uProse'));
       a.href=URL.createObjectURL(office.render('docx',course.data));urls.push(a.href);
       a.download=office.suggestedName(course.data.title,'docx');
       out.append(a,make('p',course.summary),details);
       finished.push({step:{action:'docx',title:course.data.title,text:''},result:out});
       field.value='';busy=false;state='done';draw('Coursework draft ready');a.focus();
     }catch(e){if(!ac.signal.aborted){busy=false;state='idle';draw(e.message,true)}}
     return;
   }
   const local=!plan.length&&goal.length<=1650&&localSteps(goal,env.calc);
   tag.textContent=local?'LOCAL':'GROQ';
   const ac=job=new AbortController();busy=true;state='planning';draw(local?'Checking steps…':'Planning with Groq…');
   try{
     const instruction=local||goal.length<=16000?goal:await env.prepareText(goal,ac.signal,note=>draw(note),16000);
     ac.signal.throwIfAborted();
     const prompt=JSON.stringify({goal:instruction,remaining:plan,completed:finished.length});
     check(prompt.length<=36000,'The combined plan is too large. Clear completed steps and retry.');
     const steps=local||(await env.api('create',{kind:'operator',prompt},ac.signal)).draft?.steps;
     const next=await validate(steps,env.calc,goal);ac.signal.throwIfAborted();
     check(finished.length+next.length<=16,'Start a new goal to add more steps.');
     plan=next;field.value='';state='review';busy=false;
     draw('Review · '+plan.length+(plan.length===1?' step':' steps'));
     list.scrollTop=0;root.parentElement.scrollTop=0;
   }catch(e){if(!ac.signal.aborted){busy=false;state=plan.length?'review':'idle';draw(e.message,true)}}
   finally{if(job===ac)job=null}
 }
 async function perform(s,signal){
   const out=make('div','','opResult');
   if(s.action==='task')out.textContent=env.task(s.text);
   else if(s.action==='timer')out.textContent=env.timer(+s.text);
   else if(s.action==='note'){
     const copy=button('Copy note',async()=>{try{await navigator.clipboard.writeText(s.text);copy.textContent='Copied'}catch{copy.textContent='Select text to copy'}});
     out.append(copy);
   }else if(s.action==='calculate')out.textContent=env.calc(s.text);
   else if(s.action==='search'){
     const response=await env.api('search',{q:s.text},signal);signal.throwIfAborted();
     const items=env.sources(response.sources).sources;
     check(items.length,'No readable search results. Change the query or skip this step.');
     for(const x of items)out.append(env.anchor(x.url,x.title));
   }else if(file(s)){
     const office=await import('./office.js');signal.throwIfAborted();
     const blob=office.render(s.action,shape(s)),url=URL.createObjectURL(blob);
     urls.push(url);const a=make('a','Download .'+s.action);a.href=url;
     a.download=office.suggestedName(s.title,s.action);out.append(a);
   }else throw Error('Unknown step.');
   return out;
 }
 async function start(){
   if(busy||!plan.length)return;
   if(field.value.trim())return draw('Revise the plan first or clear the correction.',true);
   const ac=job=new AbortController();const {signal}=ac;
   busy=true;hold=false;state='checking';draw('Verifying owner session…');
   try{
     const verified=await env.api('session',{},signal);
     signal.throwIfAborted();
     check(verified?.ok===true,'Sign in as owner again to run these steps.');
     state='running';
     while(plan.length){
       signal.throwIfAborted();
       if(hold){state='paused';busy=false;draw('Paused · change the next steps or resume.');return}
       draw('Running · '+(finished.length+1)+' of '+(plan.length+finished.length));
       const step=plan[0],result=await perform(step,signal);signal.throwIfAborted();
       finished.push({step,result});plan=plan.slice(1);
       if(plan.length&&!hold)await new Promise(resolve=>setTimeout(resolve,650));
     }
     signal.throwIfAborted();busy=false;state='done';draw('Complete · '+finished.length+(finished.length===1?' step':' steps'));
   }catch(e){if(!signal.aborted){busy=false;state='failed';draw(e.message,true)}}
   finally{if(job===ac)job=null}
 }
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!e.repeat)prepare()}};
 draw('Ready');
 if(quickVoice)voice(true);
 else if(!env.ultron)field.focus();
}
