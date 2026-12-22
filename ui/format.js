(() => {
  'use strict';
  // Render a small, inert subset of Markdown. Raw HTML is always plain text.
  function node(parent,tag,text){
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    parent.append(el);return el;
  }
  function inline(parent,text){
    let p=0;
    for(const m of text.matchAll(/\*\*([^*\n]{1,600})\*\*|\x60([^\x60\n]{1,800})\x60/g)){
      parent.append(text.slice(p,m.index));
      node(parent,m[1]?'strong':'code',m[1]||m[2]);
      p=m.index+m[0].length;
    }
    if(p<text.length)parent.append(text.slice(p));
  }
  const split=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim());
  window.jarvisFormat=(root,answer)=>{
    if(!/^(?:#{1,4} |[-*] |\d+\. |\||\x60{3}|~{3})|\*\*|\x60/m.test(answer))return;
    const lines=answer.split(/\r?\n/),box=document.createElement('div');
    box.className='formatted';
    let list=null;
    for(let i=0;i<lines.length;i++){
      const line=lines[i],item=line.match(/^\s{0,4}([-*]|\d+\.)\s+(.+)/);
      if(item){
        const tag=/^\d/.test(item[1])?'ol':'ul';
        if(!list||list.tag!==tag){
          list={tag,el:node(box,tag)};
          if(tag==='ol')list.el.start=parseInt(item[1],10)||1;
        }
        inline(node(list.el,'li'),item[2]);continue;
      }
      list=null;
      if(!line.trim())continue;
      const fence=line.match(/^\s*(\x60{3}|~{3})([^ ]*)/);
      if(fence){
        const code=[];
        while(++i<lines.length&&!lines[i].trimStart().startsWith(fence[1]))code.push(lines[i]);
        const body=code.join('\n'),section=node(box,'div');section.className='codeSection';
        const head=node(section,'header');node(head,'span',fence[2].slice(0,24)||'Code');
        const btn=node(head,'button','Copy code');
        btn.onclick=async()=>{
          try{await navigator.clipboard.writeText(body);btn.textContent='Copied'}
          catch{btn.textContent='Select text to copy'}
        };
        node(node(section,'pre'),'code',body);continue;
      }
      if(line.includes('|')&&lines[i+1]?.includes('|')&&split(lines[i+1]).every(x=>/^:?-{2,}:?$/.test(x))){
        const wrap=node(box,'div');wrap.className='replyTable';
        const table=node(wrap,'table');
        const add=(tag,values)=>{const row=node(table,'tr');for(const value of values)inline(node(row,tag),value)};
        add('th',split(line));i++;
        while(i+1<lines.length&&lines[i+1].includes('|'))add('td',split(lines[++i]));
        continue;
      }
      const title=line.match(/^#{1,4}\s+(.+)/);
      inline(node(box,title?'h4':'p'),title?title[1]:line);
    }
    root.replaceChildren(box);
  };
})();
