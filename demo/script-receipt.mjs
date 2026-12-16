import {reviewDraft} from './script-review.mjs';
import {scriptText} from './production-files.mjs';
import {downloadText,seconds,srt} from './storyboard.mjs';
import {cachedProductImage} from './our-products.mjs?v=20261210-selection-1';

export function showReceipt(job){
 const context=job.payload.context;
 const {shots,notes}=reviewDraft(context,job.result.raw);
 const state={product:context.product,canvasCreation:{...context,shots}};
 const title=context.product.asin+' · '+context.product.market+' · '+seconds(shots)+' 秒 · '+context.language;
 const doc=document.createElement('dialog');
 doc.id='rewrite-receipt';
 doc.setAttribute('aria-label','分镜脚本快照');
 doc.style.cssText='margin:auto;width:min(1000px,90vw);max-height:88vh;border:1px solid #d6dfef;border-radius:16px;color:#1d3557;padding:25px 30px;overflow:auto';
 function add(tag,text,parent=doc){const element=document.createElement(tag);element.textContent=text;parent.append(element);return element;}
 function action(text,fn){const b=add('button',text,bar);b.onclick=fn;return b;}
 const bar=add('div','');
 bar.style.cssText='display:flex;gap:12px;align-items:center;flex-wrap:wrap;position:sticky;top:-26px;background:white;padding:14px 0;border-bottom:1px solid #d6dfef';
 add('b',title,bar).style.marginRight='auto';
 const name=context.product.asin+'-'+context.language+'-待审阅';
 const content='分镜脚本 · 待审阅\n'+notes.join('\n')+'\n\n'+scriptText(state,shots);
 action('下载完整脚本',()=>downloadText(name+'.txt',content)).className='primary';
 action('下载字幕',()=>downloadText(name+'.srt',srt(shots),'application/x-subrip'));
 action('关闭',()=>doc.close());
 add('p','任务快照 · 待审阅。当前工作区的商品与草稿保持不变。').style.color='#586c85';
 const images=add('div','');images.style.cssText='display:flex;gap:8px;flex-wrap:wrap';
 for(const pic of context.product.images){
  const path=cachedProductImage(pic.url)||pic.url;
  if(!path||!['https:','http:'].includes(new URL(path,location.href).protocol))continue;
  const img=add('img','',images);img.alt=pic.id;img.title=pic.id;img.src=path;img.style.cssText='width:110px;height:100px;object-fit:contain';
 }
 add('pre',content).style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:15px/1.8 "Microsoft YaHei",sans-serif';
 doc.onclose=()=>doc.remove();document.body.append(doc);doc.showModal();
}
