// Tools are mounted for the lifetime of one dialog. No timers or history indexing at startup.
function node(tag,text='',cls=''){
 const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;
}
function button(title,fn,accent=false){
 const b=node('button',title,accent?'stGo':'stButton');b.type='button';b.onclick=fn;return b;
}
function field(label,tag='input',limit=200){
 const box=node('label',label,'stField'),el=node(tag);box.append(el);el.maxLength=limit;
 return [box,el];
}
function check(label,value){
 const [box,el]=field(label);box.className='stToggle';el.type='checkbox';el.checked=value;
 return [box,el];
}
const line=(...list)=>{const el=node('div','','stLine');el.append(...list);return el};
const small=text=>node('p',text,'stNote');
const heading=text=>node('h3',text);
const plain=s=>String(s||'').trim();
export function studyPack(data){
 const text=(s,n=720)=>{if(typeof s!=='string'||!s.trim())throw Error('Empty revision item. Please try again.');return s.trim().slice(0,n)};
 if(![data?.notes,data?.cards,data?.exam].every(x=>Array.isArray(x)&&x.length))throw Error('Incomplete study pack. Try a narrower subject.');
 const item=q=>({question:text(q.question),answer:text(q.answer,1800),marks:Math.min(20,Math.max(1,Math.round(q.marks)||1))});
 return {topic:text(data.topic,130),notes:data.notes.slice(0,10).map(x=>text(x)),cards:data.cards.slice(0,14).map(item),exam:data.exam.slice(0,8).map(item)};
}
export async function mount(host,env,tab,signal){
 if(!document.getElementById('studioSkin')){
   const link=node('link');link.id='studioSkin';link.rel='stylesheet';link.href='./studio.css';document.head.append(link);
 }
 const status=node('p','','stStatus');status.role='status';
 const content=node('div','','stSpace'),nav=node('div','','stNav');
 const message=s=>{if(!signal.aborted)status.textContent=s};
 const tabs={personal:'Personalisation',study:'Study',course:'Coursework',research:'Research',edit:'Edit files',health:'Health'};
 for(const [id,label] of Object.entries(tabs)){
   const b=button(label,()=>env.open(id));if(id===tab)b.setAttribute('aria-current','page');nav.append(b);
 }
 host.replaceChildren(nav,status,content);
 signal.addEventListener('abort',()=>host.replaceChildren(),{once:true});
 const run=async(b,task)=>{
   if(b.disabled||signal.aborted)return;
   b.disabled=true;message('');
   try{await task()}catch(e){if(!signal.aborted){message(e.message||'This step failed. Open Health for help.');env.issue('tool')}}
   finally{b.disabled=false}
 };
 await import('./insight.js');signal.throwIfAborted();
 const insight=globalThis.jarvisInsight;
 if(tab==='personal'){
   const info=await env.profile();signal.throwIfAborted();
   const c=insight.read(info.coach);
   const [box,style]=field('Reply style','select');
   for(const s of insight.styles)style.append(new Option(s,s,false,c.style===s));
   const [learnBox,learn]=check('Learn from my style requests',c.learn);
   const [recallBox,recall]=check('Recall related saved chats',c.recall);
   if(env.guest)recall.disabled=true;
   const [briefBox,brief]=field('What should I remember?','textarea',320);brief.rows=3;brief.value=c.brief;
   brief.placeholder='I study Level 2 Business. Use UK examples and show each formula.';
   const save=button('Save preferences',()=>run(save,async()=>{
     if(insight.sensitive.test(brief.value))throw Error('Leave out secrets, contact details and account numbers.');
     const value={learn:learn.checked,style:style.value,recall:recall.checked&&!env.guest,brief:brief.value.trim()};
     await env.save(JSON.stringify(value));message(env.guest?'Saved until this session ends.':'Preferences saved.');
   }),true);
   const reset=button('Forget preferences',()=>run(reset,async()=>{
     await env.save(JSON.stringify(insight.read('')));learn.checked=recall.checked=false;brief.value='';style.value='Balanced';
     message('Style and personal context cleared. Existing chats are unchanged.');
   }));
   content.append(heading('Make replies yours'),box,learnBox,small('Try “I prefer short answers” or “Explain it step by step”. You can change the learned style here.'),
    briefBox,recallBox,small(env.guest?'Guests can personalise this session. Saved chat recall is unavailable.':
      'With chat saving on, recall can include a relevant excerpt from saved chats in a new AI request. Your brief also goes to your chat provider. Avoid sensitive details.'),
    small(info.linked?'Owner sync includes these preferences across linked devices.':env.guest?'':'Preferences stay with this profile.'),line(save,reset));
 }
 if(tab==='research'){
   const [box,q]=field('Research question','textarea',295);q.rows=3;q.placeholder='How does inflation affect small UK retailers?';
   const start=button('Compare sources',()=>{
     const topic=q.value.trim();
     if(!topic||insight.sensitive.test(topic))return message('Enter a topic without personal details.');
     env.research(topic);
   },true);
   content.append(heading('Deep research'),small('Compare evidence from different websites, check disagreements and open the numbered references. Research uses search excerpts, which can omit context.'),box,
     small('Your topic goes to search providers and the results go to your AI provider. Multiple requests may count towards usage.'),line(start));
 }
 if(tab==='course'){
   await import('./coursework.js');signal.throwIfAborted();
   const [briefBox,brief]=field('Assignment brief','textarea',32000);
   brief.rows=5;brief.placeholder='Paste your brief, including any P, M and D criteria.';
   const [draftBox,draft]=field('Your draft (optional)','textarea',32000);draft.rows=5;
   const [sourcesBox,sources]=field('Sources used (one per line)','textarea',4000);sources.rows=2;
   const [editBox,edit]=field('Editable plan','textarea',50000);edit.rows=11;
   const output=node('div','','stSpace');
   const generate=button('Make checklist',()=>run(generate,()=>{
    const plan=globalThis.jarvisCourse.plan(brief.value,draft.value,sources.value);
    if(edit.value&&edit.value!==edit.defaultValue&&!window.confirm('Replace the edited plan?'))return;
    edit.value=edit.defaultValue=plan.text;
    const revision=button('Add revision prompts',()=>{edit.value+='\n\nRevision prompts\n'+plan.revision;revision.hidden=true;edit.focus()});
    const save=button('Download text',()=>{
     const a=node('a');a.download='Coursework-plan.txt';a.href=URL.createObjectURL(new Blob([edit.value],{type:'text/plain;charset=utf-8'}));
     a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    });
    output.replaceChildren(editBox,revision,save);edit.focus();message('Check the matches against your brief.');
   }),true);
   const preview=node('div','','stSpace');
   const write=button('Draft coursework',()=>run(write,async()=>{
    const old=preview.querySelector('textarea');if(old&&old.value!==old.defaultValue&&!window.confirm('Replace your edited coursework draft?'))return;
    const task=brief.value;
    message('Drafting coursework…');
    const result=await globalThis.jarvisCourse.compose(window.jarvis.api,signal,{task,work:draft.value,refs:sources.value,web:true});
    const office=await import('./office.js');signal.throwIfAborted();
    const [box,copy]=field('Editable coursework draft','textarea',100000);copy.rows=12;copy.value=copy.defaultValue=result.text;
    const check=button('Check draft',()=>message(globalThis.jarvisCourse.review(task,copy.value)));
    const save=button('Download Word copy',()=>run(save,()=>{
      const data=copy.value===result.text?result.data:globalThis.jarvisCourse.fromText(copy.value);
      const a=node('a');a.download=office.suggestedName(data.title,'docx');
      a.href=URL.createObjectURL(office.render('docx',data));a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }),true);
    preview.replaceChildren(box,check,save);message(result.summary);copy.focus();
   }),true);
   content.append(heading('Coursework'),small('Draft coursework sends the text below to Groq. Make checklist compares wording in your browser. Save your copy before leaving.'),briefBox,draftBox,sourcesBox,write,generate,preview,output);
   brief.focus();return;
 }
 if(tab==='study'){
   const [box,topic]=field('Topic or exam question','input',200);topic.placeholder='Cash flow forecasts';
   const [levelBox,level]=field('Course or level','input',80);level.placeholder='BTEC Business Level 2';
   const [notesBox,notes]=field('Notes or areas to practise (optional)','textarea',4100);notes.rows=4;
   const use=button('Use last reply',()=>{notes.value=env.previous().slice(0,4100);if(!notes.value)message('Ask your first question in chat or paste notes here.')});
   const start=button('Create study pack',()=>run(start,async()=>{
     if(!topic.value.trim())throw Error('Enter a revision topic.');
     const question='Course '+(level.value.trim()||'UK Level 2')+'\nTopic '+topic.value.trim()+'\nReference notes\n'+notes.value;
     if(insight.sensitive.test(question))throw Error('Remove private details before creating a study pack.');
     message('Preparing practice questions…');
     const data=studyPack(await env.study(question,signal));signal.throwIfAborted();message('');
     const view=node('div','','stSpace'),controls=node('div','','stLine');
     let missed=[];
     function show(mode,subset){
       view.replaceChildren();message('');
       if(mode==='notes'){for(const n of data.notes)view.append(node('p',n,'stCard'));return}
       const exam=mode==='exam',items=subset||data[mode];let at=0,score=0;missed=[];
       function next(){
         view.replaceChildren();
         if(at===items.length){
           view.append(heading('You marked '+score+' of '+items.length+' correct.'));
           if(missed.length)view.append(button('Practise '+missed.length+' again',()=>show(mode,missed.slice()),true));
           else view.append(small('All clear. Try another round without looking at your notes.'));
           return;
         }
         const q=items[at],answer=node('div',q.answer,'stCard');
         view.append(small((exam?'Question ':'Card ')+(at+1)+' of '+items.length+(exam?'  ·  '+q.marks+' marks':'')),heading(q.question));
         if(exam){const [box,attempt]=field('Your answer','textarea',2400);attempt.rows=4;view.append(box)}
         const mark=ok=>{if(ok)score++;else missed.push(q);at++;next()};
         const reveal=button(exam?'Compare answer':'Flip card',()=>{
           reveal.remove();view.append(answer,line(button('Practise again',()=>mark(false)),button('Got it',()=>mark(true),true)));
         },true);view.append(reveal);
       }
       next();
     }
     controls.append(button('Notes',()=>show('notes')),button('Flashcards',()=>show('cards')),button('Quiz',()=>show('exam')));
     content.replaceChildren(heading(data.topic),small('AI practice material · Self-marked'),controls,view,button('New topic',()=>env.open('study')));show('notes');
   }),true);
   content.append(heading('Study mode'),box,levelBox,notesBox,small('Only the text above goes to your AI provider. Review notes, flip cards and retry missed questions without another request.'),line(use,start));
 }
 if(tab==='health'){
   const results=node('div','','stSpace');
   const refresh=button('Run checks',()=>run(refresh,async()=>{
     const state=await env.health();signal.throwIfAborted();results.replaceChildren();
     for(const [label,ok,hint] of state){
       const row=node('div','','stCard');row.append(node('strong',(ok?'✓  ':'!  ')+label),small(hint));results.append(row);
     }
     const recent=env.issues();
     results.append(heading('Recent issues'));
     const tips={
       'Offline':'Reconnect, then retry the request. You can edit documents offline while the editor is loaded.',
       'Reply interrupted':'Check your network and choose Retry under the interrupted reply.',
       'Owner sync paused':'Reconnect and choose Sync now. If needed, lock and sign back in with your owner password.',
       'Fish Audio unavailable':'Open Voice & AI to check your connection or try the installed voice.',
       'Voice playback failed':'Check output volume, then try Read aloud again or install a local speech voice.',
       'Voice interruption unavailable':'Allow microphone access and try hands-free mode again with headphones.',
       'Microphone or transcription failed':'Allow microphone access, check Groq, then tap the mic again.',
       'Chat request failed':'Check Voice & AI before retrying. Rate limits can clear after a short wait.',
       'tool':'Check the file type, size or topic and try again.'
     };
     if(!recent.length)results.append(small('No errors detected in this session.'));
     for(const category of [...new Set(recent)].reverse()){
       const item=node('div','','stCard');
       item.append(node('strong',category==='tool'?'Tool request failed':category),small(tips[category]||'Save any drafts first. Reopen the tool or reload the app to retry.'));
       results.append(item);
     }
   }),true);
   content.append(heading('Health check'),small('Checks your current connection and features. Only category names are kept for this session. No chats, keys or recordings are logged.'),
     line(refresh,button('Voice & AI',env.voices),button('Release unused audio',()=>{env.tidy();message('Idle audio resources released.')})),
     results,button('Clear issue list',()=>{env.clear();refresh.click()}));
   refresh.click();
 }
 if(tab==='edit'){
   const pick=node('input');pick.type='file';pick.accept='.docx,.pptx';pick.setAttribute('aria-label','Open Word document or presentation');
   const body=node('div','','stSpace');
   content.append(heading('Edit Word or PowerPoint'),small('Choose a trusted .docx or .pptx up to 12 MB. Text is edited locally. Pictures and formatting stay in the file. Long edits can change the layout.'),pick,body);
   pick.onchange=()=>run(pick,async()=>{
     const file=pick.files?.[0];pick.value='';if(!file)return;
     message('Reading file locally…');body.replaceChildren();
     const {openOffice}=await import('./edit-office.js');signal.throwIfAborted();
     const doc=await openOffice(file,signal);signal.throwIfAborted();message('');
     let page=0,visible=doc.rows;
     const [query,find]=field('Find text','input',120);find.placeholder='Filter paragraphs or text runs';
     const items=node('div','','stSpace'),count=small(''),changes=small('');
     const prev=button('Previous',()=>{page--;draw()}),next=button('Next',()=>{page++;draw()});
     const tally=()=>{changes.textContent=doc.rows.filter(x=>x.original!==x.value).length+' changed · Original file unchanged'};
     function draw(){
       items.replaceChildren();prev.disabled=page===0;next.disabled=page*6+6>=visible.length;
       count.textContent=visible.length?(page*6+1)+'–'+Math.min(visible.length,page*6+6)+' of '+visible.length:'No matches';
       for(const r of visible.slice(page*6,page*6+6)){
         const [box,input]=field(r.label,'textarea',Math.max(12000,r.original.length+4000));input.rows=r.value.length>85?4:2;input.value=r.value;
         const undo=button('Undo',()=>{r.value=input.value=r.original;undo.hidden=true;tally()});
         undo.hidden=r.value===r.original;
         input.oninput=()=>{r.value=input.value;undo.hidden=r.value===r.original;tally()};items.append(box,undo);
       }
       tally();
     }
     find.oninput=()=>{visible=doc.rows.filter(r=>r.value.toLowerCase().includes(find.value.toLowerCase()));page=0;draw()};
     const save=button('Save edited copy',()=>run(save,async()=>{
       const blob=await doc.build();signal.throwIfAborted();
       if(globalThis.jarvisFiles){
         const data=new Uint8Array(await blob.arrayBuffer());signal.throwIfAborted();
         const res=await jarvisFiles.save(doc.ext,{edited:data,title:doc.name.slice(0,-5)});
         if(res.error)throw Error(res.error);
         message(res.saved?'Saved '+res.saved:'Save cancelled.');
       }else{
         const link=node('a');link.href=URL.createObjectURL(blob);link.download=doc.name;
         link.click();setTimeout(()=>URL.revokeObjectURL(link.href),15000);
         message('Download requested for '+doc.name);
       }
     }),true);
     body.append(heading(file.name),small('Formatting can split a sentence into several fields. Save before leaving this tool.'),query,line(prev,count,next),items,changes,save);draw();
   });
 }
}
