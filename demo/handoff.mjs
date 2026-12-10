import {renderRepair} from './reverse-repair.mjs?v=20261210-images-1';
import {referenceAnalysisPrompt} from './reverse-prompt.mjs?v=20261210-json-1';
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function buildHandoff(state) {
  const sources=(state.sources||[]).filter(s=>s&&s.url&&s.enabled!==false);
  const items=sources.map(s=>({sourceId:s.id,title:s.title||'参考视频',url:s.url,prompt:referenceAnalysisPrompt(s)}));
  const all = items.map(it => [
    `## ${it.title}`,
    '',
    `链接：${it.url}`,
    '',
    '```text',
    it.prompt,
    '```',
    ''
  ].join('\n')).join('\n');
  return { items, all };
}

export function renderImportFeedback(id,message,state={}){
 return message?`<div data-import-feedback="${esc(id)}" role="alert" class="notice"><b>尚未回填，原文已保留</b><p>${esc(message)}</p><button data-action="repair-reverse-format" data-id="${esc(id)}">复制格式修复任务</button><p class="sub">把任务发回即梦，只整理现有返回格式；缺失镜头或时间仍需重新核对，不会自动补造。</p>${renderRepair(id,state)}</div>`:'';
}

export function renderHandoff(state) {
  const { items, all } = buildHandoff(state);
  const completed=items.filter(it=>state.analyses?.[it.sourceId]?.segments?.length).length;
  const cards=items.map(it=>{const analysis=state.analyses?.[it.sourceId],draft=state.handoffDrafts?.[it.sourceId]||'';return `<article class="handoff-card operator-handoff" data-source="${esc(it.sourceId)}"><div class="production-row-head"><h3>${esc(it.title)}</h3><span>${analysis?.segments?.length?'已回填，可核对':'等待返回'}</span></div><p>1. 复制完整任务到即梦的新对话；2. 返回后直接粘贴到下方。商品事实与技术格式已由工作台处理。</p><div class="actions"><button class="primary" data-action="copy-open-handoff" data-id="${esc(it.sourceId)}">复制反解任务并打开即梦</button><button data-action="copy-handoff" data-kind="prompt" data-id="${esc(it.sourceId)}">仅复制任务</button></div><label>粘贴本条视频的完整返回内容<textarea rows="5" data-handoff-raw="${esc(it.sourceId)}" placeholder="直接粘贴即梦返回，不用改编号或字段">${esc(draft)}</textarea></label>${renderImportFeedback(it.sourceId,state.handoffImportErrors?.[it.sourceId],state)}<div class="actions"><button class="primary" data-action="handoff-parse" data-id="${esc(it.sourceId)}">回填并核对这条视频</button><label class="file-label">导入返回文件<input type="file" accept=".json,.txt,.md" data-handoff-file="${esc(it.sourceId)}"></label></div><small>输入自动保存在本机，刷新不会丢失尚未回填的内容。</small><details><summary>查看原片链接与完整任务</summary><a href="${esc(it.url)}" target="_blank" rel="noreferrer">打开原视频</a><textarea readonly rows="6" aria-label="拆解提示词">${esc(it.prompt)}</textarea></details></article>`;}).join('');
  return `<div class="panel-head"><div><h2>参考视频反解交接</h2><div class="sub">${completed}/${items.length}条已返回。每条使用即梦独立对话，只在确认免费时提交。</div></div><button data-action="handoff-close">返回核对页面</button></div><div class="body handoff">${cards||'<div class="empty">先选择参考视频。</div>'}<details><summary>批量导出交接单</summary><button data-action="copy-handoff" data-kind="all">复制全部任务</button></details></div>`;
}

export function handoffText(kind, id, state) {
  const { items, all } = buildHandoff(state);
  if (kind === 'all') return all;
  const it = items.find(x => x.sourceId === id) || items[0];
  if (!it) return '';
  return kind === 'url' ? it.url : it.prompt;
}
