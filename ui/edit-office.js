// Local text-only Office edits. Copy untouched ZIP payloads, including images, without expanding them.
const utf8=new TextDecoder('utf-8',{fatal:true}),encode=new TextEncoder();
function check(ok,message='Choose an ordinary, unprotected .docx or .pptx file.'){if(!ok)throw Error(message)}
function checksum(bytes){
 let crc=-1;
 for(const n of bytes){
   crc^=n;
   for(let i=8;i;i--)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
 }
 return (~crc)>>>0;
}
function entries(bytes){
 const src=new DataView(bytes.buffer),u16=i=>src.getUint16(i,true),u32=i=>src.getUint32(i,true);
 let end=bytes.length-22;
 while(end>=0&&end>=bytes.length-65557&&u32(end)!==0x06054b50)end--;
 check(end>=0&&end+22+u16(end+20)===bytes.length&&!u32(end+4));
 const count=u16(end+10),offset=u32(end+16);
 check(count>0&&count<=1500&&u16(end+8)===count&&offset+u32(end+12)===end);
 let cursor=offset,expanded=0;
 const files=new Map();
 for(let i=0;i<count;i++){
   const c=cursor;
   check(c+46<=end&&u32(c)===0x02014b50);
   const flags=u16(c+8),method=u16(c+10),size=u32(c+24),packed=u32(c+20),local=u32(c+42),n=u16(c+28);
   cursor+=46+n+u16(c+30)+u16(c+32);
   check(cursor<=end&&!(flags&0x2041)&&[0,8].includes(method)&&local+30<=offset&&u32(local)===0x04034b50&&u16(local+8)===method&&u16(local+26)===n);
   const key=bytes.subarray(c+46,c+46+n),name=utf8.decode(key);
   check(name&&n<=512&&!/[\x00-\x1f\\:]|^\/|(?:^|\/)\.\.(?:\/|$)/.test(name)&&!files.has(name)&&utf8.decode(bytes.subarray(local+30,local+30+n))===name);
   check(!/(?:_xmlsignatures\/|vbaProject|\.exe$|\.dll$|activeX\/)/i.test(name),'Signed, macro-enabled and active documents are not supported.');
   const start=local+30+n+u16(local+28);
   expanded+=size;
   check(start+packed<=offset&&expanded<=64*1024*1024&&(method!==0||size===packed),'This file is too complex. Use a smaller copy.');
   files.set(name,{name,key,method,stamp:u32(c+12),size,crc:u32(c+16),data:bytes.subarray(start,start+packed)});
 }
 check(cursor===end&&files.has('[Content_Types].xml')&&files.has('_rels/.rels'));
 return files;
}
async function xml(f,signal){
 check(f.size<=2400000,'An XML part is too large. Try a shorter document.');
 let data=f.data;
 if(f.method){
   check(typeof DecompressionStream==='function','This browser cannot open compressed documents.');
   const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
   data=new Uint8Array(f.size);let size=0;
   try{
     for(;;){
       signal?.throwIfAborted();
       const {value,done}=await reader.read();if(done)break;
       check(size+value.length<=data.length);data.set(value,size);size+=value.length;
     }
     check(size===f.size);
   }finally{await reader.cancel().catch(()=>{})}
 }
 check(checksum(data)===f.crc);
 const text=utf8.decode(data);check(!/<!DOCTYPE|<!ENTITY/i.test(text));
 const doc=new DOMParser().parseFromString(text,'application/xml');
 check(!doc.querySelector('parsererror'));return doc;
}
function pack(files,type){
 const items=[],central=[];let pos=0,length=0;
 for(const f of files.values()){
   const key=f.key,head=new Uint8Array(30),h=new DataView(head.buffer);
   h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,2048,true);
   h.setUint16(8,f.method,true);h.setUint32(10,f.stamp,true);h.setUint32(14,f.crc,true);
   h.setUint32(18,f.data.length,true);h.setUint32(22,f.size,true);h.setUint16(26,key.length,true);
   const row=new Uint8Array(46),v=new DataView(row.buffer);v.setUint32(0,0x02014b50,true);
   v.setUint16(4,20,true);row.set(head.subarray(4),6);v.setUint32(42,pos,true);
   items.push(head,key,f.data);central.push(row,key);pos+=30+key.length+f.data.length;length+=46+key.length;
 }
 const tail=new Uint8Array(22),e=new DataView(tail.buffer);e.setUint32(0,0x06054b50,true);
 e.setUint16(8,files.size,true);e.setUint16(10,files.size,true);e.setUint32(12,length,true);e.setUint32(16,pos,true);
 check(pos+length+22<=18*1024*1024,'Edited document is too large.');
 return new Blob([...items,...central,tail],{type});
}
export async function openOffice(file,signal){
 const ext=file.name.split('.').pop().toLowerCase(),word=ext==='docx';
 check(word||ext==='pptx');check(file.size<=12*1024*1024,'Choose a file up to 12 MB.');
 const files=entries(new Uint8Array(await file.arrayBuffer()));signal?.throwIfAborted();
 const types=await xml(files.get('[Content_Types].xml'),signal);
 const main=word?'word/document.xml':'ppt/presentation.xml';
 const type='application/vnd.openxmlformats-officedocument.'+(word?'wordprocessingml.document':'presentationml.presentation');
 check(files.has(main)&&[...types.getElementsByTagNameNS('*','Override')].some(n=>n.getAttribute('PartName')==='/'+main&&n.getAttribute('ContentType')===type+'.main+xml'));
 const targets=[...files.values()].filter(f=>word?f.name===main:/^ppt\/slides\/slide\d+\.xml$/.test(f.name)).sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}));
 check(targets.reduce((n,f)=>n+f.size,0)<=4800000,'This document has too much text for a lightweight edit.');
 const rows=[];
 function nodes(doc){return [...doc.getElementsByTagNameNS('*','t')].filter(n=>n.namespaceURI?.includes(word?'wordprocessingml':'drawingml')&&n.textContent.length)}
 for(const f of targets){
   signal?.throwIfAborted();
   const doc=await xml(f,signal);
   const texts=nodes(doc);
   for(const [index,n] of texts.entries()){
     if(!n.textContent.trim())continue;
     check(rows.length<5000,'Choose a shorter document with fewer text runs.');
     const label=word?'Text '+(rows.length+1):'Slide part '+f.name.match(/\d+/)[0]+' · Text '+(index+1);
     rows.push({part:f.name,index,label,original:n.textContent,value:n.textContent});
   }
 }
 check(rows.length,'No editable body or slide text found.');
 async function build(){
   const copy=new Map(files),groups=new Map();
   for(const r of rows){
     if(r.value===r.original)continue;
     check(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(r.value)&&r.value.length<=Math.max(12000,r.original.length+4000),'Invalid or excessively long edit.');
     if(!groups.has(r.part))groups.set(r.part,[]);
     groups.get(r.part).push(r);
   }
   check(groups.size,'Make a change before saving.');
   for(const [part,edits] of groups){
     signal?.throwIfAborted();
     const f=files.get(part),doc=await xml(f,signal),list=nodes(doc);
     for(const r of edits){
       const n=list[r.index];check(n.textContent===r.original);
       n.textContent=r.value;
       if(word&&/^\s|\s$/.test(r.value))n.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
     }
     const data=encode.encode(new XMLSerializer().serializeToString(doc));
     copy.set(part,{...f,method:0,size:data.length,data,crc:checksum(data)});
   }
   signal?.throwIfAborted();return pack(copy,type);
 }
 return {rows,ext,build,name:file.name.slice(0,-5).slice(0,90)+'-edited.'+ext};
}
