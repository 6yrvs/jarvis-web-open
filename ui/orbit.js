(()=>{
 const wave=document.querySelector('#wave'),c=wave.getContext('2d'),core=document.querySelector('#core'),sky=document.querySelector('#sky');
 let motion=!matchMedia('(prefers-reduced-motion:reduce)').matches,visible=true,mode='idle',energy=0,w,h,frame,last=0;
 function size(){
   w=wave.clientWidth;h=wave.clientHeight;
   if(!w||!h)return;
   const d=Math.min(2,devicePixelRatio||1);
   const px=Math.floor(w*d),py=Math.floor(h*d);
   if(wave.width!==px)wave.width=px;
   if(wave.height!==py)wave.height=py;
   c.setTransform(d,0,0,d,w/2*d,h/2*d);draw();
 }
 function draw(time=0){
   if(!w||!h)return;
   const t=motion?time/1000:0,excited=mode!=='idle'&&motion,power=excited?Math.min(1,energy*1.6)+.32:0;
   c.clearRect(-w/2,-h/2,w,h);
   const start=core.offsetWidth*.349, end=w/2;
   const span=end-start;
   for(const dir of [1,-1]){
     c.save();c.scale(dir,1);
     const grad=c.createLinearGradient(start,0,end,0);
     for(const [at,col] of [[0,'#d7ffff'],[.08,'#59faff'],[.27,'#1dc6f1'],[.49,'#69ffff'],[.74,'#16cfd8aa'],[1,'#1589cb00']])grad.addColorStop(at,col);
     c.strokeStyle=grad;c.lineCap='round';
     for(let layer=0;layer<3;layer++){
       c.beginPath();c.globalAlpha=layer===0?.95:.32;
       for(let i=0;i<=span;i++){
         const x=i/span;
         const y=(Math.sin(x*28+t*1.95+layer*1.4)*Math.sin(Math.PI*x*2.35)*Math.max(0,1-x*2.4)*.07 + Math.sin(x*26-t*1.4+layer*2)*Math.exp(-Math.pow((x-.57)*8,2))*.025)*h*(1+power);
         c.lineTo(start+i,y);
       }
       c.lineWidth=layer===0?1.4:.75;c.shadowColor='#2bfaff';c.shadowBlur=layer===0?9:0;c.stroke();
     }
     const count=Math.max(10,Math.floor(span/6.1));
     const bars=new Path2D();
     for(let i=1;i<count;i++){
       const x=i/count;
       if(x<.16||x>.95)continue;
       const env=.92*Math.exp(-Math.pow((x-.435)*9,2))+.31*Math.exp(-Math.pow((x-.595)*14,2))+.135*Math.exp(-Math.pow((x-.715)*21,2));
       const v=.62+.16*Math.sin(i*2.5+t*2)+.22*Math.sin(i*.69-t*2.5);
       const a=h*(.005+.17*env*v)*(1+power*(.8+.25*Math.sin(t*13+i)));
       const z=start+span*x;
       bars.moveTo(z,-a);bars.lineTo(z,a);
     }
     c.lineWidth=Math.max(1.4,Math.min(span/107,2.4));c.shadowBlur=7;c.shadowColor='#00eaff';c.globalAlpha=.94;c.stroke(bars);
     c.lineWidth=.9;c.shadowBlur=0;c.globalAlpha=.83;c.stroke(bars);c.restore();
   }
 }
 function tick(ts){
   if(ts-last>(mode==='idle'?85:37)){last=ts;draw(ts)}
   frame=requestAnimationFrame(tick);
 }
 function update(){
   if(frame!==undefined)cancelAnimationFrame(frame);
   frame=undefined;
   const on=motion&&visible&&!document.hidden;
   document.body.classList.toggle('still',!on);
   if(visible&&!document.hidden)size();
   if(on)frame=requestAnimationFrame(tick);
 }
 window.orbit={
   motion(v){motion=v;update()},
   active(v){mode=v;document.body.dataset.phase=v;update()},
   show(flag){visible=flag;update()},
   level(v){energy=v;core.style.setProperty('--gain',String(motion?v:0))}
 };
 const stars=document.createElement('canvas');sky.append(stars);
 let skyWidth=0,skyHeight=0;
 function dots(){
   if(document.hidden||!innerWidth||!innerHeight)return;
   if(skyWidth===innerWidth&&skyHeight===innerHeight)return;
   skyWidth=innerWidth;skyHeight=innerHeight;
   let seed=15179;
   const next=()=>((seed=(seed*16807)%2147483647)/2147483647);
   // A soft background only needs a 1080p buffer, even on very large screens.
   const scale=Math.min(1,Math.sqrt(2073600/(innerWidth*innerHeight)));
   stars.width=Math.max(1,Math.floor(innerWidth*scale));
   stars.height=Math.max(1,Math.floor(innerHeight*scale));
   const ctx=stars.getContext('2d');
   ctx.setTransform(stars.width/innerWidth,0,0,stars.height/innerHeight,0,0);
   for(let i=0;i<Math.min(720,innerWidth*innerHeight/2850);i++){
      const x=next()*innerWidth,y=next()*innerHeight,r=next()**4*.95+.21;
      ctx.globalAlpha=next()*.48+.1;ctx.fillStyle='#71ddff';ctx.beginPath();ctx.arc(x,y,r,0,6.29);ctx.fill();
   }
 }
 addEventListener('resize',dots);dots();new ResizeObserver(size).observe(wave);
 document.addEventListener('visibilitychange',()=>{dots();update()});update();
})();
