document.addEventListener('keydown',e=>{if(e.key==='Escape'){const open=document.querySelector('.studio-aside.is-open');if(open)document.querySelector('[data-action="toggle-evidence"]')?.click();}});
const observer=new MutationObserver(()=>{const header=document.querySelector('#app>header');if(!header||header.dataset.wbStyled)return;header.dataset.wbStyled='true';const brand=header.querySelector('.brand');if(brand)brand.innerHTML='<span class="mark"><svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true"><path d="M5 24V8l11 10L27 8v16" stroke="white" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/><path fill="#A4F5DD" d="M12 3l9 5-9 5z"/></svg></span><span>美鹰视频工作台<small>Video Studio</small></span>';});observer.observe(document.querySelector('#app'),{childList:true});

function closeTools(event){
 for(const menu of document.querySelectorAll('.wb-tools[open]')){
  if(event.type==='keydown'){if(event.key!=='Escape')continue;menu.querySelector('summary').focus();}
  else if(menu.contains(event.target)&&!event.target.closest('button,label,a'))continue;
  menu.open=false;
 }
}
document.addEventListener('click',closeTools);
document.addEventListener('keydown',closeTools);
