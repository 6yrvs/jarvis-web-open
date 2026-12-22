import http from 'node:http';
import {makeDB} from './d1.mjs';
const env={JARVIS_ACCOUNTS:makeDB(),JARVIS_PASSWORD:process.env.TEST_OWNER_PASSWORD||crypto.randomUUID()};
import fs from 'node:fs';
import app from '../public/_worker.js';
const arg=process.argv.indexOf('--port'),port=Number(arg>0?process.argv[arg+1]:process.env.PORT||4173);
export const server=http.createServer(async (req,res)=>{
 try{
   const host=req.headers.host;
   if(!['127.0.0.1:'+port,'localhost:'+port].includes(host)){res.writeHead(403);res.end();return}
   const origin='http://'+host;
   const url=new URL(req.url,origin),path=url.pathname==='/'?'index.html':url.pathname.slice(1);
   if(url.origin!==origin){res.writeHead(403);res.end();return}
   if(path.startsWith('api/')){
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const r=await app.fetch(new Request(url,{method:req.method,headers:req.headers,body:req.method==='POST'?Buffer.concat(chunks):undefined}),env);
      res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));return;
   }
   if(path.startsWith('_')||!/^([a-z0-9-]+\/)*[a-z0-9-]+\.(js|html|css|svg|ttf|txt)$/.test(path)||!fs.existsSync('public/'+path)){res.writeHead(404);res.end();return}
   const headers=Object.fromEntries(fs.readFileSync('public/_headers','utf8').trim().split('\n').slice(1).map(s=>{const a=s.indexOf(':');return [s.slice(0,a).trim(),s.slice(a+1).trim()]}));
   res.writeHead(200,{...headers,'Content-Type':{js:'text/javascript',html:'text/html',css:'text/css',svg:'image/svg+xml',ttf:'font/ttf',txt:'text/plain;charset=utf-8'}[path.split('.').pop()]});res.end(fs.readFileSync('public/'+path));
 }catch{res.writeHead(500);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('JARVIS is ready at http://127.0.0.1:'+port));
