/* Shared by the two Windows views and the browser. No network, timers or storage. */
(function (root) {
 'use strict';
 const privateText=/\b(?:gsk_|sk-|sk_|pk_|tvly-|ek-fish-)[\w.~+-]{8,}|\b(?:password|passcode|api key|security code|secret key|pin code|card number)\b/i;
 const normal=s=>s.trim().replace(/^(?:(?:hey |ok )?(?:jarvis|j\.a\.r\.v\.i\.s\.?)[, ]+|please )+/i,'');
 const label=t=>t.name??t.text;
 function summary(tasks,extras=[]){
   const open=tasks.flatMap((item,i)=>item.done?[]:[(i+1)+'. '+label(item)]);
   const progress=tasks.length?(tasks.length-open.length)+' of '+tasks.length+' completed':'No tasks yet';
   const today=new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
   return [today+'   ·   '+progress,...extras,...open.slice(0,8),
     ...(open.length>8?['And '+(open.length-8)+' more. Type “list tasks” to see them all.']:[]),
     open.length?'Type “done '+(tasks.findIndex(t=>!t.done)+1)+'” to tick off your next task.':tasks.length?'All caught up.':'Try “Add task revise cash flow”.'].join('\n');
 }
 function task(raw,tasks,extras=[]){
   const text=normal(raw),s=text.toLowerCase().replace(/[?!.]+$/,'').trim();
   if(/^(?:(?:show |plan )?my day|daily overview|what(?:'s|’s| is) on (?:my list|today)|today.s tasks)$/.test(s))return {answer:summary(tasks,extras)};
   if(/^(?:show |list )?(?:my )?tasks$/.test(s)){
     return {answer:tasks.map((item,i)=>(i+1)+'. '+label(item)+(item.done?' (done)':'')).join('\n')||'No tasks yet. Try “Add task revise cash flow”.'};
   }
   const add=text.match(/^(?:add (?:a )?task|new task|add to (?:my )?tasks?)[ :]+([\s\S]*)$/i);
   if(add){
     const name=add[1].trim();
     if(!name||name.length>180||privateText.test(name)||/[\x00-\x1f]/.test(name))return {answer:'Enter a single task up to 180 characters without private details.'};
     if(tasks.length>=100)return {answer:'There are already 100 tasks. Remove a task before adding another.'};
     const found=tasks.findIndex(t=>!t.done&&label(t).toLowerCase()===name.toLowerCase());
     if(found>=0)return {answer:'Already on your list as task '+(found+1)+'.'};
     return {next:[...tasks.map(t=>({name:label(t),done:t.done})),{name,done:false}],answer:'Added “'+name+'” as task '+(tasks.length+1)+'.'};
   }
   const match=s.match(/^(?:(done|finish|complete|reopen|undo)(?: task)? +#?(\d+)|(?:mark )?task +#?(\d+) (?:as )?(done|complete|incomplete))$/);
   if(match){
     const id=Number(match[2]||match[3]),item=tasks[id-1];
     if(!item)return {answer:'That number isn’t on your list. Try “list tasks”.'};
     const done=!['reopen','undo','incomplete'].includes(match[1]||match[4]);
     if(item.done===done)return {answer:'Task '+id+' is already '+(done?'complete.':'open.')};
     const next=tasks.map((t,i)=>({name:label(t),done:i===id-1?done:t.done}));
     return {next,answer:(done?'Completed':'Reopened')+' “'+label(item)+'”. '+next.filter(t=>!t.done).length+' remaining.'};
   }
   if(/^(?:add (?:a )?task|new task|(?:done|finish|complete|undo|reopen) task|mark task)(?: |$)/.test(s)){
     return {answer:'Use “Add task” followed by a name, “Done 2” or “Reopen 2”. Type “list tasks” to see the numbers.'};
   }
   return null;
 }
 // Only the immediately preceding local calculation can supply "that".
 // Never parse an AI response, task list or attachment as a numeric result.
 function previousResult(row){
   if(!row?.local||typeof row.answer!=='string'||row.answer.length>180)return null;
   const m=row.answer.match(/^= (-?)([£$€]?)(\d[\d,]*(?:\.\d+)?)(?: ([a-z°/]+))?(?: after a discount of .+?\.)?$/i);
   if(!m)return null;
   const x=Number(m[1]+m[3].replaceAll(',',''));
   return Number.isFinite(x)?{x,c:m[2],unit:m[4]||''}:null;
 }
 function explain(raw,row){
   if(!previousResult(row)||privateText.test(row.question)||row.question.length>160)return '';
   if(!/^(?:explain (?:that|this|it|the (?:result|answer))|why|how (?:did you (?:get|work out|calculate) (?:that|it)|does that work)|show (?:me )?(?:the |your )?(?:steps|working))[, .?!]*$/i.test(normal(raw)))return '';
   return '\n\nFor this explanation only, the last calculation was '+JSON.stringify({problem:row.question,result:row.answer})+'. Check it independently and show the steps.';
 }
 const units=new Map();
 function unit(group,factor,names,label,offset=0){
   for(const n of names.split('|'))units.set(n,{group,factor,label,offset});
 }
 unit('length',.001,'mm|millimetres|millimetre|millimeters|millimeter','mm');
 unit('length',.01,'cm|centimetre|centimetres|centimeters|centimeter','cm');
 unit('length',1,'m|metres|meters|metre|meter','m');
 unit('length',1000,'km|kilometres|kilometre|kilometers|kilometer','km');
 unit('length',1609.344,'mi|miles|mile','mi');
 unit('length',.3048,'ft|foot|feet','ft');
 unit('length',.0254,'in|inch|inches','in');
 unit('mass',.001,'g|grams|gram','g');unit('mass',1,'kg|kilograms|kilogram','kg');
 unit('mass',.45359237,'lb|lbs|pound|pounds','lb');unit('mass',6.35029318,'st|stone|stones','st');
 unit('time',1,'s|sec|seconds|second','s');unit('time',60,'min|mins|minute|minutes','min');
 unit('time',3600,'h|hr|hours|hour|hrs','h');unit('time',86400,'days|day|d','d');
 unit('speed',1,'km/h|kph|kmh','km/h');unit('speed',1.609344,'mph','mph');unit('speed',3.6,'m/s','m/s');
 unit('temperature',1,'°c|c|celsius','°C');unit('temperature',5/9,'°f|f|fahrenheit','°F',-32*5/9);
 unit('temperature',1,'k|kelvin','K',-273.15);
 function convert(q,last,render){
   const pattern='([a-z°/]+)';
   const m=q.replace(/^convert +/,'').match(new RegExp('^(?:([-+]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))\\s*'+pattern+'|(that|it)) +(?:to|in|into) +'+pattern+'$'));
   if(!m)return null;
   const from=units.get(m[2]||last?.unit?.toLowerCase()),to=units.get(m[4]);
   if(!to||!from)return null;
   if(from.group!==to.group)return 'Those units measure different things.';
   const basic=(m[3]?last.x:Number(m[1]))*from.factor+from.offset;
   if(from.group==='temperature'&&basic< -273.15000001)return 'That temperature is below absolute zero.';
   return '= '+render((basic-to.offset)/to.factor)+' '+to.label;
 }
 function follow(q,last,render){
   if(!last)return null;
   const r=q.replace(/^(?:and |now |then )+/,'');
   const number='(\\d+(?:\\.\\d+)?)';
   let x,percent=false,m;
   if(/^(?:double|halve|triple) (?:that|it)$/.test(r))x=last.x*(r.startsWith('double')?2:r.startsWith('halve')?.5:3);
   else if(m=r.match(new RegExp('^(?:divide|multiply) (?:that|it) by '+number+'$'))){
     if(m[1]==0&&r.startsWith('divide'))return 'You can’t divide by zero.';
     x=r.startsWith('divide')?last.x/Number(m[1]):last.x*Number(m[1]);
   }else if(m=r.match(new RegExp('^'+number+'% (of|off) (?:that|it)$'))){
     x=last.x*(m[2]==='off'?100-Number(m[1]):Number(m[1]))/100;percent=true;
   }else if(m=r.match(new RegExp('^(increase|decrease) (?:that|it) by '+number+'%$'))){
     x=last.x*(100+(m[1]==='increase'?1:-1)*Number(m[2]))/100;percent=true;
   }else if(m=r.match(new RegExp('^(add|subtract|take) ([£$€]?)'+number+'(%)? (to|from|off) (?:that|it)$'))){
     if((m[1]==='add')!==(m[5]==='to')||m[2]&&m[4])return null;
     if(m[2]&&last.c!==m[2])return 'Use the same currency as the last result.';
     percent=!!m[4];
     x=last.x+(m[1]==='add'?1:-1)*Number(m[3])*(percent?last.x/100:1);
   }else return null;
   if(percent&&['°C','°F'].includes(last.unit))return 'Use Kelvin when comparing absolute temperatures as a percentage.';
   return '= '+render(x,last.c)+(last.unit?' '+last.unit:'');
 }
 function maths(raw,previous){
   const q=normal(raw).toLowerCase().replace(/^(?:calculate|calc|what is|what’s|what's|how much is) +/,'').replace(/[?=]$/,'').trim();
   if(q.length>120)return null;
   const n='([+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)';
   const money='([£$€]?)\\s*'+n;
   const num=x=>Number(x.replaceAll(',',''));
   const render=(x,c='')=>Number.isFinite(x)&&Math.abs(x)<=Number.MAX_SAFE_INTEGER?
       (x<0?'-':'')+c+Math.abs(x).toLocaleString('en-GB',{minimumFractionDigits:c?2:0,maximumFractionDigits:c?2:8}):'outside the calculator range';
   const last=previousResult(previous);
   const answer=convert(q,last,render)??follow(q,last,render);
   if(answer!==null)return answer;
   let m=q.match(new RegExp('^'+n+'\\s*(?:%|per cent|percent)\\s*(of|off)\\s*'+money+'$'));
   if(m){
     const percent=num(m[1]),base=num(m[4]),portion=percent*base/100;
     return m[2]==='of'?'= '+render(portion,m[3]):'= '+render(base-portion,m[3])+' after a discount of '+render(portion,m[3])+'.';
   }
   m=q.match(new RegExp('^(?:percentage|percent|%) change (?:from )?'+money+' +to +'+money+'$'));
   if(m){
      const from=num(m[2]),to=num(m[4]);
      if(m[1]&&m[3]&&m[1]!==m[3])return 'Use the same currency for both amounts.';
      if(from<=0)return 'Percentage change needs a positive starting value here.';
      return '= '+render((to-from)*100/from)+'%';
   }
   m=q.match(new RegExp('^(?:increase|decrease) +'+money+' +by +'+n+'\\s*(?:%|per cent|percent)$'));
   if(m)return '= '+render(num(m[2])*(100+(q.startsWith('increase')?1:-1)*num(m[3]))/100,m[1]);
   return null;
 }
 function transcript(rows){
   return rows.map(r=>'YOU\n'+r.question+'\n\nJ.A.R.V.I.S.\n'+r.answer).join('\n\n──────────\n\n')+'\n';
 }
 const day=Object.freeze({task,summary,maths,transcript,privateText,explain,previousResult});
 if(typeof module==='object'&&module.exports)module.exports=day;
 else root.jarvisDay=day;
})(globalThis);
