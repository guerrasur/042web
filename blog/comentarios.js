'use strict';
// Comentarios al pie de cada entrada. El servidor está en comentarios/.
// voz.js vuelve a correr este archivo en cada entrada al pasar de una a otra sin recargar.
(()=>{
const local=location.hostname==='localhost';
const SERVER=local?'http://localhost:8797/':'https://comentarios-042.luchoguerra33.workers.dev/',SITEKEY=local?'1x00000000000000000000AA':'0x4AAAAAAHIPMcB-roDW_EyN';
const main=document.querySelector('main'),entry=location.pathname.replace(/index\.html$/,'').split('/').filter(Boolean).pop();
if(!main||main.querySelector('.comentarios'))return;
const box=document.createElement('section');box.className='comentarios';box.setAttribute('aria-label','Comentarios');
box.innerHTML='<h2>Comentarios</h2><form novalidate><input name="nombre" aria-label="Nombre" maxlength="40" autocomplete="nickname" required><textarea name="texto" aria-label="Comentario" maxlength="1000" rows="3" required></textarea><div class="captcha"></div><button aria-label="Publicar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-6-6.500 6.500 6.500-6.500 6.500"/></svg></button><p class="estado" role="status"></p></form><div class="lista" hidden><button type="button" class="orden" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5m-6 6 6-6 6 6"/></svg><span></span></button><ol></ol></div>';
main.append(box);
const results=box.querySelector('.lista'),order=box.querySelector('.orden'),list=box.querySelector('ol'),form=box.querySelector('form'),{nombre:who,texto:text}=form.elements,button=form.querySelector('button'),status=form.querySelector('.estado'),place=form.querySelector('.captcha');
const two=n=>String(n).padStart(2,'0'),stamp=d=>`${two(d.getDate())}/${two(d.getMonth()+1)}/${d.getFullYear()} - ${two(d.getHours())}:${two(d.getMinutes())}`;
const memory={get(k){try{return localStorage.getItem(k);}catch{return null;}},set(k,v){try{localStorage.setItem(k,v);}catch{}}};
let browser=memory.get('blog navegador');
if(!browser){browser=[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');memory.set('blog navegador',browser);}
// Una distinta en cada visita
const any=list=>list[Math.floor(Math.random()*list.length)];
text.placeholder=any(['¿Qué opinás de esta opinión?','Si te pareció una cagada este posteo, dejalo acá.','Decime qué pensás de esta publicación, o no me lo digas, no me importa.']);
who.placeholder=any(['Tu alias','Tu nombre','Tu apodo','¿Cómo te llamará el lector que te leerá?']);
who.value=memory.get('blog nombre')||'';

// Un color al azar por persona: sale de su nombre, así es siempre el mismo, y se corre si se parece al de otra
const hues=new Map();
function color(name){
 const key=name.toLocaleLowerCase('es');
 if(!hues.has(key)){
  let hue=[...key].reduce((h,x)=>Math.imul(h^x.codePointAt(0),16777619)>>>0,2166136261)%360;
  const near=()=>[...hues.values()].some(h=>Math.abs((h-hue+540)%360-180)<24);
  for(let i=0;i<12&&near();i++)hue=(hue+137.5)%360;
  hues.set(key,hue);
 }
 return `hsl(${hues.get(key)} 80% 72%)`;
}
let oldest=false;
function label(){order.classList.toggle('antiguos',oldest);order.querySelector('span').textContent=oldest?'Más antiguos':'Más recientes';}
order.addEventListener('click',()=>{oldest=!oldest;label();list.append(...[...list.children].reverse());});
label();
function add(c){
 const item=document.createElement('li'),head=document.createElement('p'),name=document.createElement('span'),time=document.createElement('time'),body=document.createElement('p'),date=new Date(c.fecha);
 head.className='quien';name.textContent=c.nombre;time.dateTime=date.toISOString();time.textContent=stamp(date);name.style.color=color(c.nombre);body.textContent=c.texto;
 head.append(name,time);item.append(head,body);if(oldest)list.append(item);else list.prepend(item);
 results.hidden=false;order.hidden=list.children.length<2;
 return item;
}
// Los más nuevos arriba. Si no hay ninguno no se muestra nada.
fetch(SERVER+'?entrada='+entry).then(r=>{if(!r.ok)throw new Error(r.status);return r.json();}).then(all=>{
 all.forEach(add);
}).catch(()=>{});

// El captcha se carga recién cuando alguien empieza a escribir
let widget=null,asked=false,token='';
const ready=()=>window.turnstileListo||=new Promise((done,fail)=>{
 const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
 s.onload=()=>done(window.turnstile);s.onerror=()=>{window.turnstileListo=null;s.remove();fail(new Error('captcha'));};document.head.append(s);
});
async function captcha(){
 if(asked)return;asked=true;
 try{
  const t=await ready();if(!box.isConnected)return;
  widget=t.render(place,{sitekey:SITEKEY,theme:'dark',language:'es',size:'flexible',callback:x=>{token=x;if(status.dataset.captcha)say('');},'expired-callback':()=>{token='';},'error-callback':()=>{token='';}});
 }catch{asked=false;say('No se pudo cargar la verificación. Revisá la conexión.');}
}
function say(message,captcha){status.textContent=message;if(captcha)status.dataset.captcha='1';else delete status.dataset.captcha;}
form.addEventListener('focusin',captcha);
form.addEventListener('submit',async e=>{
 e.preventDefault();if(button.disabled)return;
 const missing=[who,text].find(x=>!x.value.trim());
 if(missing){say(missing===who?'Falta tu nombre.':'Falta el comentario.');missing.focus();return;}
 if(!token){captcha();say('Completá la verificación para publicar.',true);return;}
 button.disabled=true;say('');
 let answer=null;
 try{
  const r=await fetch(SERVER,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({entrada:entry,nombre:who.value,texto:text.value,navegador:browser,token})});
  answer=await r.json();
 }catch{}
 button.disabled=false;token='';if(widget!==null)window.turnstile.reset(widget);
 if(answer?.id){memory.set('blog nombre',answer.nombre);text.value='';add(answer).scrollIntoView({block:'nearest'});say('Comentario publicado.');}
 else say({otro:'No podés enviar otro comentario.',captcha:'No se pudo verificar. Probá de nuevo.'}[answer?.error]||'No se pudo publicar. Probá de nuevo.');
});
})();
