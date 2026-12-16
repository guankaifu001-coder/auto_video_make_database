function legacyCopy(text){
 const active=document.activeElement,field=document.createElement('textarea');
 field.value=text;field.readOnly=true;field.style.cssText='position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
 // A modal dialog makes outside nodes inert, so place the copy field in that dialog.
 const parent=active?.closest?.('dialog[open]')||document.querySelector('dialog[open]')||document.body;parent.append(field);
 let ok=false;
 try{field.focus({preventScroll:true});field.select();field.setSelectionRange(0,field.value.length);ok=typeof document.execCommand==='function'&&document.execCommand('copy');}
 catch{}finally{field.remove();active?.focus?.({preventScroll:true});}
 return !!ok;
}
function manualCopy(text){
 document.querySelector('#clipboard-copy-dialog')?.close();
 const dialog=document.createElement('dialog');dialog.id='clipboard-copy-dialog';dialog.className='clipboard-copy-dialog';
 dialog.innerHTML='<div class="clipboard-dialog-head"><h3>复制文本</h3><button type="button" data-copy-close>关闭</button></div><p>浏览器限制了自动复制。下方文本已全选，请按 Ctrl+C 复制。</p><textarea readonly rows="12" aria-label="待复制的完整文本"></textarea><div class="actions"><button type="button" class="primary" data-copy-select>重新全选文本</button><span>Mac 可按 ⌘C</span></div>';
 const field=dialog.querySelector('textarea');field.value=text;
 const select=()=>{field.focus();field.select();field.setSelectionRange(0,field.value.length);};
 dialog.querySelector('[data-copy-select]').onclick=select;dialog.querySelector('[data-copy-close]').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();select();
}
export async function copyText(value,{secure=globalThis.isSecureContext,clipboard=globalThis.navigator?.clipboard,legacy=legacyCopy,manual=manualCopy}={}){
 const text=String(value??'');
 // On HTTP this path stays inside the user's click event instead of awaiting a denied API.
 if(!secure||!clipboard?.writeText){if(legacy(text))return 'copied';}
 else{try{await clipboard.writeText(text);return 'copied';}catch{if(legacy(text))return 'copied';}}
 manual(text);return 'manual';
}
