'use strict';
(() => {
 const W=1080,H=1350,DURATION=40;
 const byId=id=>document.getElementById(id);
 const canvas=byId('recapCanvas');
 let ctx=canvas.getContext('2d',{alpha:false});
 const cardCache=new Map();
 let exportStories=null;
 function invalidateCards(){cardCache.clear();}
 const state={logo:null,stories:[],assets:new Map(),colours:new Map(),layout:'mosaic',motion:'fluid',order:'chronological',palette:'dark',density:24,fps:30,bitrate:16,grain:0.025,progress:0,densityPct:50,sizePct:100,spacingPct:100,assetPromises:new Map(),dataScope:'2026',dataLoading:null,playing:false,exporting:false,raf:0,last:0,seed:2026,yearText:'2026',formationStart:18,formationDuration:13};
 const slotMemo=new Map();
 const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const mod=(n,m)=>(n%m+m)%m;
 const logoSrc=document.querySelector('.poster-brand img')?.src || '';
 const paperColour=()=>state.palette==='dark'?(byId('bgColor')?.value||'#163a4d'):( {cream:'#eee7d8',red:'#8f251c',ocean:'#173b49'}[state.palette]||'#163a4d');
 function ink(colour){const hex=colour.replace('#','');const v=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return v[0]*.2126+v[1]*.7152+v[2]*.0722>.23?'#171717':'#fffaf1';}
 async function loadLogo(){if(!logoSrc)return;try{const img=new Image();img.crossOrigin='anonymous';img.src=logoSrc;await img.decode();state.logo=img;invalidateCards();renderAt(state.progress);}catch{state.logo=null;}}


 // Match each individual cover using the same saturation/lightness scoring used
 // by the main poster's "Match image palette" control.
 function colourFromCover(source){
  try {
   if(!source)return null;
   const probe=document.createElement('canvas');probe.width=32;probe.height=32;
   const c=probe.getContext('2d',{willReadFrequently:true});
   c.drawImage(source,0,0,32,32);
   const pixels=c.getImageData(0,0,32,32).data;
   let best=[22,58,77],score=-1;
   for(let i=0;i<pixels.length;i+=16){
    const rgb=[pixels[i],pixels[i+1],pixels[i+2]];
    const light=rgb.reduce((a,b)=>a+b,0)/3;
    const saturation=Math.max(...rgb)-Math.min(...rgb);
    const value=saturation-Math.abs(light-95)*.5;
    if(value>score){score=value;best=rgb;}
   }
   return '#'+best.map(v=>v.toString(16).padStart(2,'0')).join('');
  }catch{return null;}
 }
 function storyColour(story){
  return state.colours.get(story.id)||paperColour();
 }
 function hash(n){let x=(n+state.seed)|0;x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296;}
 function settings(){state.layout=byId('recapLayout').value;state.motion=byId('recapMotion').value;state.order=byId('recapOrder').value;state.palette=byId('recapPalette').value;state.density=Number(byId('recapCount').value);state.fps=Number(byId('recapFps').value);state.bitrate=Number(byId('recapBitrate').value);state.grain=Number(byId('recapGrain').value)/100;state.densityPct=Number(byId('recapDensity').value);state.sizePct=Number(byId('recapSize').value);state.spacingPct=Number(byId('recapSpacing').value);state.yearText=(byId('recapYearText').value||'2026').replace(/[^0-9A-Za-z ]/g,'').trim().toUpperCase().slice(0,8)||'2026';state.formationStart=Number(byId('recapFormStart').value);state.formationDuration=Number(byId('recapFormDuration').value);}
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
 function drawCardArtwork(story,x,y,w,h,angle=0,alpha=1,t=0,index=0){
  if(!story||w<14||h<18)return;
  const bg=storyColour(story),fg=ink(bg);
  // Design on a consistent proportional 4:5 grid instead of stacking variable
  // text blocks. Every card gets the same reserved space for its elements.
  const p=w*.065,innerW=w-2*p,r=w*.035;
  const headerY=h*.055,dividerY=h*.121;
  const dateY=h*.141,titleTop=h*.190;
  const titleBottom=h*.335,imageTop=h*.360,imageBottom=h*.768;
  const excerptTop=h*.797,excerptBottom=h*.937;
  ctx.save();
  ctx.translate(x+w/2,y+h/2);ctx.rotate(angle);ctx.translate(-w/2,-h/2);
  ctx.shadowColor='#0005';ctx.shadowBlur=Math.min(18,w*.08);ctx.shadowOffsetY=Math.min(10,w*.03);
  ctx.fillStyle=bg;roundRect(ctx,0,0,w,h,r);ctx.fill();ctx.shadowColor='transparent';
  ctx.save();roundRect(ctx,0,0,w,h,r);ctx.clip();
  ctx.fillStyle=fg;
  // Matched icon boxes on both sides, centred logo.
  const barW=w*.071,barH=Math.max(.65,w*.0066);
  ctx.fillRect(p,headerY-barW*.23,barW,barH);
  ctx.fillRect(p,headerY+barW*.23,barW,barH);
  const searchX=w-p-barW*.5,searchR=barW*.26;
  ctx.beginPath();ctx.lineWidth=Math.max(.7,w*.0066);ctx.strokeStyle=fg;ctx.lineCap='round';
  ctx.arc(searchX-searchR*.24,headerY-searchR*.18,searchR,0,Math.PI*2);
  ctx.moveTo(searchX+searchR*.25,headerY+searchR*.35);
  ctx.lineTo(searchX+searchR*.90,headerY+searchR*1.05);ctx.stroke();
  if(state.logo){
   const lw=state.logo.naturalWidth||state.logo.width,lh=state.logo.naturalHeight||state.logo.height;
   const scale=Math.min((w*.36)/lw,(h*.034)/lh);
   const logoW=lw*scale,logoH=lh*scale;
   ctx.save();if(fg==='#fffaf1')ctx.filter='invert(1)';
   ctx.drawImage(state.logo,(w-logoW)/2,headerY-logoH/2,logoW,logoH);ctx.restore();
  }else{
   ctx.font='700 '+(w*.041)+'px Inter,Arial,sans-serif';ctx.textBaseline='middle';ctx.textAlign='center';
   ctx.fillText('LAGOS MEET',w/2,headerY,w*.38);
  }
  ctx.globalAlpha=.18;ctx.fillRect(p,dividerY,innerW,Math.max(.5,w*.002));ctx.globalAlpha=1;
  const date=new Date(story.date.length===10?story.date+'T12:00:00+01:00':story.date);
  const dateString=Number.isNaN(date.getTime())?'':new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'Africa/Lagos'}).format(date);
  ctx.fillStyle=fg;ctx.textBaseline='top';ctx.textAlign='center';
  const dateSize=w*.037;
  ctx.font=dateSize+'px Editorial,Georgia,serif';
  ctx.fillText(dateString,w/2,dateY,innerW);
  // Fit the headline within its own zone, never letting it crowd the image.
  const titleHeight=titleBottom-titleTop;
  let titleSize=w*.055,titleRows=[];
  for(let attempt=0;attempt<18;attempt++){
   ctx.font=titleSize+'px Editorial,Georgia,serif';
   titleRows=lines(ctx,story.title,innerW,3);
   const words=String(story.title||'').trim().split(/\s+/).filter(Boolean).length;
   const visible=titleRows.join(' ').replace(/…/g,'').split(/\s+/).filter(Boolean).length;
   if(titleRows.length*titleSize*1.15<=titleHeight&&visible>=Math.min(words,5))break;
   titleSize*=.94;
  }
  const titleLine=titleSize*1.15;
  const startY=titleTop+(titleHeight-titleRows.length*titleLine)/2;
  ctx.font=titleSize+'px Editorial,Georgia,serif';
  titleRows.forEach((line,i)=>ctx.fillText(line,w/2,startY+i*titleLine,innerW));
  const imageH=imageBottom-imageTop;
  roundedImage(ctx,state.assets.get(story.id),p,imageTop,innerW,imageH,w*.022,1.006+Math.sin(t*.46+index)*.006);
  // One inset-free, image-width text column. The clip keeps the footer intact.
  const excerpt=story.excerpt?.trim()||'Read the full story on Lagos Meet.';
  if(excerpt){
   const available=excerptBottom-excerptTop;
   const bodySize=w*.036,lineHeight=bodySize*1.24;
   const maxLines=Math.max(1,Math.floor(available/lineHeight));
   ctx.save();ctx.beginPath();ctx.rect(p,excerptTop,innerW,available);ctx.clip();
   ctx.globalAlpha=.88;ctx.textAlign='left';ctx.textBaseline='top';ctx.fillStyle=fg;
   drawLines(ctx,excerpt,p,excerptTop,innerW,bodySize+'px Editorial,Georgia,serif',lineHeight,maxLines,fg);
   ctx.restore();
  }
  ctx.restore();ctx.restore();
 }
 // Paint each individual poster once at a crisp fixed resolution.
 // The scrolling timeline only transforms this immutable texture: no per-frame
 // text wrapping, font rasterization or changing image crops.
 function getCardArtwork(story){
  const cached=cardCache.get(story.id);
  if(cached){cardCache.delete(story.id);cardCache.set(story.id,cached);return cached;}
  const texture=document.createElement('canvas');
  texture.width=480;texture.height=600;
  const old=ctx;
  try{
   ctx=texture.getContext('2d',{alpha:true,desynchronized:false});
   drawCardArtwork(story,0,0,texture.width,texture.height,0,1,0,0);
  }finally{ctx=old;}
  cardCache.set(story.id,texture);
  // Prevent unlimited GPU/canvas memory use for full-year archives.
  if(cardCache.size>Math.max(120,Math.min(240,state.density)))cardCache.delete(cardCache.keys().next().value);
  return texture;
 }
 function card(story,x,y,w,h,angle=0,alpha=1,t=0,index=0){
  if(!story||w<14||h<18)return;
  const artwork=getCardArtwork(story);
  ctx.save();
  ctx.globalAlpha=alpha;
  ctx.translate(x+w/2,y+h/2);
  if(angle)ctx.rotate(angle);
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(artwork,-w/2,-h/2,w,h);
  ctx.restore();
 }
 function backdrop(){
  const colour=paperColour(),fg=ink(colour);
  const base=state.palette==='cream'?'#d7d0c3':state.palette==='red'?'#381a19':state.palette==='ocean'?'#0d2028':'#101416';
  ctx.fillStyle=base;ctx.fillRect(0,0,W,H);
  return {bg:base,fg,accent:colour};
 }
 function ordered(){
  const all=state.stories;
  if(state.order==='newest')return [...all].sort((a,b)=>b.date.localeCompare(a.date));
  if(state.order==='shuffle')return [...all].sort((a,b)=>hash(a.id.split('').reduce((n,c)=>n+c.charCodeAt(0),0))-hash(b.id.split('').reduce((n,c)=>n+c.charCodeAt(0),0)));
  return [...all].sort((a,b)=>a.date.localeCompare(b.date));
 }
 // Each card keeps its own story and stays opaque. The canvas positions shuffle
 // by smoothly interpolating between deterministic slot permutations.
 function sceneCount(list,mode){
  const cap=mode==='timeline'?8:mode==='archive'?Math.min(list.length,90):Math.min(list.length,72);
  return Math.max(1,Math.min(cap,Math.round(6+(state.densityPct/100)*(cap-6))));
 }
 function slot(i,count,mode,cycle){
  const cols=mode==='timeline'?2:Math.max(2,Math.ceil(Math.sqrt(count*.80)));
  const rows=Math.ceil(count/cols);
  const memoKey=count+':'+cycle;
  let order=slotMemo.get(memoKey);
  if(!order){
   const key=j=>hash((j+1)*131+cycle*907);
   order=Array.from({length:count},(_,j)=>j).sort((a,b)=>key(a)-key(b));
   slotMemo.set(memoKey,order);
   if(slotMemo.size>32)slotMemo.delete(slotMemo.keys().next().value);
  }
  const cell=order.indexOf(i),col=cell%cols,row=Math.floor(cell/cols);
  const sceneW=W-145,sceneH=H-290;
  const baseW=Math.min(sceneW/cols,sceneH/rows/1.25);
  const width=baseW*(state.sizePct/100),height=width*1.25;
  const spacing=state.spacingPct/100;
  const strideX=sceneW/cols*spacing,strideY=sceneH/rows*spacing;
  const clusterWidth=(cols-1)*strideX+width,clusterHeight=(rows-1)*strideY+height;
  return {x:(W-clusterWidth)/2+col*strideX,
          y:(H-clusterHeight)/2+row*strideY,
          w:width,h:height,
          angle:mode==='scatter'||mode==='archive'?(hash(i*61+cycle*17)-.5)*.12:0};
 }
 function shufflePlacement(i,count,t,mode){
  const period=state.motion==='gentle'?9:state.motion==='dramatic'?4.5:6;
  const cycle=Math.floor(t/period),progress=ease(mod(t,period)/period);
  const from=slot(i,count,mode,cycle),to=slot(i,count,mode,cycle+1);
  const drift=state.motion==='gentle'?3:state.motion==='dramatic'?12:6;
  const pulse=1+(state.motion==='gentle'?.12:state.motion==='dramatic'?.44:.26)*Math.pow(Math.sin(Math.PI*mod(t/period+i*.13,1)),2);
  const w=from.w*pulse,h=from.h*pulse;
  return {x:from.x+(to.x-from.x)*progress+Math.sin(t*.36+i*1.7)*drift-(w-from.w)/2,
          y:from.y+(to.y-from.y)*progress+Math.cos(t*.31+i*.8)*drift-(h-from.h)/2,
          w,h,angle:from.angle+(to.angle-from.angle)*progress};
 }
 // Only decoded covers appear in the film. Missing or failed media never creates a blank card.
 function renderableStories(){return exportStories||ordered().filter(story=>!!state.assets.get(story.id)).slice(0,state.density);}
 function sceneCards(t,mode){
  const list=renderableStories();
  if(!list.length)return;
  const count=sceneCount(list,mode);
  const orderedCards=list.slice(0,count);
  orderedCards.forEach((story,i)=>{
   const p=shufflePlacement(i,count,t,mode);
   card(story,p.x,p.y,p.w,p.h,p.angle,1,t,i);
  });
 }


 // The archive is one continuous field: every selected story keeps its identity
 // and scrolls through the 40-second film without swapping or fading.
 function archiveCards(t){
  const list=renderableStories();if(!list.length)return;
  const cols=Math.max(2,Math.ceil(2+state.densityPct/17));
  const areaWidth=W-140,baseWidth=areaWidth/cols;
  const cardWidth=baseWidth*state.sizePct/100;
  const cardHeight=cardWidth*1.25;
  const gapX=baseWidth*state.spacingPct/100,gapY=cardHeight*.28*state.spacingPct/100;
  const stepY=cardHeight+gapY;
  const rows=Math.ceil(list.length/cols);
  const totalHeight=rows*stepY;
  const camera=clamp(t/DURATION,0,1)*Math.max(0,totalHeight-(H-260));
  const left=(W-(cols-1)*gapX-cardWidth)/2;
  list.forEach((story,i)=>{
   const col=i%cols,row=Math.floor(i/cols),x=left+col*gapX;
   const y=130+row*stepY-camera;
   if(y+cardHeight<0||y>H)return;
   const pulse=1+.10*Math.pow(Math.sin(Math.PI*(t/7+i*.17)),2);
   const w=cardWidth*pulse,h=cardHeight*pulse;
   card(story,x-(w-cardWidth)/2,y-(h-cardHeight)/2,w,h,0,1,t,i);
  });
 }
 // The editorial cards themselves split and travel into a user-defined mask.
 // No hard wipe and no second composited photo-grid scene.
 let formationCache={key:'',points:[]};
 function formationPoints(){
  const word=state.yearText;
  if(formationCache.key===word)return formationCache.points;
  const m=document.createElement('canvas');m.width=980;m.height=515;
  const c=m.getContext('2d',{willReadFrequently:true});
  c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';
  c.font='900 386px Inter,Arial,sans-serif';c.fillText(word,490,257,950);
  const data=c.getImageData(0,0,980,515).data;
  const points=[],size=25;
  for(let y=0;y<515-size;y+=size)for(let x=0;x<980-size;x+=size){
   let hits=0;
   for(let dy=4;dy<size;dy+=6)for(let dx=4;dx<size;dx+=6){
    if(data[((y+dy)*980+x+dx)*4+3]>128)hits++;
   }
   if(hits>=4)points.push({x,y});
  }
  formationCache={key:word,points};return points;
 }
 function formationTile(cardStory,photoStory,x,y,w,h,blend){
  ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  if(blend<1){
   ctx.globalAlpha=1-blend;
   ctx.drawImage(getCardArtwork(cardStory),x,y,w,h);
  }
  if(blend>0){
   ctx.globalAlpha=blend;
   const image=state.assets.get(photoStory.id);
   if(image){
    const ratio=Math.max(w/image.width,h/image.height),dw=image.width*ratio,dh=image.height*ratio;
    ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
    ctx.drawImage(image,x+(w-dw)/2,y+(h-dh)/2,dw,dh);ctx.restore();
   }else{
    ctx.fillStyle=storyColour(photoStory);ctx.fillRect(x,y,w,h);
   }
  }
  ctx.restore();
 }
 function yearMosaic(t){
  const list=renderableStories();if(!list.length)return;
  const count=sceneCount(list,'grid'),originals=list.slice(0,count);
  const start=state.formationStart,duration=state.formationDuration;
  if(t<=start){sceneCards(t,'grid');return;}
  const progress=ease(clamp((t-start)/duration,0,1));
  const photoBlend=ease(clamp((progress-.53)/.47,0,1));
  const points=formationPoints();
  if(!points.length){sceneCards(t,'grid');return;}
  for(let i=0;i<points.length;i++){
   const originIndex=i%count,cardStory=originals[originIndex],photoStory=list[i%list.length];
   const source=shufflePlacement(originIndex,count,start,'grid');
   const point=points[i],tx=50+point.x,ty=420+point.y;
   const delay=i>=count?Math.min(.14,Math.floor(i/count)*.018):0;
   const move=ease(clamp((progress-delay)/(1-delay),0,1));
   const w=source.w+(24-source.w)*move,h=source.h+(24-source.h)*move;
   const x=source.x+(tx-source.x)*move,y=source.y+(ty-source.y)*move;
   const angle=source.angle*(1-move);
   ctx.save();ctx.translate(x+w/2,y+h/2);if(angle)ctx.rotate(angle);
   formationTile(cardStory,photoStory,-w/2,-h/2,w,h,photoBlend);ctx.restore();
  }
 }
 function frame(t){
  if(!state.exporting)settings();ctx.save();const {fg}=backdrop();
  if(state.stories.length){
   if(state.layout==='year'||state.layout==='mosaic')yearMosaic(t);
   else if(state.layout==='archive')archiveCards(t);
   else sceneCards(t,state.layout);
  }
  if(state.grain>0){
   ctx.globalAlpha=state.grain;ctx.fillStyle='#fff';
   for(let i=0;i<900;i++){ctx.fillRect(hash(i*31)*W,hash(i*73)*H,1.4,1.4);}
  }
  ctx.restore();
 }
 function renderAt(t){state.progress=clamp(t,0,DURATION);frame(state.progress);byId('recapScrub').value=state.progress;byId('recapClock').textContent=state.progress.toFixed(1)+' / 40.0s';}
 async function fetchStories(scope='2026'){
  if(state.dataLoading)return state.dataLoading;
  state.dataScope=scope;
  state.dataLoading=(async()=>{
   byId('recapExport').disabled=true;
   updateStatus(scope==='all'?'Loading the full published archive…':'Loading published 2026 stories…');
   let cursor='',all=[];
   do{
    const url='/.netlify/functions/articles'+(scope==='2026'?'?year=2026':'?archive=1')+(cursor?(scope==='2026'?'&':'&')+'cursor='+encodeURIComponent(cursor):'');
    const res=await fetch(url,{cache:'no-store'});
    if(!res.ok)throw Error('Story feed returned '+res.status);
    const data=await res.json();if(data.error)throw Error(data.error);
    all.push(...(data.articles||[]));
    cursor=data.nextCursor||'';
   }while(cursor);
   invalidateCards();
   state.stories=all.filter(a=>a.hasCover!==false&&a.image&&(scope==='all'||a.date.startsWith('2026'))).sort((a,b)=>a.date.localeCompare(b.date));
   if(!state.stories.length)throw Error('No eligible published stories found.');
   yearPosterCache=null;yearPosterKey='';
   renderAt(state.progress);
   await preload();
  })();
  try{await state.dataLoading;}
  finally{state.dataLoading=null;byId('recapExport').disabled=false;}
 }
 const timeout=(ms)=>AbortSignal.timeout(ms);
 async function prepareAsset(story){
  if(state.assets.has(story.id))return;
  const work=(async()=>{
   let error=null;
   for(let attempt=0;attempt<3;attempt++){
    try{
     const response=await fetch(story.image,{cache:'no-store',signal:timeout(24000)});
     if(!response.ok)throw Error('Cover HTTP '+response.status);
     const mime=(response.headers.get('content-type')||'').split(';')[0];
     const blob=await response.blob();
     if(mime.startsWith('video/')||blob.type.startsWith('video/')){
      const url=URL.createObjectURL(blob),video=document.createElement('video');
      video.muted=true;video.playsInline=true;video.preload='auto';
      try{
       await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Video decoding timed out')),12000);
        video.onloadeddata=()=>{clearTimeout(timer);resolve();};
        video.onerror=()=>{clearTimeout(timer);reject(Error('Video cover could not decode'));};
        video.src=url;video.load();
       });
       const factor=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
       const c=document.createElement('canvas');c.width=Math.max(1,Math.round(video.videoWidth*factor));c.height=Math.max(1,Math.round(video.videoHeight*factor));
       c.getContext('2d').drawImage(video,0,0,c.width,c.height);
       state.assets.set(story.id,c);state.colours.set(story.id,colourFromCover(c)||paperColour());cardCache.delete(story.id);
      }finally{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
     }else if(mime.startsWith('image/')||blob.type.startsWith('image/')){
      const bitmap=await createImageBitmap(blob);
      const factor=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
      const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*factor));c.height=Math.max(1,Math.round(bitmap.height*factor));
      c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
      state.assets.set(story.id,c);state.colours.set(story.id,colourFromCover(c)||paperColour());
     }else throw Error('Unsupported cover format '+mime);
     yearPosterCache=null;yearPosterKey='';
     return;
    }catch(e){error=e;if(attempt<2)await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));}
   }
   // Do not treat an unsuccessful cover as a permanent success; a later reload can retry.
   state.assets.set(story.id,null);
   state.colours.set(story.id,paperColour());cardCache.delete(story.id);
   story.coverError=error?.message||'Image unavailable';
  })();
  state.assetPromises.set(story.id,work);
  try{await work;}finally{state.assetPromises.delete(story.id);}
 }
 async function fetchExcerpt(story){
  if(story.excerpt?.trim())return;
  if(story.excerptPromise)return story.excerptPromise;
  story.excerptPromise=(async()=>{
   let error='';
   for(let attempt=0;attempt<3;attempt++){
    try{
     const res=await fetch('/.netlify/functions/excerpt?id='+encodeURIComponent(story.id),{signal:timeout(24000),cache:'no-store'});
     if(!res.ok)throw new Error('Excerpt HTTP '+res.status);
     const data=await res.json();
     if(typeof data.excerpt!=='string')throw new Error('Invalid excerpt payload');
     story.excerpt=data.excerpt.replace(/\s+/g,' ').trim();
     cardCache.delete(story.id);
     story.excerptError='';
     story.excerptSource=data.source||'';
     return;
    }catch(e){
     error=e.message||String(e);
     if(attempt<2)await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
    }
   }
   story.excerptError=error;
   cardCache.delete(story.id);
  })();
  try{await story.excerptPromise;}
  finally{story.excerptPromise=null;}
 }
 async function preload(){
  settings();
  const list=ordered().slice(0,state.density);
  let next=0,done=0;
  const worker=async()=>{
   while(next<list.length){
    const item=list[next++];
    const pending=state.assetPromises.get(item.id);
    await Promise.all([pending||(state.assets.has(item.id)&&state.assets.get(item.id)?Promise.resolve():prepareAsset(item)),fetchExcerpt(item)]);
    done++;
    if(done%4===0||done===list.length){
     const failed=list.slice(0,next).filter(s=>state.assets.get(s.id)===null).length;
     updateStatus('Prepared '+done+'/'+list.length+' stories'+(failed?' · '+failed+' skipped (no usable cover)':''));
     renderAt(state.progress);
     await new Promise(resolve=>setTimeout(resolve,0));
    }
   }
  };
  await Promise.all(Array.from({length:Math.min(6,list.length)},worker));
  const failed=list.filter(s=>!state.assets.get(s.id)).length;
  const withoutDescriptions=list.filter(s=>state.assets.get(s.id)&&!s.excerpt?.trim()).length;
  updateStatus('Ready · '+(list.length-failed)+' posters with covers'+(failed?' · '+failed+' skipped':'')+(withoutDescriptions?' · '+withoutDescriptions+' descriptions unavailable':'')+' · '+state.stories.length+' published stories');
  yearPosterCache=null;yearPosterKey='';renderAt(state.progress);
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
  state.exporting=true;byId('recapExport').disabled=true;
  let encoder=null,encodingError=null;
  try{
   if(state.dataLoading)await state.dataLoading;
   settings();
   const candidates=ordered().slice(0,state.density);
   if(!candidates.length)throw Error('Load stories first.');
   // Finish any pending cover requests before freezing the export timeline.
   const pending=candidates.map(story=>state.assetPromises.get(story.id)).filter(Boolean);
   if(pending.length)await Promise.allSettled(pending);
   const excerptsMissing=candidates.filter(story=>!story.excerpt?.trim());
   if(excerptsMissing.length){
    updateStatus('Recovering '+excerptsMissing.length+' story descriptions…');
    let cursor=0;
    await Promise.all(Array.from({length:Math.min(3,excerptsMissing.length)},async()=>{
     while(cursor<excerptsMissing.length)await fetchExcerpt(excerptsMissing[cursor++]);
    }));
   }
   await document.fonts.ready;
   const selected=renderableStories();
   if(!selected.length)throw Error('No stories with loadable cover images are available for this export.');
   const skipped=candidates.length-selected.length;
   if(skipped)updateStatus('Skipping '+skipped+' stories without loadable covers.');
   if(state.playing)play();
   // Do not let editing controls alter the scene while the encoder is active.
   const controls=[...document.querySelectorAll('#recapStudio select, #recapStudio input, #recapStudio button')];
   controls.forEach(control=>{if(control.id!=='recapExport')control.disabled=true;});
   // Freeze the exact stories and completed card artwork for the full timeline.
   exportStories=selected.slice();
   invalidateCards();
   updateStatus('Preparing stable poster textures…');
   for(let i=0;i<exportStories.length;i++){
    getCardArtwork(exportStories[i]);
    if(i%16===15)await new Promise(resolve=>setTimeout(resolve,0));
   }
   const fps=state.fps,total=DURATION*fps;
   const high={codec:'avc1.640028',width:W,height:H,bitrate:state.bitrate*1000000,framerate:fps,avc:{format:'avc'},latencyMode:'quality'};
   const baseline={...high,codec:'avc1.420028'};
   const config=(await VideoEncoder.isConfigSupported(high)).supported?high:baseline;
   if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('The browser cannot encode 1080×1350 H.264 with these settings.');
   const target=new Mp4Muxer.ArrayBufferTarget(),muxer=new Mp4Muxer.Muxer({target,video:{codec:'avc',width:W,height:H,frameRate:fps},fastStart:'in-memory'});
   encoder=new VideoEncoder({output:(chunk,metadata)=>{try{muxer.addVideoChunk(chunk,metadata);}catch(e){encodingError=e;}},error:e=>{encodingError=e;}});
   encoder.configure(config);
   setProgress(.001);
   for(let i=0;i<total;i++){
    if(encodingError)throw encodingError;
    frame(i/fps);
    const vf=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});
    try{encoder.encode(vf,{keyFrame:i%fps===0});}finally{vf.close();}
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
   const link=document.createElement('a');link.href=url;link.download='Lagos-Meet-'+(state.dataScope==='all'?'Archive':'2026')+'-Recap-'+state.layout+'.mp4';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
   updateStatus('Export complete · 1080×1350 · 40s MP4');
  }catch(error){updateStatus('Export failed: '+error.message);}
  finally{
   if(encoder&&encoder.state!=='closed')encoder.close();
   exportStories=null;
   document.querySelectorAll('#recapStudio select, #recapStudio input, #recapStudio button').forEach(control=>control.disabled=false);
   state.exporting=false;byId('recapExport').disabled=false;setProgress(0);renderAt(state.progress);
  }
 }
 function open(){
  byId('recapStudio').hidden=false;
  document.body.classList.add('recap-active');
  if(typeof closePreferences==='function')closePreferences();
  renderAt(state.progress);
  if(!state.stories.length)fetchStories(byId('recapSource').value).catch(e=>updateStatus(e.message));
 if(!state.logo)loadLogo();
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
 for(const id of ['recapMotion','recapOrder','recapPalette','recapFps','recapBitrate','recapGrain']){
  byId(id).addEventListener('change',()=>{if(id==='recapPalette')invalidateCards();renderAt(state.progress);});
 }
 byId('recapLayout').addEventListener('change',()=>{syncYearControls();renderAt(state.progress);});
 byId('recapSource').addEventListener('change',async()=>{
  // Opting into all editorials should mean the complete eligible archive by default.
  if(byId('recapSource').value==='all')byId('recapCount').value='9999';
  settings();
  try{await fetchStories(byId('recapSource').value);}catch(e){updateStatus(e.message);}
 });
 const yearControls=byId('recapYearControls');
 function syncYearControls(){yearControls.hidden=!['year','mosaic'].includes(byId('recapLayout').value);}
 syncYearControls();
 for(const id of ['recapYearText','recapFormStart','recapFormDuration']){
  byId(id).addEventListener(id==='recapYearText'?'input':'input',()=>{
   byId('recapFormStartValue').textContent=byId('recapFormStart').value+'s';
   byId('recapFormDurationValue').textContent=byId('recapFormDuration').value+'s';
   formationCache.key='';renderAt(state.progress);
  });
 }
 for(const [id,output] of [['recapDensity','recapDensityValue'],['recapSize','recapSizeValue'],['recapSpacing','recapSpacingValue']]){
  byId(id).addEventListener('input',()=>{
   byId(output).textContent=byId(id).value+'%';
   yearPosterCache=null;renderAt(state.progress);
  });
 }
 byId('recapCount').addEventListener('change',async()=>{
  settings();await preload();renderAt(state.progress);
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!byId('recapStudio').hidden)close();});
 // A font swap after initial load must not leave poster textures in mixed fonts.
 document.fonts.ready.then(()=>{if(!state.exporting){invalidateCards();renderAt(state.progress);}});
 renderAt(0);
})();
