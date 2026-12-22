import {readFileSync,writeFileSync,cpSync,rmSync,mkdirSync} from 'node:fs';
import {formatFor} from '../ui/office.js';
const specs=Object.fromEntries(['docx','pptx','xlsx'].map(k=>[k,formatFor(k)]));
rmSync('public',{recursive:true,force:true});mkdirSync('public');
cpSync('ui','public',{recursive:true});
const source=readFileSync('worker/index.js','utf8');
const guard=['private','members','shared','advisor'].map(name=>readFileSync('worker/'+name+'.inc','utf8')).join('\n');
// This URL is visible in the deployed UI. Never supply an access token here.
const sourceRepo=new URL(process.env.JARVIS_SOURCE_URL||'https://github.com/6yrvs/jarvis-web-open');
if(sourceRepo.protocol!=='https:'||sourceRepo.username||sourceRepo.password||sourceRepo.search||sourceRepo.hash)throw Error('Use a public HTTPS source URL without credentials, query or fragment.');
const page=readFileSync('ui/index.html','utf8').replaceAll('__SOURCE_URL__',()=>sourceRepo.href.replaceAll('&','&amp;').replaceAll('"','&quot;'));
writeFileSync('public/license.txt',readFileSync('LICENSE'));
const dashboard=page.slice(page.indexOf('<aside'),page.indexOf('</body>'));
if(!dashboard.includes('id="core"')||!dashboard.includes('id="panel"'))throw Error('Check dashboard template');
writeFileSync('public/index.html',page.replace(dashboard,''));
writeFileSync('public/_worker.js',source+'\n'+guard+'\nconst FILE_SPECS='+JSON.stringify(specs)+';\nconst DASHBOARD='+JSON.stringify(dashboard)+';\n');
writeFileSync('public/_routes.json',JSON.stringify({version:1,include:['/api/*'],exclude:[]}));
