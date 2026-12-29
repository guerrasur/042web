'use strict';
// Reproductores de las notas de voz: el chico de la lista (.voz) y el grabador de cada nota (.grabador).
// Sin JavaScript quedan los controles del navegador. Nada se descarga hasta que alguien toca play.
const ICON=new URL('../android-chrome-512x512.png',document.currentScript.src).href;
const others='BroadcastChannel' in window?new BroadcastChannel('blog-voz'):null;
document.querySelectorAll('.voz').forEach(box=>{
 const audio=box.querySelector('audio'),button=box.querySelector('.play'),wave=box.querySelector('.onda'),canvas=wave.querySelector('canvas'),time=box.querySelector('.ahora');
 const live=box.querySelector('.viva canvas'),range=box.querySelector('input'),look=getComputedStyle(box);
 const color=name=>look.getPropertyValue(name).trim();
 const peaks=box.dataset.onda.split(',').map(Number),total=Number(box.dataset.duracion);
 const length=()=>Number.isFinite(audio.duration)&&audio.duration||total;
 const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
 const say=text=>{time.textContent=text;};
 let frame=0,message='';
 function prepare(target){
  const w=target.clientWidth,h=target.clientHeight,scale=Math.min(3,devicePixelRatio||1);
  if(target.width!==Math.round(w*scale)||target.height!==Math.round(h*scale)){target.width=Math.round(w*scale);target.height=Math.round(h*scale);}
  const c=target.getContext('2d');c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,w,h);return [c,w,h];
 }
 function draw(){
  const [c,w,h]=prepare(canvas),count=Math.min(peaks.length,Math.floor(w/5)),step=w/count,done=audio.currentTime/length();
  for(let i=0;i<count;i++){
   const from=Math.floor(i*peaks.length/count),part=peaks.slice(from,Math.max(from+1,Math.floor((i+1)*peaks.length/count)));
   const size=Math.max(3,Math.max(...part)/100*h);
   c.fillStyle=color((i+.5)/count<=done?'--sonado':'--falta');c.fillRect(i*step+1,(h-size)/2,3,size);
  }
  if(range){
   c.fillStyle=color('--sonado');c.fillRect(Math.min(w-2,done*w),0,2,h);
   if(document.activeElement!==range||!range.dataset.moving)range.value=audio.currentTime;
   range.max=length();box.style.setProperty('--parte',done);range.setAttribute('aria-valuetext',clock(audio.currentTime));
   box.querySelector('.total').textContent=clock(length());
  }else{wave.setAttribute('aria-valuemax',Math.round(length()));wave.setAttribute('aria-valuenow',Math.round(audio.currentTime));wave.setAttribute('aria-valuetext',clock(audio.currentTime));}
  say(message||(range?clock(audio.currentTime):clock(audio.currentTime)+' / '+clock(length())));
 }
 // Onda en vivo: viva.bin trae 12 dibujos de la voz por segundo. Se funden uno en otro sin frenarse nunca
 // y detrás queda un rastro tenue, como en la pantalla de un osciloscopio.
 // Se evita Web Audio porque en el iPhone cortaría la nota al bloquear la pantalla.
 const POINTS=40,RATE=12,still=matchMedia('(prefers-reduced-motion:reduce)');
 let shapes=null,asked=false,level=0,last=0,moment=0;
 function loadShapes(){
  if(!live||asked)return;asked=true;
  fetch(box.dataset.viva).then(r=>{if(!r.ok)throw new Error(r.status);return r.arrayBuffer();}).then(b=>{shapes=new Int8Array(b);}).catch(()=>{asked=false;});
 }
 function drawLive(now){
  if(!live)return;
  const [c,w,h]=prepare(live),goal=shapes&&!audio.paused&&!still.matches?1:0,elapsed=Math.min(100,now-last);last=now;
  level+=(goal-level)*Math.min(1,elapsed/180);if(Math.abs(goal-level)<.004)level=goal;
  // El reloj del audio avanza a saltitos: acá corre parejo y se corrige de a poco
  if(!audio.paused)moment+=elapsed/1000*audio.playbackRate;
  const gap=audio.currentTime-moment;moment+=audio.paused||Math.abs(gap)>.3?gap:gap*Math.min(1,elapsed/400);
  const trace=(time,layers)=>{
   const place=Math.max(0,time*RATE),n=Math.floor(place),turn=(place-n)*Math.PI/2,from=Math.cos(turn),to=Math.sin(turn),x=i=>i*w/(POINTS-1);
   const y=i=>{
    if(!level)return h/2;
    const value=shapes?((shapes[n*POINTS+i]||0)*from+(shapes[(n+1)*POINTS+i]||0)*to)/180:0,tremble=.005*(Math.sin(i*1.1+time*5)+Math.sin(i*1.9-time*7));
    return h/2-Math.max(-.95,Math.min(.95,value+tremble))*level*Math.min(1,Math.min(i,POINTS-1-i)/3)*h/2;
   };
   c.beginPath();c.moveTo(0,y(0));
   for(let i=1;i<POINTS-1;i++)c.quadraticCurveTo(x(i),y(i),(x(i)+x(i+1))/2,(y(i)+y(i+1))/2);
   c.lineTo(w,y(POINTS-1));
   for(const [size,ink] of layers){c.lineWidth=w*size;c.strokeStyle=ink;c.stroke();}
  };
  c.lineJoin=c.lineCap='round';
  if(level){trace(moment-.13,[[.0058,'rgb(255 125 30 / .12)']]);trace(moment-.065,[[.0058,'rgb(255 125 30 / .24)']]);}
  // Brillo de fósforo: el mismo trazo, del más ancho y tenue al más fino
  trace(moment,[[.024,'rgb(250 110 20 / .12)'],[.011,'rgb(255 125 30 / .36)'],[.0052,'#ffb169']]);
 }
 function loop(now=performance.now()){draw();drawLive(now);frame=audio.paused&&!level?0:requestAnimationFrame(loop);}
 function state(){
  button.setAttribute('aria-label',audio.paused?'Escuchar':'Pausar');
  button.innerHTML=audio.paused?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l14-8z"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>';
  if(!frame)loop();
 }
 // Si el servidor no manda el audio por partes no se puede adelantar, y el iPhone ni lo reproduce: ahí se baja entero.
 let whole=false,wanted=0;
 async function download(at,resume){
  if(whole)return;whole=true;message='…';draw();
  try{
   const response=await fetch(audio.src);if(!response.ok)throw new Error(response.status);
   audio.src=URL.createObjectURL(await response.blob());audio.currentTime=wanted=at;message='';if(resume)await audio.play();
  }catch{whole=false;message='No se pudo reproducir';}
  draw();
 }
 const fixed=()=>audio.readyState>0&&!(audio.seekable.length&&audio.seekable.end(audio.seekable.length-1)>1);
 function seek(s){wanted=Math.max(0,Math.min(length()-.05,s));if(fixed())download(wanted,!audio.paused);else{audio.currentTime=wanted;if(!frame)loop();}}
 audio.addEventListener('playing',()=>{message='';if(wanted>1&&audio.currentTime<1&&fixed())download(wanted,true);});
 audio.addEventListener('error',()=>download(wanted,true));
 button.addEventListener('click',()=>{if(audio.paused){loadShapes();audio.play().catch(()=>{});}else audio.pause();});
 const point=e=>{const r=wave.getBoundingClientRect();seek((e.clientX-r.left)/r.width*length());};
 wave.addEventListener('pointerdown',e=>{wave.setPointerCapture(e.pointerId);point(e);});
 wave.addEventListener('pointermove',e=>{if(wave.hasPointerCapture(e.pointerId))point(e);});
 if(range){
  range.addEventListener('input',()=>{range.dataset.moving='1';seek(Number(range.value));});
  range.addEventListener('change',()=>{delete range.dataset.moving;});
  box.querySelectorAll('[data-salto]').forEach(b=>b.addEventListener('click',()=>seek(audio.currentTime+Number(b.dataset.salto))));
 }else wave.addEventListener('keydown',e=>{const d={ArrowRight:5,ArrowUp:5,ArrowLeft:-5,ArrowDown:-5}[e.key];if(d){e.preventDefault();seek(audio.currentTime+d);}});
 // Sigue sonando con la pantalla bloqueada o en otra aplicación, con sus datos y controles en la pantalla de bloqueo.
 const session=navigator.mediaSession,near=box.closest('article,main')||document;
 function place(){
  if(!session?.setPositionState)return;
  try{session.setPositionState({duration:length(),position:Math.min(audio.currentTime,length()),playbackRate:audio.playbackRate});}catch{}
 }
 audio.addEventListener('play',()=>{
  try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
  if(!session||!window.MediaMetadata)return;
  session.metadata=new MediaMetadata({title:near.querySelector('h1,h2').textContent,artist:'Lucio',album:near.querySelector('.serie')?.textContent||'El rinconcito de Lucio',artwork:[{src:ICON,sizes:'512x512',type:'image/png'}]});
  const actions={play:()=>audio.play().catch(()=>{}),pause:()=>audio.pause(),seekbackward:d=>seek(audio.currentTime-(d.seekOffset||5)),seekforward:d=>seek(audio.currentTime+(d.seekOffset||5)),seekto:d=>seek(d.seekTime)};
  for(const name in actions)try{session.setActionHandler(name,actions[name]);}catch{}
  session.playbackState='playing';place();
 });
 audio.addEventListener('pause',()=>{if(session)session.playbackState='paused';place();});
 for(const name of ['seeked','loadedmetadata','ratechange'])audio.addEventListener(name,()=>{if(!audio.paused)place();});
 audio.addEventListener('play',()=>others?.postMessage('play'));
 others?.addEventListener('message',()=>audio.pause());
 for(const name of ['play','pause','ended'])audio.addEventListener(name,state);
 for(const name of ['seeked','loadedmetadata'])audio.addEventListener(name,()=>{if(!frame)loop();});
 new ResizeObserver(()=>{if(!frame)loop();}).observe(box);
 document.fonts?.ready.then(()=>{if(!frame)loop();});
 audio.controls=false;audio.hidden=true;box.querySelectorAll('[data-js]').forEach(e=>{e.hidden=false;});state();
});
