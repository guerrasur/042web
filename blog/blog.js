'use strict';
// En pantallas anchas la portada es un tríptico: entradas, la nota más nueva y Escuchados. En el celular no se carga nada de esto.
(()=>{
 const wide=matchMedia('(min-width:1000px)');
 const links=[...document.querySelectorAll('.entradas a')],music=links.find(a=>a.pathname.includes('/escuchados'));
 const panels=[['nota',links.find(a=>a!==music)],['escuchados',music]];
 function arrange(){
  // La portada se puede haber ido sin recargar (voz.js)
  if(!document.getElementById(panels[0][0]))return;
  document.body.classList.toggle('triptico',wide.matches);
  for(const [id,link] of panels){
   const frame=document.getElementById(id);if(!frame)return;
   frame.hidden=!wide.matches||!link;
   // replace no suma pasos al botón de volver del navegador
   if(!frame.hidden&&!frame.dataset.lista){frame.dataset.lista='1';frame.contentWindow.location.replace(link.href);}
  }
 }
 wide.addEventListener('change',arrange);arrange();
})();
