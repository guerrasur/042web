'use strict';
// Notas de voz: el globo de la lista (.voz), el grabador de cada nota (.grabador) y la miniatura al pie.
// Los tres manejan el mismo audio, que vive fuera del contenido de la página. Al pasar de una parte del blog
// a otra se cambia solo el contenido, así la nota sigue sonando.
// Sin JavaScript quedan los controles del navegador. Nada se descarga hasta que alguien toca play.
(()=>{
const ROOT=new URL('../',document.currentScript.src).href,ICON=ROOT+'android-chrome-512x512.png';
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const PLAY='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l14-8z"/></svg>',PAUSE='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>';
const EVENTS=['play','pause','ended','seeked','loadedmetadata','aviso'];

// Los videos de YouTube se cargan recién al tocarlos. Suena una sola cosa por vez: video o nota.
const stopVideos=()=>document.querySelectorAll('.video iframe').forEach(f=>f.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":[]}','*'));
document.addEventListener('click',e=>{
 const link=e.target.closest?.('a.video');
 if(!link||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 e.preventDefault();stopVideos();host.active?.audio.pause();
 const box=document.createElement('div'),frame=document.createElement('iframe');
 box.className='video';frame.title=link.getAttribute('aria-label').replace('Ver el video: ','');frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';
 frame.src='https://www.youtube-nocookie.com/embed/'+link.dataset.video+'?autoplay=1&playsinline=1&rel=0&enablejsapi=1';
 box.append(frame);link.replaceWith(box);frame.focus();
});

// Los audios. En el tríptico las columnas usan los de la ventana principal.
function createHost(){
 const sounds=new Map(),shelf=document.createElement('div'),others='BroadcastChannel' in window?new BroadcastChannel('blog-voz'):null;
 shelf.id='sonidos';shelf.hidden=true;document.documentElement.append(shelf);
 const host={active:null,players:new Set(),update(){},shown:()=>false,sound};
 others?.addEventListener('message',()=>{for(const s of sounds.values())s.audio.pause();});
 function sound(url,info){
  if(sounds.has(url))return sounds.get(url);
  const audio=document.createElement('audio'),key='voz '+url,s={url,info,audio,message:'',shapes:null};
  audio.preload='none';audio.src=url;shelf.append(audio);sounds.set(url,s);
  // Punto desde donde seguir mientras el audio todavía no se cargó
  let start=0,whole=false,wanted=0,asked=false;
  try{start=Number(sessionStorage.getItem(key))||0;}catch{}
  s.length=()=>Number.isFinite(audio.duration)&&audio.duration||info.length;
  s.now=()=>audio.readyState?audio.currentTime:start;
  s.keep=()=>{const at=s.now();try{if(at>1&&at<s.length()-2)sessionStorage.setItem(key,at.toFixed(1));else sessionStorage.removeItem(key);}catch{}};
  const tell=text=>{s.message=text;audio.dispatchEvent(new Event('aviso'));};
  // Si el servidor no manda el audio por partes no se puede adelantar, y el iPhone ni lo reproduce: ahí se baja entero.
  const fixed=()=>audio.readyState>0&&!(audio.seekable.length&&audio.seekable.end(audio.seekable.length-1)>1);
  async function download(at,resume){
   if(whole)return;whole=true;tell('…');
   try{
    const response=await fetch(url);if(!response.ok)throw new Error(response.status);
    start=wanted=at;audio.src=URL.createObjectURL(await response.blob());tell('');if(resume)await audio.play();else audio.load();
   }catch{whole=false;tell('No se pudo reproducir');}
  }
  s.seek=at=>{
   wanted=Math.max(0,Math.min(s.length()-.05,at));
   if(!audio.readyState){start=wanted;audio.dispatchEvent(new Event('aviso'));}
   else if(fixed())download(wanted,!audio.paused);
   else{audio.currentTime=wanted;audio.dispatchEvent(new Event('aviso'));}
  };
  // viva.bin trae el dibujo de la onda en vivo de esta nota
  function loadShapes(){
   if(asked)return;asked=true;
   fetch(new URL('viva.bin',url)).then(r=>{if(!r.ok)throw new Error(r.status);return r.arrayBuffer();}).then(b=>{s.shapes=new Int8Array(b);}).catch(()=>{asked=false;});
  }
  s.play=()=>{loadShapes();return audio.play().catch(()=>{});};
  s.toggle=()=>{if(audio.paused)s.play();else audio.pause();};
  audio.addEventListener('loadedmetadata',()=>{if(start>0){wanted=start;start=0;audio.currentTime=wanted;}});
  audio.addEventListener('playing',()=>{if(s.message)tell('');if(wanted>1&&audio.currentTime<1&&fixed())download(wanted,true);});
  audio.addEventListener('error',()=>download(wanted||start,true));
  // Sigue sonando con la pantalla bloqueada o en otra aplicación, con sus datos y controles en la pantalla de bloqueo.
  const session=navigator.mediaSession;
  function place(){
   if(!session?.setPositionState||host.active!==s)return;
   try{session.setPositionState({duration:s.length(),position:Math.min(s.now(),s.length()),playbackRate:audio.playbackRate});}catch{}
  }
  audio.addEventListener('play',()=>{
   for(const other of sounds.values())if(other!==s)other.audio.pause();
   stopVideos();
   others?.postMessage('play');host.active=s;host.update();
   try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
   if(!session||!window.MediaMetadata)return;
   session.metadata=new MediaMetadata({title:info.title,artist:'Lucio',album:info.serie||'El rinconcito de Lucio',artwork:[{src:ICON,sizes:'512x512',type:'image/png'}]});
   const actions={play:()=>s.play(),pause:()=>audio.pause(),seekbackward:d=>s.seek(s.now()-(d.seekOffset||5)),seekforward:d=>s.seek(s.now()+(d.seekOffset||5)),seekto:d=>s.seek(d.seekTime)};
   for(const name in actions)try{session.setActionHandler(name,actions[name]);}catch{}
   session.playbackState='playing';place();
  });
  audio.addEventListener('pause',()=>{if(session&&host.active===s)session.playbackState='paused';place();s.keep();host.update();});
  audio.addEventListener('ended',()=>{s.keep();if(host.active===s)host.active=null;host.update();});
  for(const name of ['seeked','loadedmetadata','ratechange'])audio.addEventListener(name,()=>{if(!audio.paused)place();});
  return s;
 }
 addEventListener('pagehide',()=>{for(const s of sounds.values())s.keep();});
 return host;
}
let host=null;
try{if(self!==top)host=top.Voz||null;}catch{}
host||=window.Voz=createHost();

function prepare(target){
 const w=target.clientWidth,h=target.clientHeight,scale=Math.min(3,devicePixelRatio||1);
 if(target.width!==Math.round(w*scale)||target.height!==Math.round(h*scale)){target.width=Math.round(w*scale);target.height=Math.round(h*scale);}
 const c=target.getContext('2d');c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,w,h);return [c,w,h];
}
// Onda en vivo: viva.bin trae 12 dibujos de la voz por segundo. Se funden uno en otro sin frenarse nunca
// y detrás queda un rastro tenue, como en la pantalla de un osciloscopio.
// Se evita Web Audio porque en el iPhone cortaría la nota al bloquear la pantalla.
const POINTS=40,RATE=12,still=matchMedia('(prefers-reduced-motion:reduce)');
function scope(canvas,sound,thick=1,tall=1){
 const audio=sound.audio;let level=0,last=0,moment=0;
 return now=>{
  const [c,w,h]=prepare(canvas),shapes=sound.shapes,goal=shapes&&!audio.paused&&!still.matches?1:0,elapsed=Math.min(100,Math.max(0,now-last));last=now;
  level+=(goal-level)*Math.min(1,elapsed/180);if(Math.abs(goal-level)<.004)level=goal;
  // El reloj del audio avanza a saltitos: acá corre parejo y se corrige de a poco
  if(!audio.paused)moment+=elapsed/1000*audio.playbackRate;
  const gap=sound.now()-moment;moment+=audio.paused||Math.abs(gap)>.3?gap:gap*Math.min(1,elapsed/400);
  const trace=(time,layers)=>{
   const place=Math.max(0,time*RATE),n=Math.floor(place),turn=(place-n)*Math.PI/2,from=Math.cos(turn),to=Math.sin(turn),x=i=>i*w/(POINTS-1);
   const y=i=>{
    if(!level)return h/2;
    const value=shapes?((shapes[n*POINTS+i]||0)*from+(shapes[(n+1)*POINTS+i]||0)*to)/180*tall:0,tremble=.005*(Math.sin(i*1.1+time*5)+Math.sin(i*1.9-time*7));
    return h/2-Math.max(-.95,Math.min(.95,value+tremble))*level*Math.min(1,Math.min(i,POINTS-1-i)/3)*h/2;
   };
   c.beginPath();c.moveTo(0,y(0));
   for(let i=1;i<POINTS-1;i++)c.quadraticCurveTo(x(i),y(i),(x(i)+x(i+1))/2,(y(i)+y(i+1))/2);
   c.lineTo(w,y(POINTS-1));
   for(const [size,ink] of layers){c.lineWidth=w*size*thick;c.strokeStyle=ink;c.stroke();}
  };
  c.lineJoin=c.lineCap='round';
  if(level){trace(moment-.13,[[.0058,'rgb(255 125 30 / .12)']]);trace(moment-.065,[[.0058,'rgb(255 125 30 / .24)']]);}
  // Brillo de fósforo: el mismo trazo, del más ancho y tenue al más fino
  trace(moment,[[.024,'rgb(250 110 20 / .12)'],[.011,'rgb(255 125 30 / .36)'],[.0052,'#ffb169']]);
  return level>0;
 };
}
// Redibuja mientras suena y cada vez que algo cambia
function animate(audio,draw,signal){
 let frame=0;
 const loop=(now=performance.now())=>{const moving=draw(now);frame=signal.aborted||audio.paused&&!moving?0:requestAnimationFrame(loop);};
 const wake=()=>{if(!frame&&!signal.aborted)loop();};
 for(const name of EVENTS)audio.addEventListener(name,wake,{signal});
 signal.addEventListener('abort',()=>cancelAnimationFrame(frame));
 return wake;
}
function face(button,audio){
 if(button.dataset.suena===String(!audio.paused))return;
 button.dataset.suena=String(!audio.paused);button.setAttribute('aria-label',audio.paused?'Escuchar':'Pausar');button.innerHTML=audio.paused?PLAY:PAUSE;
}

function mount(box){
 const own=new AbortController(),signal=own.signal,tag=box.querySelector('audio'),near=box.closest('article,main')||document;
 const sound=host.sound(new URL(tag.getAttribute('src'),document.baseURI).href,{title:near.querySelector('h1,h2').textContent,serie:near.querySelector('.serie')?.textContent||'',length:Number(box.dataset.duracion)});
 tag.remove();
 const audio=sound.audio,length=sound.length,seek=sound.seek,button=box.querySelector('.play'),wave=box.querySelector('.onda'),canvas=wave.querySelector('canvas'),time=box.querySelector('.ahora');
 const live=box.querySelector('.viva canvas'),range=box.querySelector('input'),look=getComputedStyle(box),drawLive=live&&scope(live,sound);
 const color=name=>look.getPropertyValue(name).trim(),peaks=box.dataset.onda.split(',').map(Number);
 const wake=animate(audio,now=>{
  const [c,w,h]=prepare(canvas),count=Math.min(peaks.length,Math.floor(w/5)),step=w/count,at=sound.now(),done=at/length();
  for(let i=0;i<count;i++){
   const from=Math.floor(i*peaks.length/count),part=peaks.slice(from,Math.max(from+1,Math.floor((i+1)*peaks.length/count)));
   const size=Math.max(3,Math.max(...part)/100*h);
   c.fillStyle=color((i+.5)/count<=done?'--sonado':'--falta');c.fillRect(i*step+1,(h-size)/2,3,size);
  }
  if(range){
   c.fillStyle=color('--sonado');c.fillRect(Math.min(w-2,done*w),0,2,h);
   range.max=length();if(document.activeElement!==range||!range.dataset.moving)range.value=at;
   box.style.setProperty('--parte',done);range.setAttribute('aria-valuetext',clock(at));
   box.querySelector('.total').textContent=clock(length());
  }else{wave.setAttribute('aria-valuemax',Math.round(length()));wave.setAttribute('aria-valuenow',Math.round(at));wave.setAttribute('aria-valuetext',clock(at));}
  time.textContent=sound.message||(range?clock(at):clock(at)+' / '+clock(length()));
  face(button,audio);
  return drawLive?drawLive(now):false;
 },signal);
 button.addEventListener('click',()=>{if(audio.paused&&!host.shown())sound.fromList=!range;sound.toggle();});
 const point=e=>{const r=wave.getBoundingClientRect();seek((e.clientX-r.left)/r.width*length());};
 wave.addEventListener('pointerdown',e=>{wave.setPointerCapture(e.pointerId);point(e);});
 wave.addEventListener('pointermove',e=>{if(wave.hasPointerCapture(e.pointerId))point(e);});
 if(range){
  range.addEventListener('input',()=>{range.dataset.moving='1';seek(Number(range.value));});
  range.addEventListener('change',()=>{delete range.dataset.moving;});
  box.querySelectorAll('[data-salto]').forEach(b=>b.addEventListener('click',()=>seek(sound.now()+Number(b.dataset.salto))));
 }else wave.addEventListener('keydown',e=>{const d={ArrowRight:5,ArrowUp:5,ArrowLeft:-5,ArrowDown:-5}[e.key];if(d){e.preventDefault();seek(sound.now()+d);}});
 // La miniatura no hace falta con el grabador en la página, ni con el globo a la vista si la nota se puso desde ahí
 const player={sound,page:document,big:!!range,seen:true,stop(){own.abort();host.players.delete(player);}};
 host.players.add(player);
 if(!range){const watch=new IntersectionObserver(([entry])=>{player.seen=entry.isIntersecting;host.update();},{threshold:.4});watch.observe(box);signal.addEventListener('abort',()=>watch.disconnect());}
 const sizes=new ResizeObserver(wake);sizes.observe(box);signal.addEventListener('abort',()=>sizes.disconnect());
 document.fonts?.ready.then(wake);
 box.querySelectorAll('[data-js]').forEach(e=>{e.hidden=false;});wake();host.update();
 return player;
}
let mounted=[];
const mountAll=()=>{mounted=[...document.querySelectorAll('.voz')].map(mount);};

// La foto se abre aparte mientras suena una nota, para no cortarla
document.addEventListener('click',e=>{const photo=e.target.closest?.('a.foto');if(photo)photo.target=host.active&&!host.active.audio.paused?'_blank':'';});

if(self===top){
 // Miniatura al pie
 let mini=null,sounding=null,stopMini=null;
 function build(){
  const css=document.createElement('link');css.rel='stylesheet';css.href=ROOT+'blog/miniatura.css';css.dataset.queda='';document.head.append(css);
  mini=document.createElement('section');mini.id='miniatura';mini.hidden=true;mini.setAttribute('aria-label','Nota de voz');
  mini.innerHTML='<button class="play" type="button"></button><a></a><div class="linea"><output></output><canvas aria-hidden="true"></canvas><span></span></div><button class="cerrar" type="button" aria-label="Cerrar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>';
  mini.querySelector('.play').addEventListener('click',()=>sounding?.toggle());
  mini.querySelector('.cerrar').addEventListener('click',()=>{const s=sounding;host.active=null;s.audio.pause();s.keep();host.update();});
  document.documentElement.append(mini);
 }
 const shown=host.shown=()=>!!mini&&!mini.hidden;
 host.update=()=>{
  for(const player of [...host.players])if(!player.page.defaultView)player.stop();
  const s=host.active,covered=[...host.players].some(p=>p.sound===s&&p.seen&&(p.big||s.fromList));
  const show=!!s&&!covered&&(shown()&&sounding===s||!s.audio.paused);
  if(show&&!mini)build();
  if(!mini)return;
  if(show&&sounding!==s||!show&&sounding){
   stopMini?.abort();stopMini=null;sounding=null;
   if(show){
    sounding=s;stopMini=new AbortController();
    const link=mini.querySelector('a'),now=mini.querySelector('output'),total=mini.querySelector('span'),button=mini.querySelector('.play');
    link.textContent=s.info.title;link.href=new URL('.',s.url).href;
    mini.hidden=false;
    const drawLive=scope(mini.querySelector('canvas'),s,1.35,1.5);
    animate(s.audio,time=>{now.textContent=s.message||clock(s.now());total.textContent=clock(s.length());face(button,s.audio);return drawLive(time);},stopMini.signal)();
   }
  }
  mini.hidden=!show;document.documentElement.classList.toggle('con-miniatura',show);
 };

 // Pasar de una parte del blog a otra sin recargar
 const spots=(()=>{try{return JSON.parse(sessionStorage.getItem('voz lugares'))||{};}catch{return {};}})();
 const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
 let id=history.state?.id||newId(),turn=0,path=location.pathname;
 const inside=url=>url.origin===location.origin&&url.pathname.endsWith('/')&&['blog/','escuchados2026/'].some(folder=>url.href.startsWith(ROOT+folder));
 function scrollTo(y){
  // Escuchados arma su lista después: se espera a que la página tenga el largo que tenía
  const until=performance.now()+2500,mine=turn;let moved=false;
  addEventListener('touchstart',()=>{moved=true;},{once:true,passive:true});addEventListener('wheel',()=>{moved=true;},{once:true,passive:true});
  (function aim(){
   if(moved||mine!==turn)return;
   window.scrollTo(0,y);
   if(y&&Math.abs(window.scrollY-y)>2&&performance.now()<until)requestAnimationFrame(aim);
  })();
 }
 function style(href){
  return new Promise(done=>{const link=document.createElement('link');link.rel='stylesheet';link.media='print';link.href=link.dataset.url=href;link.onload=link.onerror=()=>done(link);document.head.append(link);});
 }
 async function go(href,push){
  const mine=++turn,url=new URL(href,location.href);
  try{
   const response=await fetch(url);
   if(!response.ok||new URL(response.url).pathname!==url.pathname)throw new Error(response.status);
   const next=new DOMParser().parseFromString(await response.text(),'text/html');
   const old=[...document.querySelectorAll('link[rel=stylesheet]:not([data-queda])')].filter(l=>l.media!=='print');
   const wanted=[...next.querySelectorAll('link[rel=stylesheet]')].map(l=>new URL(l.getAttribute('href'),url).href);
   const fresh=await Promise.all(wanted.filter(h=>!old.some(l=>l.dataset.url===h)).map(style));
   if(mine!==turn){fresh.forEach(l=>l.remove());return;}
   if(host.active?.audio.paused&&!shown())host.active=null;
   if(push){id=newId();history.pushState({id},'',url);}else id=history.state?.id||id;
   path=url.pathname;
   mounted.forEach(p=>p.stop());
   document.title=next.title;
   old.filter(l=>!wanted.includes(l.dataset.url)).forEach(l=>l.remove());fresh.forEach(l=>{l.media='all';});
   document.body.className='';document.body.replaceChildren(...next.body.childNodes);
   for(const s of next.head.querySelectorAll('script[src]')){
    const src=new URL(s.getAttribute('src'),url).href;if(src.endsWith('/voz.js'))continue;
    const run=document.createElement('script');run.src=src;document.body.append(run);
   }
   mountAll();host.update();
   scrollTo(push?0:spots[id]||0);
   const title=document.querySelector('h1');if(title){title.tabIndex=-1;title.style.outline='none';title.focus({preventScroll:true});}
  }catch{if(mine===turn){if(push)location.href=url.href;else location.reload();}}
 }
 // Las direcciones relativas cambian de sentido al pasar de página: se guardan completas
 document.querySelectorAll('link[rel=stylesheet]').forEach(l=>{l.dataset.url=l.href;});
 document.querySelectorAll('link[rel=icon]').forEach(l=>{l.href=l.href;});
 history.scrollRestoration='manual';history.replaceState({...history.state,id},'');
 addEventListener('scroll',()=>{if(location.pathname===path)spots[id]=Math.round(window.scrollY);},{passive:true});
 addEventListener('pagehide',()=>{try{sessionStorage.setItem('voz lugares',JSON.stringify(spots));}catch{}});
 addEventListener('popstate',()=>{if(location.pathname!==path||history.state?.id!==id)go(location.href,false);});
 document.addEventListener('click',e=>{
  const link=e.target.closest?.('a[href]');
  if(!link||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||link.target||link.hasAttribute('download'))return;
  const url=new URL(link.href);if(!inside(url)||url.hash)return;
  e.preventDefault();if(url.pathname!==path)go(url.href,true);
 });
 if(spots[id])scrollTo(spots[id]);
}
mountAll();
})();
