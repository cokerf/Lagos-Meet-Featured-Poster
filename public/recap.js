'use strict';
(() => {
 const W=1080,H=1350,DURATION=40;
 const byId=id=>document.getElementById(id);
 const canvas=byId('recapCanvas'),ctx=canvas.getContext('2d',{alpha:false});
 const state={stories:[],assets:new Map(),layout:'mosaic',motion:'fluid',order:'chronological',palette:'dark',density:24,fps:30,bitrate:8,grain:0.025,progress:0,playing:false,exporting:false,raf:0,last:0,seed:2026};
 const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const mod=(n,m)=>(n%m+m)%m;
 function hash(n){let x=(n+state.seed)|0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296;}
 function settings(){state.layout=byId('recapLayout').value;state.motion=byId('recapMotion').value;state.order=byId('recapOrder').value;state.palette=byId('recapPalette').value;state.density=Number(byId('recapCount').value);state.fps=Number(byId('recapFps').value);state.bitrate=Number(byId('recapBitrate').value);state.grain=Number(byId('recapGrain').value)/100;}
 function updateStatus(value){byId('recapStatus').textContent=value;}
 function setProgress(value){byId('recapProgress').value=value;byId('recapProgress').hidden=value<=0;}
 function roundRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}
 function roundedImage(c,img,x,y,w,h,r,scale=1){
   c.save();roundRect(c,x,y,w,h,r);c.clip();
   if(img?.naturalWidth||img?.width){
    const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
    const ratio=Math.max(w/iw,h/ih)*scale,dw=iw*ratio,dh=ih*ratio;
    c.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
   }else{c.fillStyle='#35434b';c.fillRect(x,y,w,h);}
   c.restore();
 }
 function lines(c,text,maxWidth,maxLines){
   const words=String(text||'').trim().split(/\s+/).filter(Boolean),rows=[];let line='';
   for(const word of words){
    const next=line?line+' '+word:word;
    if(c.measureText(next).width>maxWidth&&line){rows.push(line);line=word;if(rows.length>=maxLines)break;}else line=next;
   }
   if(line&&rows.length<maxLines)rows.push(line);
   if(rows.join(' ').length<words.join(' ').length&&rows.length){let last=rows.length-1;while(rows[last].length&&c.measureText(rows[last]+'…').width>maxWidth)rows[last]=rows[last].slice(0,-1);rows[last]+='…';}
   return rows;
 }
 function drawLines(c,text,x,y,width,font,lineHeight,count,color){
  c.font=font;c.fillStyle=color;c.textBaseline='top';
  const parts=lines(c,text,width,count);
  parts.forEach((line,i)=>c.fillText(line,x,y+i*lineHeight));
  return parts.length*lineHeight;
 }
 function card(story,x,y,w,h,angle=0,alpha=1,t=0,index=0){
  if(w<18||h<18||alpha<=0)return;
  ctx.save();ctx.globalAlpha=clamp(alpha,0,1);
  ctx.translate(x+w/2,y+h/2);ctx.rotate(angle);ctx.translate(-w/2,-h/2);
  ctx.shadowColor='#0006';ctx.shadowBlur=24;ctx.shadowOffsetY=14;
  ctx.fillStyle='#f6f2e9';roundRect(ctx,0,0,w,h,Math.min(18,w*.05));ctx.fill();ctx.shadowColor='transparent';
  ctx.save();roundRect(ctx,0,0,w,h,Math.min(18,w*.05));ctx.clip();
  let p=Math.max(6,Math.min(22,w*.045));
  const micro=w<135||h<145;
  const compact=w<240||h<285;
  const imageHeight=micro?h:compact?h*.57:h*.54;
  roundedImage(ctx,state.assets.get(story.id),0,0,w,imageHeight,0,1.018+(state.motion==='dramatic'?.055:.02)*Math.sin(t*.55+index));
  if(!micro){
   ctx.fillStyle='#f6f2e9';ctx.fillRect(0,imageHeight,w,h-imageHeight);
   let yy=imageHeight+p*.8;
   const titleSize=compact?Math.max(15,w*.091):Math.min(35,w*.065);
   yy+=drawLines(ctx,story.title,p,yy,w-2*p,'600 '+titleSize+'px Inter,Arial,sans-serif',titleSize*1.15,compact?2:3,'#161716')+p*.5;
   const nameSize=compact?Math.max(12,w*.055):Math.min(21,w*.045);
   yy+=drawLines(ctx,story.creator||'Lagos Meet',p,yy,w-2*p,'600 '+nameSize+'px Inter,Arial,sans-serif',nameSize*1.2,2,'#8b382e')+p*.5;
   if(yy<h-20){
    const bodySize=compact?Math.max(10,Math.min(12,w*.047)):Math.min(18,Math.max(14,w*.033));
    drawLines(ctx,story.excerpt||'',p,yy,w-2*p,'400 '+bodySize+'px Editorial,Georgia,serif',bodySize*1.33,Math.max(1,Math.floor((h-yy-p)/bodySize/1.33)),'#55534e');
   }
  }
  ctx.restore();ctx.restore();
 }
 function backdrop(t){
  const palettes={dark:['#161a1c','#edebdf','#c4563d'],cream:['#eee7d8','#1e2222','#bf422f'],red:['#8f251c','#fff0dd','#242222'],ocean:['#173b49','#fff1df','#e5a07e']};
  const [bg,fg,accent]=palettes[state.palette]||palettes.dark;
  ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
  ctx.fillStyle=fg;ctx.textAlign='left';ctx.textBaseline='alphabetic';
  ctx.font='600 28px Inter,Arial,sans-serif';ctx.fillText('LAGOS MEET',62,78);
  ctx.font='500 20px Inter,Arial,sans-serif';ctx.textAlign='right';ctx.fillText('CREATIVE STORIES / 2026',W-62,76);ctx.textAlign='left';
  ctx.fillStyle=accent;ctx.fillRect(62,100,W-124,3);
  return {bg,fg,accent};
 }
 function titles(t,color){
  ctx.fillStyle=color;ctx.font='500 16px Inter,Arial,sans-serif';ctx.fillText('A YEAR OF CREATIVE WORK',62,H-68);
  ctx.textAlign='right';ctx.fillText('2026  /  LAGOS MEET',W-62,H-68);ctx.textAlign='left';
 }
 function ordered(){
  const all=state.stories;
  if(state.order==='newest')return [...all].sort((a,b)=>b.date.localeCompare(a.date));
  if(state.order==='shuffle')return [...all].sort((a,b)=>hash(a.id.length+a.title.length)-hash(b.id.length+b.title.length));
  return [...all].sort((a,b)=>a.date.localeCompare(b.date));
 }
 function sceneCards(t,mode,opacity=1){
  const list=ordered().slice(0,state.density);if(!list.length)return;
  const scene=Math.floor(t/6),phase=mod(t,6)/6;
  const fadeIn=ease(phase/.18),fadeOut=ease((1-phase)/.17);
  const fade=fadeIn*fadeOut*opacity;
  const drift=state.motion==='gentle'?8:state.motion==='dramatic'?55:25;
  if(mode==='timeline'){
   const count=3;
   for(let j=0;j<count;j++){
    const index=mod(scene*count+j,list.length),story=list[index],w=j===0?660:324,h=j===0?900:420;
    const x=j===0?70:735,y=j===0?185:190+(j-1)*444;
    const dx=(phase-.5)*drift*2*(j%2?-1:1);
    card(story,x+dx,y,w,h,0,fade,t,index);
   }
  }else if(mode==='grid'){
   const count=9,columns=3,w=290,h=340;
   for(let j=0;j<count;j++){
    const idx=mod(scene*count+j,list.length),col=j%columns,row=Math.floor(j/columns);
    const x=70+col*323+Math.sin(phase*2*Math.PI+j)*drift*.45;
    const y=145+row*355+Math.cos(phase*2*Math.PI+j)*drift*.45;
    card(list[idx],x,y,w,h,0,fade,t,idx);
   }
  }else{
   const count=7;
   for(let j=0;j<count;j++){
    const idx=mod(scene*count+j,list.length),hero=j===0;
    const w=hero?565:250+(j%2)*75,h=hero?780:365+(j%3)*36;
    const x=hero?240:30+((j*283+scene*47)%760),y=hero?260:140+((j*173+scene*31)%710);
    const angle=(hash(j*37+scene)-.5)*(mode==='scatter'?.24:.12);
    const dx=Math.sin(t*.44+j*2)*drift,dy=Math.cos(t*.35+j)*drift;
    card(list[idx],x+dx,y+dy,w,h,angle,fade,t,idx);
   }
  }
 }
 // Derive actual inside-digit positions from a canvas occupancy mask.
 let mask=null;
 function yearMask(){
  if(mask)return mask;
  const m=document.createElement('canvas');m.width=540;m.height=350;
  const c=m.getContext('2d');c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';
  c.font='900 240px Inter,Arial,sans-serif';c.fillText('2026',270,173,532);
  mask=c.getImageData(0,0,540,350).data;return mask;
 }
 function yearMosaic(t,alpha=1){
  const list=ordered().slice(0,state.density);if(!list.length)return;
  const data=yearMask(),cols=23,rows=15,cell=40;
  const points=[];
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
   const xx=(col+.5)/cols*540,yy=(row+.5)/rows*350,idx=(Math.floor(yy)*540+Math.floor(xx))*4;
   if(data[idx+3]>120)points.push([col,row]);
  }
  const startX=78,startY=390,scale=1,tt=ease(clamp((t-23)/10,0,1));
  for(let k=0;k<points.length;k++){
   const [col,row]=points[k],story=list[k%list.length],x=startX+col*cell,y=startY+row*cell;
   const scatteredX=55+hash(k*17)*930,scatteredY=150+hash(k*19)*940;
   const px=scatteredX+(x-scatteredX)*tt,py=scatteredY+(y-scatteredY)*tt;
   card(story,px,py,cell-3,cell-3,0,alpha*(.35+.65*ease((t-20-k*.013)/3)),t,k);
  }
  if(t>27){
   ctx.save();ctx.globalAlpha=ease((t-27)/5)*.16;
   ctx.fillStyle='#fff';ctx.font='900 242px Inter,Arial,sans-serif';ctx.textAlign='center';ctx.fillText('2026',W/2,710,960);ctx.restore();
  }
 }
 function frame(t){
  settings();ctx.save();const {fg,accent}=backdrop(t);
  if(!state.stories.length){
   ctx.fillStyle=fg;ctx.textAlign='center';ctx.font='500 39px Editorial,Georgia,serif';
   ctx.fillText('Loading the stories of 2026…',W/2,H/2);ctx.textAlign='left';
  }else if(state.layout==='year'){
   if(t<26)sceneCards(t,'grid',1-ease((t-22)/4));
   if(t>=22)yearMosaic(t,ease((t-22)/4));
  }else if(state.layout==='mosaic'){
   if(t<26)sceneCards(t,'scatter',1-ease((t-22)/4));
   if(t>=22)yearMosaic(t,ease((t-22)/4));
  }else if(state.layout==='timeline')sceneCards(t,'timeline');
  else if(state.layout==='grid')sceneCards(t,'grid');
  else sceneCards(t,'scatter');
  // A restrained closing sequence, always visible in the final four seconds.
  if(t>36){
   const alpha=ease((t-36)/2);
   ctx.fillStyle='rgba(16,19,20,'+(alpha*.93)+')';ctx.fillRect(0,0,W,H);
   ctx.globalAlpha=alpha;ctx.textAlign='center';
   ctx.fillStyle='#f5f1e6';ctx.font='700 124px Inter,Arial,sans-serif';ctx.fillText('2026',W/2,655);
   ctx.font='500 43px Editorial,Georgia,serif';ctx.fillText('A year of creative work',W/2,733);
   ctx.font='600 25px Inter,Arial,sans-serif';ctx.fillText('LAGOS MEET',W/2,795);ctx.globalAlpha=1;ctx.textAlign='left';
  }
  titles(t,fg);
  if(state.grain>0){
   // Coherent, low-cost grain pattern; no random flicker between export frames.
   ctx.globalAlpha=state.grain;ctx.fillStyle='#fff';
   for(let i=0;i<900;i++){const x=hash(i*31)*W,y=hash(i*73)*H;ctx.fillRect(x,y,1.4,1.4);}
  }
  ctx.restore();
 }
 function renderAt(t){state.progress=clamp(t,0,DURATION);frame(state.progress);byId('recapScrub').value=state.progress;byId('recapClock').textContent=state.progress.toFixed(1)+' / 40.0s';}
 async function fetchStories(){
  updateStatus('Fetching published 2026 stories…');
  let cursor='',all=[];
  do{
   const url='/.netlify/functions/articles?year=2026'+(cursor?'&cursor='+encodeURIComponent(cursor):'');
   const res=await fetch(url,{cache:'no-store'});const data=await res.json();
   if(!res.ok)throw Error(data.error||'Unable to fetch 2026 stories');
   all.push(...data.articles);cursor=data.nextCursor||'';
  }while(cursor);
  state.stories=all.filter(a=>a.date.startsWith('2026')).sort((a,b)=>a.date.localeCompare(b.date));
  if(!state.stories.length)throw Error('No published stories dated 2026 were returned.');
  updateStatus(state.stories.length+' published 2026 stories · preparing covers and excerpts');
  await preload();
  renderAt(0);
 }
 async function prepareAsset(story){
  try{
   const response=await fetch(story.image,{cache:'no-store'});
   if(!response.ok)throw Error('Cover unavailable');
   const blob=await response.blob();
   if(blob.type.startsWith('video/')){
    const url=URL.createObjectURL(blob),video=document.createElement('video');
    video.muted=true;video.playsInline=true;video.preload='auto';
    try{
     await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(Error('Video decode failed'));video.src=url;video.load();});
     const c=document.createElement('canvas');const factor=Math.min(1,900/Math.max(video.videoWidth,video.videoHeight));c.width=Math.max(1,Math.round(video.videoWidth*factor));c.height=Math.max(1,Math.round(video.videoHeight*factor));
     c.getContext('2d').drawImage(video,0,0,c.width,c.height);state.assets.set(story.id,c);
    }finally{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
   }else if(blob.type.startsWith('image/')){
    const bitmap=await createImageBitmap(blob);const factor=Math.min(1,900/Math.max(bitmap.width,bitmap.height));const scaled=document.createElement('canvas');scaled.width=Math.max(1,Math.round(bitmap.width*factor));scaled.height=Math.max(1,Math.round(bitmap.height*factor));scaled.getContext('2d').drawImage(bitmap,0,0,scaled.width,scaled.height);bitmap.close();state.assets.set(story.id,scaled);
   }
  }catch(error){state.assets.set(story.id,null);}
 }
 async function fetchExcerpt(story){
  if(story.excerpt)return;
  try{
   const r=await fetch('/.netlify/functions/excerpt?id='+encodeURIComponent(story.id));
   if(r.ok)story.excerpt=(await r.json()).excerpt||'';
  }catch{}
 }
 async function preload(){
  const list=ordered().slice(0,state.density);
  let next=0,done=0;
  const worker=async()=>{
   while(next<list.length){
    const item=list[next++];
    await Promise.all([state.assets.has(item.id)?Promise.resolve():prepareAsset(item),fetchExcerpt(item)]);
    done++;updateStatus('Prepared '+done+' / '+list.length+' covers and stories');
   }
  };
  await Promise.all(Array.from({length:Math.min(4,list.length)},worker));
  updateStatus('Ready · '+state.stories.length+' stories from 2026');
 }
 function play(){
  if(state.playing){state.playing=false;cancelAnimationFrame(state.raf);byId('recapPlay').textContent='Play';return;}
  state.playing=true;byId('recapPlay').textContent='Pause';state.last=performance.now();
  const tick=now=>{
   if(!state.playing)return;
   const dt=Math.min(.1,(now-state.last)/1000);state.last=now;
   let next=state.progress+dt;if(next>=DURATION)next=0;
   renderAt(next);state.raf=requestAnimationFrame(tick);
  };state.raf=requestAnimationFrame(tick);
 }
 async function exportVideo(){
  if(state.exporting)return;
  if(!window.VideoEncoder||!window.VideoFrame||!window.Mp4Muxer){updateStatus('Use current Chrome or Edge: WebCodecs and MP4 muxer are required.');return;}
  const selected=ordered().slice(0,state.density);
  if(!selected.length){updateStatus('Load 2026 stories first.');return;}
  const missing=selected.filter(s=>!state.assets.has(s.id));
  if(missing.length){updateStatus('Preparing remaining covers…');await preload();}
  if(state.playing)play();
  state.exporting=true;byId('recapExport').disabled=true;
  let encoder=null,encodingError=null;
  try{
   const fps=state.fps,total=DURATION*fps,config={codec:'avc1.420028',width:W,height:H,bitrate:state.bitrate*1000000,framerate:fps,avc:{format:'avc'}};
   if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('The browser cannot encode 1080×1350 H.264 with these settings.');
   const target=new Mp4Muxer.ArrayBufferTarget(),muxer=new Mp4Muxer.Muxer({target,video:{codec:'avc',width:W,height:H,frameRate:fps},fastStart:'in-memory'});
   encoder=new VideoEncoder({output:(chunk,metadata)=>{try{muxer.addVideoChunk(chunk,metadata);}catch(e){encodingError=e;}},error:e=>{encodingError=e;}});
   encoder.configure(config);
   setProgress(.001);
   for(let i=0;i<total;i++){
    if(encodingError)throw encodingError;
    frame(i/fps);
    const vf=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});
    try{encoder.encode(vf,{keyFrame:i%(fps*2)===0});}finally{vf.close();}
    if(i%15===14||i===total-1){
     await encoder.flush();
     setProgress((i+1)/total);
     updateStatus('Rendering 40-second MP4 · '+Math.round((i+1)/total*100)+'%');
     await new Promise(resolve=>setTimeout(resolve,0));
    }
   }
   await encoder.flush();
   if(encodingError)throw encodingError;
   muxer.finalize();
   const url=URL.createObjectURL(new Blob([target.buffer],{type:'video/mp4'}));
   const link=document.createElement('a');link.href=url;link.download='Lagos-Meet-2026-Recap-'+state.layout+'.mp4';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
   updateStatus('Export complete · 1080×1350 · 40s MP4');
  }catch(error){updateStatus('Export failed: '+error.message);}
  finally{
   if(encoder&&encoder.state!=='closed')encoder.close();
   state.exporting=false;byId('recapExport').disabled=false;setProgress(0);renderAt(state.progress);
  }
 }
 function open(){
  byId('recapStudio').hidden=false;
  document.body.classList.add('recap-active');
  if(typeof closePreferences==='function')closePreferences();
  renderAt(state.progress);
  if(!state.stories.length)fetchStories().catch(e=>updateStatus(e.message));
 }
 function close(){
  if(state.exporting)return;
  if(state.playing)play();
  byId('recapStudio').hidden=true;document.body.classList.remove('recap-active');
 }
 byId('openRecap').addEventListener('click',open);
 byId('closeRecap').addEventListener('click',close);
 byId('recapPlay').addEventListener('click',play);
 byId('recapExport').addEventListener('click',exportVideo);
 byId('recapScrub').addEventListener('input',e=>{if(state.playing)play();renderAt(Number(e.target.value));});
 for(const id of ['recapLayout','recapMotion','recapOrder','recapPalette','recapFps','recapBitrate','recapGrain']){
  byId(id).addEventListener('change',()=>renderAt(state.progress));
 }
 byId('recapCount').addEventListener('change',async()=>{
  settings();await preload();renderAt(state.progress);
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!byId('recapStudio').hidden)close();});
 renderAt(0);
})();
