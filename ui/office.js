'use strict';
// Only data matching one of these three shapes crosses the file boundary.
// The model never decides a path, ZIP entry, XML markup or script.

const str={type:'string'};
const array=items=>({type:'array',items});
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const formats={
  docx:{
    name:'Word document',
    schema:object({title:str,subtitle:str,sections:array(object({heading:str,paragraphs:array(str),bullets:array(str)}))}),
    instruction:'Write an editable Word document. Give it a specific title and optional one sentence subtitle. Use up to 20 meaningful sections. Write the actual content, supported by specific examples, in paragraphs and optional short bullet points. Match the requested depth, audience, structure and word count where possible. Avoid repeating the title. Headings may be empty for letters. Use empty arrays for unused lists.'
  },
  pptx:{
    name:'PowerPoint presentation',
    schema:object({title:str,subtitle:str,slides:array(object({title:str,points:array(str),notes:str}))}),
    instruction:'Produce an editable presentation. J.A.R.V.I.S. automatically creates slide 1 from title and subtitle. For N total slides provide exactly N minus one content slides in slides. Default to 5 content slides. Use 1 to 24 content slides. Keep the cover title under 65 characters, subtitle under 130. Give each slide a distinct takeaway title under 65 characters and 2 to 4 clear points under 105 characters each. Put additional detail and a concrete example in the speaker notes. No bullet prefixes or slide numbers. Start with the substance, finish with the conclusion.'
  },
  xlsx:{
    name:'Excel spreadsheet',
    schema:object({title:str,headers:array(str),formats:array({type:'string',enum:['text','number','gbp','usd','eur','percent']}),rows:array(object({cells:array(str)}))}),
    instruction:'Create one useful Excel sheet. Row 1 contains unique short headers. Data starts on row 2. Use 1 to 12 columns and up to 200 data rows. Supply exactly one format per column and one cell per column per row. Use text for names and dates. Numeric strings must use a decimal point, no currency symbols or thousands separators. Percent values use fractions. Use live formulas for calculations in numeric columns. Supported formulas are exactly two cell references with one arithmetic operation e.g. =B2-C2 or =B2*C2 or =C2/B2, a single reference e.g. =E2, or =SUM(B2:B6) over a single column. Refer only to numeric cells in earlier rows or to the left in the same row. No other formulas. Use empty strings for blank cells. Use GBP unless the context indicates another currency.'
  }
};
function formatFor(ext){
  if(typeof ext!=='string'||!Object.hasOwn(formats,ext))throw Error('Unsupported format');
  return formats[ext];
}
function check(ok){if(!ok)throw Error('Invalid file content')}
function clean(ext,data){
  formatFor(ext);
  check(data&&JSON.stringify(data).length<=140000);
  const text=(s,max=5000,empty=false)=>{
    check(typeof s==='string'&&s.length<=max);
    const result=s.toWellFormed().replace(/[\u0000-\u001f\ufffe\uffff]+/g,' ').trim();
    check(empty||result.length);return result;
  };
  const list=(a,max,min=1)=>{check(Array.isArray(a)&&a.length<=max&&a.length>=min);return a};
  const title=text(data.title,ext==='pptx'?105:220);
  if(ext==='xlsx'){
    const headers=list(data.headers,12).map(x=>text(x,80)),n=headers.length;
    const types=list(data.formats,n,n).map(x=>{check(['text','number','gbp','usd','eur','percent'].includes(x));return x});
    const rows=list(data.rows,200).map(row=>({cells:list(row.cells,n,n).map(x=>text(x,1200,true))}));
    const out={title,headers,formats:types,rows};grid(out);return out;
  }
  const subtitle=text(data.subtitle,ext==='pptx'?240:600,true);
  if(ext==='docx'){
    const sections=list(data.sections,30).map(s=>{
      const paragraphs=list(s.paragraphs,30,0).map(x=>text(x,8000));
      const bullets=list(s.bullets,30,0).map(x=>text(x,1800));
      check(paragraphs.length+bullets.length);
      return {heading:text(s.heading,250,true),paragraphs,bullets};
    });
    return {title,subtitle,sections};
  }
  const slides=list(data.slides,24).map(s=>({
    title:text(s.title,100),points:list(s.points,4).map(x=>text(x,175)),notes:text(s.notes,4000,true)
  }));
  return {title,subtitle,slides};
}
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const decl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const base='http://schemas.openxmlformats.org/',rel=base+'officeDocument/2006/relationships';
const rels=items=>'<Relationships xmlns="'+base+'package/2006/relationships">'+items.map(([type,file],i)=>
  `<Relationship Id="rId${i+1}" Type="${rel}/${type}" Target="${file}"/>`).join('')+'</Relationships>';
// Deterministic ZIP, no filesystem input or temporary extracted files.
// Browser-side, uncompressed Open XML. No text or filenames are uploaded.
function zip(entries){
  const local=[],central=[],encoder=new TextEncoder();
  let offset=0,idx=0,total=0;
  for(const [name,xml] of Object.entries(entries)){
    const label=encoder.encode(name),raw=encoder.encode(decl+xml);
    let crc=-1;
    for(const b of raw){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
    const h=new Uint8Array(30),view=new DataView(h.buffer);
    view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);
    view.setUint16(12,33,true);view.setUint32(14,~crc,true);
    view.setUint32(18,raw.length,true);view.setUint32(22,raw.length,true);view.setUint16(26,label.length,true);
    const c=new Uint8Array(46),record=new DataView(c.buffer);
    record.setUint32(0,0x02014b50,true);record.setUint16(4,20,true);c.set(h.subarray(4),6);record.setUint32(42,offset,true);
    local.push(h,label,raw);central.push(c,label);idx+=46+label.length;offset+=30+label.length+raw.length;total++;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);v.setUint16(8,total,true);v.setUint16(10,total,true);
  v.setUint32(12,idx,true);v.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:'application/zip'});
}
function pack(main,types,parts){
  const defs='<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>';
  const overrides=Object.entries(types).map(([name,type])=>`<Override PartName="/${name}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join('');
  return zip({'[Content_Types].xml':`<Types xmlns="${base}package/2006/content-types">${defs}${overrides}</Types>`,'_rels/.rels':rels([['officeDocument',main]]),...parts});
}
function word({title,subtitle,sections}){
  const ns=base+'wordprocessingml/2006/main';
  const style=(id,name,sz,color,bold,before,after,props='')=>`<w:style w:type="paragraph" w:styleId="${id}"${id==='Normal'?' w:default="1"':''}><w:name w:val="${name}"/>${id==='Normal'?'':'<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>'}<w:qFormat/><w:pPr>${bold?'<w:keepNext/>':''}<w:spacing w:before="${before}" w:after="${after}" w:line="290" w:lineRule="auto"/>${props}</w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${bold?'<w:b/>':''}<w:color w:val="${color}"/><w:sz w:val="${sz}"/><w:lang w:val="en-GB"/></w:rPr></w:style>`;
  const styles=[style('Normal','Normal',23,'21334A',false,0,145),style('Title','Title',54,'102742',true,0,190),
    style('Subtitle','Subtitle',27,'405B73',false,0,220),style('Heading1','heading 1',32,'006F78',true,235,86,'<w:outlineLvl w:val="0"/>'),
    style('ListBullet','List Bullet',23,'21334A',false,0,80)].join('');
  const p=(s,id='Normal')=>`<w:p><w:pPr><w:pStyle w:val="${id}"/>${id==='ListBullet'?'<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>':''}${id==='Title'?'<w:pBdr><w:bottom w:val="single" w:sz="14" w:space="6" w:color="0A919C"/></w:pBdr>':''}</w:pPr><w:r><w:t xml:space="preserve">${xml(s)}</w:t></w:r></w:p>`;
  const body=p(title,'Title')+(subtitle?p(subtitle,'Subtitle'):'')+sections.map(s=>(s.heading?p(s.heading,'Heading1'):'')+s.paragraphs.map(x=>p(x)).join('')+s.bullets.map(x=>p(x,'ListBullet')).join('')).join('');
  const sect='<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1320" w:right="1330" w:bottom="1320" w:left="1330" w:header="600" w:footer="700" w:gutter="0"/></w:sectPr>';
  return pack('word/document.xml',{'word/document.xml':'wordprocessingml.document.main','word/styles.xml':'wordprocessingml.styles','word/numbering.xml':'wordprocessingml.numbering','word/footer1.xml':'wordprocessingml.footer'},{
    'word/document.xml':`<w:document xmlns:w="${ns}" xmlns:r="${rel}"><w:body>${body}${sect}</w:body></w:document>`,
    'word/_rels/document.xml.rels':rels([['styles','styles.xml'],['numbering','numbering.xml'],['footer','footer1.xml']]),
    'word/styles.xml':`<w:styles xmlns:w="${ns}">${styles}</w:styles>`,
    'word/numbering.xml':`<w:numbering xmlns:w="${ns}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="400"/></w:tabs><w:ind w:left="400" w:hanging="330"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    'word/footer1.xml':`<w:ftr xmlns:w="${ns}"><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="6" w:color="CADBE4"/></w:pBdr><w:jc w:val="right"/></w:pPr><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>`
  });
}
function deckTheme(){
  const palette={dk1:'10213C',lt1:'FFFFFF',dk2:'172B44',lt2:'EFF6F7',accent1:'007974',accent2:'22DECB',accent3:'1665A9',accent4:'FFA771',accent5:'5C4FA2',accent6:'DD4A54',hlink:'00609C',folHlink:'714496'};
  const scheme=Object.entries(palette).map(([key,hex])=>`<a:${key}><a:srgbClr val="${hex}"/></a:${key}>`).join('');
  const font=id=>`<a:${id}Font><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:${id}Font>`;
  const fill='<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const lines=[9525,25400,38100].map(w=>`<a:ln w="${w}">${fill}<a:prstDash val="solid"/></a:ln>`).join('');
  return `<a:theme xmlns:a="${base}drawingml/2006/main" name="Tide"><a:themeElements><a:clrScheme name="Tide">${scheme}</a:clrScheme><a:fontScheme name="Calibri">${font('major')}${font('minor')}</a:fontScheme><a:fmtScheme name="Tide"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${lines}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}
function deck({title,subtitle,slides}){
  const ns=`xmlns:p="${base}presentationml/2006/main" xmlns:a="${base}drawingml/2006/main" xmlns:r="${rel}"`;
  const tree=content=>`<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${content}</p:spTree>`;
  const map='<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  const parts={},types={};
  function add(file,type,content,links=[]){
    parts['ppt/'+file]=content;
    types['ppt/'+file]=type==='theme'?type:'presentationml.'+type;
    if(links.length)parts['ppt/'+file.replace(/[^/]+$/,'_rels/$&.rels')]=rels(links);
  }
  add('theme/theme1.xml','theme',deckTheme());
  add('slideMasters/slideMaster1.xml','slideMaster',`<p:sldMaster ${ns}><p:cSld>${tree('')}</p:cSld>${map}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`,[['slideLayout','../slideLayouts/slideLayout1.xml'],['theme','../theme/theme1.xml']]);
  add('slideLayouts/slideLayout1.xml','slideLayout',`<p:sldLayout ${ns} type="blank" preserve="1"><p:cSld name="Blank">${tree('')}</p:cSld></p:sldLayout>`,[['slideMaster','../slideMasters/slideMaster1.xml']]);
  const placeholder=(type,id,x,y,w,h,content='')=>`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${type}"/><p:cNvSpPr/><p:nvPr><p:ph type="${type}" idx="${id}"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>${content}</p:sp>`;
  const notesTree=s=>tree(placeholder('sldImg',2,500000,530000,5858000,3295125)+placeholder('body',3,500000,4260000,5858000,4160000,`<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB" sz="1200"/><a:t>${xml(s)}</a:t></a:r></a:p></p:txBody>`));
  add('notesMasters/notesMaster1.xml','notesMaster',`<p:notesMaster ${ns}><p:cSld>${notesTree('')}</p:cSld>${map}<p:notesStyle/></p:notesMaster>`,[['theme','../theme/theme1.xml']]);
  const all=[{title,notes:''},...slides];
  const ids=all.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+3}"/>`).join('');
  add('presentation.xml','presentation.main',`<p:presentation ${ns}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${ids}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,[['slideMaster','slideMasters/slideMaster1.xml'],['notesMaster','notesMasters/notesMaster1.xml'],...all.map((_,i)=>['slide','slides/slide'+(i+1)+'.xml'])]);
  const solid=c=>`<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>`,emu=x=>Math.round(12700*x);
  const ink='0D203A',teal='006E6B',mint='4BEBDB',white='FFFFFF';
  all.forEach((s,i)=>{
    const n=i+1,cover=!i,dark=cover||i%3===0,bg=dark?ink:'F6F9FC',fg=dark?white:ink,accent=dark?mint:teal;
    let id=1,shapes='';
    function shape(key,x,y,w,h,fill,geometry='rect',text=''){
      shapes+=`<p:sp><p:nvSpPr><p:cNvPr id="${++id}" name="${key} ${id}"/><p:cNvSpPr${text?' txBox="1"':''}/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="${geometry}"><a:avLst/></a:prstGeom>${fill?solid(fill):'<a:noFill/>'}<a:ln><a:noFill/></a:ln></p:spPr>${text}</p:sp>`;
    }
    function label(key,text,x,y,w,h,size,color,bold=false,align='l'){
      const body=`<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="${align}"><a:buNone/></a:pPr><a:r><a:rPr lang="en-GB" sz="${size*100}" b="${bold?1:0}">${solid(color)}<a:latin typeface="Calibri"/></a:rPr><a:t>${xml(text)}</a:t></a:r></a:p></p:txBody>`;
      shape(key,x,y,w,h,null,'rect',body);
    }
    if(cover){
      for(const [r,c] of [[172,'143550'],[139,'18556A'],[110,'19818A'],[79,mint],[71,ink],[35,'16707A'],[24,mint]])
        shape('Orbit',771-r,270-r,2*r,2*r,c,'ellipse');
      shape('Rule',54,66,74,6,mint);
      const k=title.length;
      label('Title',title,54,97,527,219,k>82?32:k>58?38:k>33?44:52,white,true);
      if(subtitle)label('Subtitle',subtitle,56,334,514,122,subtitle.length>160?16:20,'B9D9E7');
    }else{
      shape('Accent',53,36,41,5,accent);
      label('Headline',s.title,51,52,857,87,s.title.length>73?27:s.title.length>47?30:36,fg,true);
      const count=s.points.length,step=Math.min(156,334/count),start=146+(334-step*count)/2;
      s.points.forEach((point,j)=>{
        const y=start+step*j;
        shape('Rule',54,y,851,.85,dark?'375670':'C2D5DF');
        label('Number',String(j+1).padStart(2,'0'),54,y+1,52,step-3,21,accent,true);
        const size=point.length>145?(count===4?16:19):point.length>105?18:count<3?24:21;
        label('Point',point,121,y+1,782,step-3,size,fg);
      });
    }
    shape('Progress',54,504,769,2,dark?'2B4862':'CFDFE7');
    shape('Progress fill',54,504,769*n/all.length,2,accent);
    label('Page',n+' / '+all.length,834,491,71,26,13,accent,true,'r');
    const links=[['slideLayout','../slideLayouts/slideLayout1.xml']];
    if(s.notes){
      links.push(['notesSlide','../notesSlides/notesSlide'+n+'.xml']);
      add('notesSlides/notesSlide'+n+'.xml','notesSlide',`<p:notes ${ns}><p:cSld>${notesTree(s.notes)}</p:cSld></p:notes>`,[['notesMaster','../notesMasters/notesMaster1.xml'],['slide','../slides/slide'+n+'.xml']]);
    }
    add('slides/slide'+n+'.xml','slide',`<p:sld ${ns}><p:cSld><p:bg><p:bgPr>${solid(bg)}<a:effectLst/></p:bgPr></p:bg>${tree(shapes)}</p:cSld></p:sld>`,links);
  });
  return pack('ppt/presentation.xml',types,parts);
}
// Compute cached numeric results while constructing a strictly bounded formula.
// Text fields always remain literal strings, even if they start with "=".
const col=i=>String.fromCharCode(65+i);
function grid({rows,formats}){
  const known=new Map();
  const get=ref=>{check(known.has(ref));return known.get(ref)};
  function calculate(f){
    if(/^[A-L]\d{1,3}$/.test(f))return get(f);
    const pair=f.match(/^([A-L]\d{1,3})([-+*/])([A-L]\d{1,3})$/);
    if(pair){
      const [,left,op,right]=pair,a=get(left),b=get(right);
      return op==='+'?a+b:op==='-'?a-b:op==='*'?a*b:a/b;
    }
    const sum=f.match(/^SUM\(([A-L])(\d{1,3}):\1(\d{1,3})\)$/);
    check(sum&&+sum[2]>=2&&+sum[3]>=+sum[2]);
    let total=0;
    for(let i=+sum[2];i<=+sum[3];i++)total+=get(sum[1]+i);
    return total;
  }
  return rows.map(({cells},i)=>cells.map((s,j)=>{
    const ref=col(j)+(i+2);
    if(formats[j]==='text')return {ref,text:s};
    if(!s){known.set(ref,0);return {ref,blank:true}}
    let value,formula;
    if(s.startsWith('=')){
      formula=s.slice(1).toUpperCase().replaceAll(' ','');
      value=calculate(formula);
    }else{
      const literal=s.replace(/^[£€$]/,'').replace(/,(?=\d{3}(?:,|\.|$))/g,'');
      check(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)%?$/.test(literal));
      value=literal.endsWith('%')?Number(literal.slice(0,-1))/100:Number(literal);
    }
    check(Number.isFinite(value)&&Math.abs(value)<1e100);
    known.set(ref,value);return {ref,value,formula};
  }));
}
function workbook(data){
  const ns=base+'spreadsheetml/2006/main',rows=grid(data),{headers,formats}=data;
  const colors=['0E2541','FFFFFF','EDF5F8','057471','D8F3EF'];
  const fonts=colors.slice(0,2).map((c,i)=>`<font>${i?'<b/>':''}<sz val="11"/><color rgb="FF${c}"/><name val="Calibri"/></font>`).join('');
  const fills=['none','gray125'].map(i=>`<fill><patternFill patternType="${i}"/></fill>`).join('')+colors.map(c=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('');
  const numbers=[0,4,164,165,166,10];
  const numFmts=['£','$','€'].map((c,i)=>`<numFmt numFmtId="${164+i}" formatCode="&quot;${c}&quot;#,##0.00;[Red](&quot;${c}&quot;#,##0.00)"/>`).join('');
  const xf=(fill,font,num)=>`<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`;
  const xfs=xf(0,0,0)+xf(2,1,0)+[3,4,6].map(fill=>numbers.map(num=>xf(fill,0,num)).join('')).join('');
  const styles=`<styleSheet xmlns="${ns}"><numFmts count="3">${numFmts}</numFmts><fonts count="2">${fonts}</fonts><fills count="7">${fills}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="20">${xfs}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const width=headers.map((h,j)=>Math.min(50,Math.max(17,Math.ceil(h.length*1.2)+4,...rows.map(r=>(r[j].text?.length||0)+5))));
  const cols=width.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('');
  const inline=(r,s,t)=>`<c r="${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(t.replace(/_x[0-9a-f]{4}_/gi,m=>'_x005F_'+m.slice(1)))}</t></is></c>`;
  const header=headers.map((h,i)=>inline(col(i)+'1',1,h)).join('');
  const rowXml=rows.map((row,i)=>{
    const cells=row.map(({ref,text,formula,value,blank},j)=>{
      const style=2+(formula?12:(i%2)*6)+['text','number','gbp','usd','eur','percent'].indexOf(formats[j]);
      if(text!==undefined)return inline(ref,style,text);
      return `<c r="${ref}" s="${style}">${blank?'':(formula?'<f>'+formula+'</f>':'')+'<v>'+value+'</v>'}</c>`;
    }).join('');
    const height=Math.min(406,Math.max(26,...row.map((v,j)=>Math.ceil((v.text||'').length/(width[j]*.84))*17+8)));
    return `<row r="${i+2}" ht="${height}" customHeight="1">${cells}</row>`;
  }).join('');
  const region='A1:'+col(headers.length-1)+(rows.length+1);
  const sheet=`<worksheet xmlns="${ns}"><dimension ref="${region}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="22"/><cols>${cols}</cols><sheetData><row r="1" ht="42" customHeight="1">${header}</row>${rowXml}</sheetData><autoFilter ref="${region}"/><pageMargins left="0.45" right="0.45" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const title=data.title.replace(/[\\/:?*\[\]']/g,' ').slice(0,31).toWellFormed().trim();
  const name=title&&!/^history$/i.test(title)?title:'Sheet 1';
  return pack('xl/workbook.xml',{'xl/workbook.xml':'spreadsheetml.sheet.main','xl/styles.xml':'spreadsheetml.styles','xl/worksheets/sheet1.xml':'spreadsheetml.worksheet'},{
    'xl/workbook.xml':`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="${xml(name)}" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels':rels([['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']]),
    'xl/styles.xml':styles,'xl/worksheets/sheet1.xml':sheet
  });
}
function render(ext,input){
  const data=clean(ext,input);
  return ({docx:word,pptx:deck,xlsx:workbook})[ext](data);
}
function suggestedName(title,ext){
  formatFor(ext);
  const stem=title.replace(/[<>:"/\\|?*.\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').slice(0,90).toWellFormed().trim();
  return (stem&&!/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)?stem:'J.A.R.V.I.S. file')+'.'+ext;
}
export {formatFor,clean,render,suggestedName};
