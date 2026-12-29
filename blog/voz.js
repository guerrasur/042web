'use strict';
// Reproductor de las notas de voz. Sin JavaScript quedan los controles del navegador.
const others='BroadcastChannel' in window?new BroadcastChannel('blog-voz'):null;
document.querySelectorAll('.voz').forEach(box=>{
 const audio=box.querySelector('audio'),button=box.querySelector('button'),wave=box.querySelector('.onda'),canvas=wave.firstElementChild,time=box.querySelector('output');
 const peaks=box.dataset.onda.split(',').map(Number),total=Number(box.dataset.duracion);
 const length=()=>Number.isFinite(audio.duration)&&audio.duration||total;
 const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
 let frame=0;
 function draw(){
  const w=wave.clientWidth,h=wave.clientHeight,scale=Math.min(3,devicePixelRatio||1);
  if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);}
  const c=canvas.getContext('2d'),count=Math.min(peaks.length,Math.floor(w/5)),step=w/count,done=audio.currentTime/length();
  c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,w,h);
  for(let i=0;i<count;i++){
   const part=peaks.slice(Math.floor(i*peaks.length/count),Math.max(Math.floor(i*peaks.length/count)+1,Math.floor((i+1)*peaks.length/count)));
   const size=Math.max(3,Math.max(...part)/100*h);
   c.fillStyle=(i+.5)/count<=done?'#fff':'rgb(255 255 255 / .42)';c.fillRect(i*step,(h-size)/2,3,size);
  }
  time.textContent=clock(audio.currentTime)+' / '+clock(length());
  wave.setAttribute('aria-valuemax',Math.round(length()));wave.setAttribute('aria-valuenow',Math.round(audio.currentTime));wave.setAttribute('aria-valuetext',clock(audio.currentTime));
 }
 function loop(){draw();frame=audio.paused?0:requestAnimationFrame(loop);}
 function state(){
  button.setAttribute('aria-label',audio.paused?'Escuchar':'Pausar');
  button.innerHTML=audio.paused?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l14-8z"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>';
  if(!frame)loop();
 }
 function seek(s){audio.currentTime=Math.max(0,Math.min(length()-.05,s));draw();}
 const point=e=>{const r=wave.getBoundingClientRect();seek((e.clientX-r.left)/r.width*length());};
 button.addEventListener('click',()=>{if(audio.paused)audio.play().catch(()=>{time.textContent='No se pudo reproducir';});else audio.pause();});
 wave.addEventListener('pointerdown',e=>{wave.setPointerCapture(e.pointerId);point(e);});
 wave.addEventListener('pointermove',e=>{if(wave.hasPointerCapture(e.pointerId))point(e);});
 wave.addEventListener('keydown',e=>{const d={ArrowRight:5,ArrowUp:5,ArrowLeft:-5,ArrowDown:-5}[e.key];if(d){e.preventDefault();seek(audio.currentTime+d);}});
 audio.addEventListener('play',()=>others?.postMessage('play'));
 others?.addEventListener('message',()=>audio.pause());
 for(const name of ['play','pause','ended'])audio.addEventListener(name,state);
 for(const name of ['seeked','loadedmetadata'])audio.addEventListener(name,draw);
 addEventListener('resize',draw);
 audio.controls=false;audio.hidden=true;button.hidden=wave.hidden=time.hidden=false;state();
});
