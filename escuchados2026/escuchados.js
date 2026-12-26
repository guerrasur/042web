'use strict';
(()=>{
 const list=document.getElementById('discos');
 const dialog=document.getElementById('disco');
 const cover=document.getElementById('disco-tapa');
 // Same behavior as app-links.js: Android opens the installed app and falls back to the web.
 const androidIntents=/Android/i.test(navigator.userAgent)&&/(?:Chrome|Chromium|SamsungBrowser|EdgA)\//i.test(navigator.userAgent);
 function setLink(id,web,app){
  const link=document.getElementById(id);
  link.hidden=!web;
  if(!web){link.removeAttribute('href');return;}
  const url=new URL(web);
  link.href=androidIntents?`intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=${app};S.browser_fallback_url=${encodeURIComponent(web)};end`:web;
 }
 function open(disc){
  cover.src=disc.tapaGrande;
  document.getElementById('disco-nombre').textContent=disc.nombre;
  document.getElementById('disco-artista').textContent=disc.artista;
  setLink('enlace-youtube',disc.youtubeMusic,'com.google.android.apps.youtube.music');
  setLink('enlace-spotify',disc.spotify,'com.spotify.music');
  dialog.showModal();
  dialog.scrollTop=0;
 }
 document.getElementById('cerrar').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('click',event=>{
  if(event.target!==dialog)return;
  const box=dialog.getBoundingClientRect();
  if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close();
 });
 dialog.addEventListener('close',()=>cover.removeAttribute('src'));

 // "## Disco — Artista [id]" starts a block; everything below it is that disc's description.
 function parseDescriptions(text){
  const result=new Map();
  for(const block of text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split(/^## /m).slice(1)){
   const [heading,...lines]=block.split('\n');
   const id=heading.match(/\[([^\]]+)\]\s*$/)?.[1];
   if(id)result.set(id,lines.join('\n').trim());
  }
  return result;
 }
 function element(tag,className,text){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text)node.textContent=text;
  return node;
 }
 function render(discs,descriptions){
  list.append(...discs.map((disc,index)=>{
   const item=element('li','disco');
   const image=element('img');
   image.loading=index<6?'eager':'lazy';image.decoding='async';image.alt='';image.width=192;image.height=192;image.src=disc.tapa;
   const info=element('div');
   const title=element('h2');
   const button=element('button','',disc.nombre);
   button.type='button';button.setAttribute('aria-haspopup','dialog');button.addEventListener('click',()=>open(disc));
   title.append(button);
   info.append(title,element('p','',disc.artista));
   if(disc.anio)info.append(element('p','anio',String(disc.anio)));
   const description=descriptions.get(disc.id);
   if(description){item.classList.add('con-descripcion');info.append(element('p','descripcion',description));}
   item.append(image,info);
   return item;
  }));
 }
 async function load(path){
  const response=await fetch(path,{cache:'no-cache'});
  if(!response.ok)throw new Error(`${path}: ${response.status}`);
  return response.text();
 }
 Promise.all([load('discos.json'),load('descripciones.txt').catch(()=>'')])
  .then(([discs,descriptions])=>render(JSON.parse(discs),parseDescriptions(descriptions)))
  .catch(()=>{document.getElementById('aviso').hidden=false;});
})();
