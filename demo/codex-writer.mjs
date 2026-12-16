import {backendBase} from './backend-base.mjs';
import {downloadText} from './storyboard.mjs';
import {copyText} from './clipboard.mjs';

async function request(path,body){
 const r=await fetch(backendBase()+'/api/codex/'+path,{
  ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),
  signal:AbortSignal.timeout(12000)
 });
 const data=await r.json();
 if(!r.ok||!data.ok)throw Error(data.error||'本机 Codex 暂时不可用。');
 return data;
}

export function showWriter(dialog,{task,owner,apply,persist}){
 dialog.innerHTML=`<div class="sx-actions"><h2>Codex 写稿</h2><button data-exit>返回编排</button></div>
 <p>根据已选卖点和参考节奏，写出连续口播、分镜和 Grok 逐段提示词。仅提交文字和图片编号，使用登录账号的 Codex 额度。</p>
 <div class="sx-session"><div role="status" data-auth>检查本机登录中…</div>
 <div class="sx-actions"><button data-login hidden>登录 Codex</button><button data-check>检查登录</button>
 <button data-run class="sx-main" disabled>开始写稿并生成画布</button></div></div>
 <details data-manual><summary>手动写稿与回填</summary>
 <p>把下方完整任务交给 Codex，将返回的整份 JSON 粘贴回来。</p>
 <textarea rows="4" readonly aria-label="匹配任务"></textarea>
 <div class="sx-actions"><button data-copy>复制写稿任务</button><button data-save-task>保存写稿任务 TXT</button></div>
 <textarea rows="6" placeholder="粘贴 Codex 返回的完整 JSON" aria-label="回填脚本"></textarea>
 <button class="sx-main" data-accept>检查并生成画布</button></details>
 <p role="status" data-note></p>`;
 const q=sel=>dialog.querySelector(sel),input=q('[readonly]'),reply=q('[aria-label=回填脚本]');
 const note=q('[data-note]'),auth=q('[data-auth]'),run=q('[data-run]'),check=q('[data-check]'),manual=q('[data-manual]'),login=q('[data-login]');
 let busy=false,ready=false,timer;
 const active=()=>dialog.open&&auth.isConnected;
 input.value=task;reply.value=owner.externalPaste||'';
 reply.oninput=()=>{owner.externalPaste=reply.value;persist();};
 q('[data-save-task]').onclick=()=>downloadText(JSON.parse(owner.productKey).join('_')+'_05_Codex画布写稿.txt',task);
 q('[data-copy]').onclick=async()=>{if(await copyText(task)==='copied')note.textContent='已复制，请交给 Codex。';else{input.select();note.textContent='按 Ctrl+C 复制匹配任务';}};
 q('[data-exit]').onclick=()=>dialog.close();
 function lock(v){
  busy=v;run.disabled=busy||!ready;check.disabled=login.disabled=busy;
  q('[data-accept]').disabled=reply.disabled=busy;
 }
 function accept(){
  try{apply(reply.value);}
  catch(e){manual.open=true;note.textContent=e.message;note.scrollIntoView({block:'nearest'});}
 }
 q('[data-accept]').onclick=accept;
 async function probe(start=false){
  lock(true);
  try{
   const r=await request(start?'login':'status',start?{}:undefined);
   if(!active())return;
   ready=r.ready;auth.textContent=r.message;login.hidden=ready||!r.installed;
   check.hidden=ready;run.hidden=!ready;
   if(!ready)manual.open=true;
  }catch{ready=false;manual.open=true;auth.textContent='本机写稿服务未连接。可复制任务到 Codex 对话。';}
  finally{lock(false);}
 }
 async function receive(id){
  try{
   const row=await request('script/'+id);
   if(!active())return;
   if(row.state==='running'){timer=setTimeout(()=>receive(id),2000);return;}
   delete owner.codexPending;lock(false);
   if(row.state!=='done'){persist();throw Error(row.message);}
   reply.value=row.raw;owner.externalPaste=row.raw;persist();note.textContent='已收到脚本，正在校验…';accept();
  }catch(e){if(active()){lock(false);manual.open=true;note.textContent=e.message+' 可返回编排后重新打开。';}}
 }
 function follow(id){
  lock(true);note.textContent='Codex 正在写稿。可以关闭窗口，回到同一编排后再打开即可取回。';
  timer=setTimeout(()=>receive(id),900);
 }
 run.onclick=async()=>{
  if(busy||!ready)return;
  lock(true);note.textContent='正在提交本次编排…';
  try{
   const row=await request('script',{task});
   owner.codexPending={id:row.id,task};persist();
   if(active())follow(row.id);
  }catch(e){lock(false);note.textContent=e.message;manual.open=true;}
 };
 login.onclick=()=>probe(true);check.onclick=()=>probe();
 dialog.addEventListener('close',()=>clearTimeout(timer),{once:true});
 dialog.showModal();
 if(owner.codexPending?.task===task)follow(owner.codexPending.id);
 else probe();
}
