const KEY = 'meiying_canvas_v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('is-on'); clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.remove('is-on'), 2400); };

const COMBO = { x: 1420, y: 40 };
const COLX = [40, 380, 720, 1060];
const EST = { product: 300, viral: 190, hook: 220, cta: 210, selling: 260, script: 360 };
function layout() {
  const order = ['product', 'viral', 'hook', 'cta', 'selling', 'script'];
  const cur = [40, 40, 40, 40];
  const sorted = [...state.nodes].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  for (const n of sorted) {
    const col = COL[n.type] ?? 1;
    n.x = COLX[col]; n.y = cur[col];
    cur[col] += (EST[n.type] || 240) + 14;
  }
}
let data = { products: [], recs: [] };
let state = load();
let drag = null; // {id, dx, dy} | {pan:true,...}
let uid = () => 'n' + Math.random().toString(36).slice(2, 8);

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && Array.isArray(s.nodes)) return s; } catch { }
  return {
    nodes: [], pan: { x: 40, y: 40 }, scale: 1,
    pick: { hook: null, cta: null, sellings: [] },
  };
}
const save = () => localStorage.setItem(KEY, JSON.stringify(state));

async function boot() {
  try {
    const p = await (await fetch('catalog/our-products.json', { cache: 'no-store' })).json();
    data.products = (p.categories || []).flatMap(c => (c.spus || []).map(spu => ({ ...spu, category: c.name })));
  } catch { }
  try { const r = await (await fetch('catalog/recommend-gb-sofa.json', { cache: 'no-store' })).json(); data.recs = r.items || []; } catch { }
  bind(); render(); fitIfEmpty();
}

function bind() {
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cv]');
    if (b) { action(b.dataset.cv, b.dataset.id); return; }
    const n = e.target.closest('[data-node]');
    if (n && !e.target.closest('button,input,textarea,select,a')) focusNode(n.dataset.node);
  });
  $('#cv-stage').addEventListener('pointerdown', e => {
    if (e.target.closest('.cv-node') || e.target.closest('.cv-combo')) return;
    if (e.button !== 0) return;
    drag = { pan: true, x: e.clientX, y: e.clientY, ox: state.pan.x, oy: state.pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    if (drag.pan) { state.pan = { x: drag.ox + e.clientX - drag.x, y: drag.oy + e.clientY - drag.y }; applyView(); return; }
    const n = state.nodes.find(n => n.id === drag.id); if (!n) return;
    n.x = drag.x0 + (e.clientX - drag.cx) / state.scale;
    n.y = drag.y0 + (e.clientY - drag.cy) / state.scale;
    place(n); drawEdges();
  });
  document.addEventListener('pointerup', () => { if (drag && !drag.pan) save(); drag = null; });
  $('#cv-stage').addEventListener('wheel', e => {
    e.preventDefault();
    const r = $('#cv-stage').getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const k = Math.exp(-e.deltaY * 0.0012);
    const s = Math.min(1.8, Math.max(0.35, state.scale * k));
    state.pan.x = mx - (mx - state.pan.x) * (s / state.scale);
    state.pan.y = my - (my - state.pan.y) * (s / state.scale);
    state.scale = s; applyView(); save();
  }, { passive: false });
}

function action(a, id) {
  if (a === 'add-product') addProduct();
  else if (a === 'add-viral') addNode('viral', { title: '爆款视频', url: '', note: '粘贴 mp4 链接或从候选页勾选' });
  else if (a === 'add-hook') addNode('hook', { text: '' });
  else if (a === 'add-selling') addNode('selling', { text: '' });
  else if (a === 'add-cta') addNode('cta', { text: '' });
  else if (a === 'add-script') addScript();
  else if (a === 'seed-selling') seedSelling();
  else if (a === 'import-reverse') importReverse();
  else if (a === 'fit') fit();
  else if (a === 'reset') { if (confirm('清空画布？')) { localStorage.removeItem(KEY); state = load(); render(); } }
  else if (a === 'pick') pick(id);
  else if (a === 'unpick') unpick(id);
  else if (a === 'del') { state.nodes = state.nodes.filter(n => n.id !== id); if (state.pick.hook === id) state.pick.hook = null; if (state.pick.cta === id) state.pick.cta = null; state.pick.sellings = state.pick.sellings.filter(x => x !== id); save(); render(); }
  else if (a === 'gen') genScript();
  else if (a === 'edit-field') { /* handled by input below */ }
}

function focusNode(id) { const n = state.nodes.find(n => n.id === id); if (n) n.z = Date.now(); save(); render(); }

const COL = { product: 0, viral: 0, hook: 1, cta: 1, selling: 2, script: 3 };
function addNode(type, d = {}) {
  const n = { id: uid(), type, x: 0, y: 0, ...d };
  state.nodes.push(n); layout(); save(); render(); return n;
}
function addProduct() {
  const spu = data.products.find(p => p.spu === 'SF24-0770') || data.products[0];
  if (!spu) return toast('没有产品数据');
  const v = (spu.versions || [])[0] || {};
  addNode('product', { title: spu.title, spu: spu.spu, asin: v.asin, site: v.site, image: (v.images || [])[0] || '', facts: (v.bullets || []).map(b => ({ id: 'P' + b.index, text: b.text || b.title || '' })) });
}
function seedSelling() {
  const p = state.nodes.find(n => n.type === 'product');
  if (!p || !(p.facts || []).length) return toast('画布上没有产品卡，或产品没有五点');
  let n = 0; const made = [];
  for (const f of p.facts) {
    if (state.nodes.some(x => x.type === 'selling' && x.text === f.text)) continue;
    made.push(addNode('selling', { text: f.text, tag: f.id, source: '产品属性' })); n++;
  }
  for (const s of made.slice(0, 2)) if (!state.pick.sellings.includes(s.id)) state.pick.sellings.push(s.id);
  save(); render();
  toast(n ? `已生成 ${n} 张卖点卡` : '卖点卡已存在');
}
async function importReverse() {
  let b; try { b = await (await fetch('catalog/reverse-batch.json', { cache: 'no-store' })).json(); } catch { return toast('没有 catalog/reverse-batch.json'); }
  const vids = b.videos || [];
  if (!vids.length) return toast('批次为空');
  const allSegs = b.segments || [], allHooks = b.hooks || [];
  let n = 0;
  for (const v of vids.slice(0, 3)) {
    const url = v.url || ''; const title = v.title || '爆款视频';
    if (!state.nodes.some(x => x.type === 'viral' && x.url === url)) { addNode('viral', { title, url, cover: v.cover || '', videoId: v.videoId }); n++; }
    const segs = v.segments || allSegs.filter(s => (s['视频'] || s.videoId) === v.videoId);
    for (const s of segs) {
      const label = String(s['段'] || s.label || s.kind || '').toUpperCase();
      const text = s['中文'] || s.text_zh || s['原文'] || s.text || '';
      if (!text) continue;
      if (label === 'C' && !state.nodes.some(x => x.type === 'cta' && x.text === text)) { addNode('cta', { text, source: title, scene: s['画面'] || s.visual || '' }); n++; }
    }
    const hooks = (v.hooks || allHooks.filter(h => (h['视频'] || h.videoId) === v.videoId)).slice(0, 4);
    for (const h of hooks) {
      const text = h.text_zh || h['中文'] || h.text_en || '';
      if (!text || state.nodes.some(x => x.type === 'hook' && x.text === text)) continue;
      addNode('hook', { text, source: title + (h.type ? ' · ' + h.type : ''), scene: h.why || '' }); n++;
    }
  }
  const h = state.nodes.find(x => x.type === 'hook' && x.text);
  const c = state.nodes.find(x => x.type === 'cta' && x.text);
  if (h && !state.pick.hook) state.pick.hook = h.id;
  if (c && !state.pick.cta) state.pick.cta = c.id;
  save(); render();
  toast(n ? `已导入 ${n} 张卡` : '没有新的反解卡');
}
function pick(id) {
  const n = state.nodes.find(n => n.id === id); if (!n) return;
  if (n.type === 'hook') state.pick.hook = state.pick.hook === id ? null : id;
  else if (n.type === 'cta') state.pick.cta = state.pick.cta === id ? null : id;
  else if (n.type === 'selling') { const i = state.pick.sellings.indexOf(id); if (i >= 0) state.pick.sellings.splice(i, 1); else state.pick.sellings.push(id); }
  save(); render();
}
function unpick(id) {
  if (state.pick.hook === id) state.pick.hook = null;
  if (state.pick.cta === id) state.pick.cta = null;
  state.pick.sellings = state.pick.sellings.filter(x => x !== id);
  save(); render();
}

function genScript() {
  const hook = state.nodes.find(n => n.id === state.pick.hook);
  const cta = state.nodes.find(n => n.id === state.pick.cta);
  const sells = state.pick.sellings.map(id => state.nodes.find(n => n.id === id)).filter(Boolean);
  if (!hook || !cta) return toast('先在左侧选中一个钩子和一个收尾');
  if (!sells.length) return toast('至少选一个卖点');
  const prod = state.nodes.find(n => n.type === 'product') || {};
  const picked=[hook,...sells,cta];let time=0;
  const shots=picked.map(n=>{const duration=Number(n.duration)||(n.type==='selling'?5:3);const start=time;time=Math.round((time+duration)*1000)/1000;return {k:n.type==='hook'?'A 钩子':n.type==='cta'?'C 收尾':'B 卖点',t:`${start}–${time}s`,text:n.text,visual:n.scene||'使用我方实物与资料制作画面，不沿用竞品结构'};});
  const total=time;
  const prompt = [
    `生成${total}秒、9:16竖屏产品电商实拍风格视频。`,
    `产品：${prod.title || '我方产品'}。`,
    '以我方实物图固定外观、部件数量和左右布局；不添加未核实动作。',
    '',
    '连续镜头脚本：',
    ...shots.map(s => `${s.t}｜${s.k}｜字幕：${s.text}｜画面：${s.visual}`),
    '',
    '画面要求：钩子段可借爆款结构，但画面必须是我方产品；卖点段只使用我方素材；收尾用产品定格，不使用竞品画面。',
  ].join('\n');
  const old = state.nodes.find(n => n.type === 'script');
  if (old) { old.prompt = prompt; old.shots = shots; old.title = prod.title || `${total}秒脚本`; }
  else addNode('script', { title: prod.title || `${total}秒脚本`, prompt, shots });
  save(); render(); toast(`已生成 ${total} 秒脚本`);
}

function card(n) {
  const t = { product: '产品', viral: '爆款视频', hook: '钩子 A', selling: '卖点 B', cta: '收尾 C', script: '脚本' }[n.type] || n.type;
  const picked = state.pick.hook === n.id || state.pick.cta === n.id || state.pick.sellings.includes(n.id);
  let body = '';
  if (n.type === 'product') {
    body = `${n.image ? `<img class="cv-img" src="${esc(n.image)}" alt="" onerror="this.style.display='none'">` : ''}
      <div class="cv-line"><b>${esc(n.spu || '')}</b> · ${esc(n.site || '')} ${esc(n.asin || '')}</div>
      <div class="cv-facts">${(n.facts || []).map(f => `<div><i>${esc(f.id)}</i>${esc(f.text.slice(0, 46))}</div>`).join('') || '<em>没有五点</em>'}</div>`;
  } else if (n.type === 'viral') {
    body = `${n.cover ? `<img class="cv-img" src="${esc(n.cover)}" alt="" onerror="this.style.display='none'">` : ''}
      <div class="cv-line"><b>${esc(n.title || '爆款视频')}</b></div>
      <div class="cv-line">${n.url ? `<a href="${esc(n.url)}" target="_blank" rel="noreferrer">打开原片</a>` : '粘贴 mp4 链接或从候选页勾选'}</div>`;
  } else if (n.type === 'script') {
    body = `<div class="cv-shots">${(n.shots || []).map(s => `<div><b>${esc(s.t)}</b> ${esc(s.k)}｜${esc((s.text || '').slice(0, 30))}</div>`).join('')}</div>
      <textarea class="cv-prompt" data-prompt="${esc(n.id)}" rows="6">${esc(n.prompt || '')}</textarea>`;
  } else {
    body = `<textarea class="cv-text" data-text="${esc(n.id)}" rows="3" placeholder="${n.type === 'hook' ? '钩子文案…' : n.type === 'cta' ? '收尾 CTA…' : '卖点文案…'}">${esc(n.text || '')}</textarea>
      <label>片段时长 / 秒<input type="number" min="0.001" step="0.001" data-cv-duration="${esc(n.id)}" value="${Number(n.duration)||(n.type==='selling'?5:3)}"></label>${n.tag ? `<div class="cv-tag">${esc(n.tag)}${n.source ? ' · ' + esc(n.source) : ''}</div>` : ''}`;
  }
  const canPick = ['hook', 'cta', 'selling'].includes(n.type);
  return `<article class="cv-node cv-${n.type}${picked ? ' is-picked' : ''}" data-node="${esc(n.id)}" style="left:${n.x}px;top:${n.y}px">
    <header class="cv-head"><span class="cv-kind">${t}</span><button class="cv-x" data-cv="del" data-id="${esc(n.id)}">✕</button></header>
    <div class="cv-body">${body}</div>
    <footer class="cv-foot">
      ${canPick ? `<button class="cv-mini${picked ? ' on' : ''}" data-cv="pick" data-id="${esc(n.id)}">${picked ? '已选中' : '选中'}</button>` : ''}
      ${n.type === 'product' ? `<button class="cv-mini" data-cv="seed-selling">生成卖点卡</button>` : ''}
    </footer>
  </article>`;
}

function comboCard() {
  const hook = state.nodes.find(n => n.id === state.pick.hook);
  const cta = state.nodes.find(n => n.id === state.pick.cta);
  const sells = state.pick.sellings.map(id => state.nodes.find(n => n.id === id)).filter(Boolean);
  const chip = (n, k) => `<span class="cv-chip" data-cv="unpick" data-id="${esc(n.id)}">${esc((n.text || '').slice(0, 20))} ✕</span>`;
  return `<article class="cv-combo" id="cv-combo">
    <header class="cv-head"><span class="cv-kind">组合 · 时长自由编排</span></header>
    <div class="cv-body">
      <div class="cv-slot"><label>A 钩子（爆款结构）</label>${hook ? chip(hook) : '<em>从钩子卡选中</em>'}</div>
      <div class="cv-slot"><label>B 卖点（我方属性，可多选）</label>${sells.length ? sells.map(n => chip(n)).join('') : '<em>从卖点卡选中</em>'}</div>
      <div class="cv-slot"><label>C 收尾（爆款结构）</label>${cta ? chip(cta) : '<em>从收尾卡选中</em>'}</div>
      <div class="cv-time">总时长为所选各段时长之和，可在卡片内修改</div>
      <button class="cv-btn is-primary" data-cv="gen">生成脚本</button>
    </div>
  </article>`;
}

function render() {
  const w = $('#cv-world');
  w.innerHTML = `<svg class="cv-edges" id="cv-edges"></svg>` + state.nodes.map(card).join('') + comboCard();
  applyView(); drawEdges(); bindInputs();
}

function bindInputs() {
  document.querySelectorAll('[data-cv-duration]').forEach(el=>{el.onchange=()=>{const d=Number(el.value);if(!Number.isFinite(d)||d<=0)return toast('请输入有效的正数时长');const n=state.nodes.find(n=>n.id===el.dataset.cvDuration);if(n){n.duration=d;save();}};});
  document.querySelectorAll('[data-text]').forEach(el => {
    el.oninput = () => { const n = state.nodes.find(n => n.id === el.dataset.text); if (n) { n.text = el.value; save(); } };
  });
  document.querySelectorAll('[data-prompt]').forEach(el => {
    el.oninput = () => { const n = state.nodes.find(n => n.id === el.dataset.prompt); if (n) { n.prompt = el.value; save(); } };
  });
  document.querySelectorAll('.cv-head').forEach(h => {
    h.onpointerdown = e => {
      if (e.target.closest('button')) return;
      const id = e.currentTarget.parentElement.dataset.node; if (!id) return;
      const n = state.nodes.find(n => n.id === id); if (!n) return;
      drag = { id, cx: e.clientX, cy: e.clientY, x0: n.x, y0: n.y }; focusNode(id);
    };
  });
}
function place(n) { const el = document.querySelector(`[data-node="${n.id}"]`); if (el) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; } }
function applyView() { $('#cv-world').style.transform = `translate(${state.pan.x}px,${state.pan.y}px) scale(${state.scale})`; }

function drawEdges() {
  const svg = $('#cv-edges'); if (!svg) return;
  const box = $('#cv-combo'); if (!box) return;
  const cr = { x: COMBO.x, y: COMBO.y + box.offsetHeight / 2 };
  const lines = [];
  const ids = [state.pick.hook, state.pick.cta, ...state.pick.sellings].filter(Boolean);
  for (const id of ids) {
    const el = document.querySelector(`[data-node="${id}"]`); if (!el) continue;
    const x = parseFloat(el.style.left) + el.offsetWidth, y = parseFloat(el.style.top) + el.offsetHeight / 2;
    const d = `M ${x} ${y} C ${x + 90} ${y}, ${cr.x - 90} ${cr.y}, ${cr.x} ${cr.y}`;
    lines.push(`<path d="${d}" class="cv-edge" />`);
  }
  svg.innerHTML = lines.join('');
}

function fit() {
  const stage = $('#cv-stage').getBoundingClientRect();
  const w = COMBO.x + 340;
  state.scale = Math.max(0.5, Math.min(0.95, (stage.width - 48) / w));
  state.pan = { x: 24, y: 24 };
  applyView(); save();
}
function fitIfEmpty() { if (state.nodes.length) applyView(); else seedStarter(); }
function seedStarter() {
  addProduct();
  seedSelling();
  fit();
}

boot();
