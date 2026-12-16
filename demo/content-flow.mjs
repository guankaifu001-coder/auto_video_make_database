// Content bindings and execution dependencies are separate graphs.
export const FLOW_STEPS={match:'参考匹配',script:'产品替换 Agent',review:'人工审阅',clips:'视频生成',mix:'审片与混剪',reverse:'导入新参考分析'};
export const factNode=id=>'fact:'+id;
export const refNode=id=>'ref:'+id;
const copy=x=>structuredClone(x);
export function flowGraph(s){
 const c=s.canvasCreation;
 if(!c.flowGraph){
  const rows=c.segmentMatches||[];
  c.flowGraph={version:1,steps:['match','script','review','clips'],bindings:rows.flatMap(r=>(r.factIds||[]).map(factId=>({factId,referenceId:r.referenceId}))),links:[{from:'match',to:'script'},{from:'script',to:'review'},{from:'review',to:'clips'}],positions:{}};
 }
 return c.flowGraph;
}
export function flowOrder(graph){
 const nodes=graph.steps,degree=new Map(nodes.map(id=>[id,0])),next=new Map(nodes.map(id=>[id,[]]));
 for(const edge of graph.links){if(!degree.has(edge.from)||!degree.has(edge.to))throw Error('流程包含已删除的步骤');degree.set(edge.to,degree.get(edge.to)+1);next.get(edge.from).push(edge.to);}
 const ready=nodes.filter(id=>!degree.get(id)),result=[];
 while(ready.length){const id=ready.shift();result.push(id);for(const to of next.get(id)){degree.set(to,degree.get(to)-1);if(!degree.get(to))ready.push(to);}}
 if(result.length!==nodes.length)throw Error('步骤形成循环；需要返工时请修改上游，再重新运行下游');
 return result;
}
function changed(s){s.canvasCreation.approvedHash=null;s.canvasCreation.matchConfirmation=null;}
export function bindContent(s,first,second){
 const factId=first.startsWith('fact:')?first.slice(5):second.startsWith('fact:')?second.slice(5):null;
 const referenceId=first.startsWith('ref:')?first.slice(4):second.startsWith('ref:')?second.slice(4):null;
 if(!factId||!referenceId)throw Error('匹配线请连接一条我方卖点和一个参考片段；步骤之间使用执行线');
 if(!s.product.facts.some(f=>f.id===factId))throw Error('我方卖点已不存在');
 const ref=s.library.find(r=>r.id===referenceId&&!r.superseded&&r.origin!=='own'&&r.origin!=='demo');if(!ref)throw Error('参考片段已失效');
 const graph=flowGraph(s);
 if(!graph.bindings.some(b=>b.factId===factId&&b.referenceId===referenceId))graph.bindings.push({factId,referenceId});
 const c=s.canvasCreation;if(!c.factIds.includes(factId))c.factIds.push(factId);if(!c.referenceIds.includes(referenceId))c.referenceIds.push(referenceId);
 const row=c.segmentMatches?.find(r=>r.referenceId===referenceId);if(row&&!row.factIds.includes(factId))row.factIds.push(factId);
 changed(s);return graph;
}
export function connectSteps(s,from,to){
 if(!FLOW_STEPS[from]||!FLOW_STEPS[to]||from===to)throw Error('请选择两个不同的流程步骤');
 const graph=flowGraph(s),draft=copy(graph);
 if(!draft.steps.includes(from)||!draft.steps.includes(to))throw Error('请先添加这两个步骤');
 if(!draft.links.some(e=>e.from===from&&e.to===to))draft.links.push({from,to});
 flowOrder(draft);graph.links=draft.links;return graph;
}
export function includeReference(s,id){
 const ref=s.library.find(a=>a.id===id&&!a.superseded&&a.origin!=='own'&&a.origin!=='demo');if(!ref)throw Error('参考片段不存在');
 const c=s.canvasCreation;c.segmentMatches||=[];
 if(c.segmentMatches.some(r=>r.referenceId===id))return;
 if(!c.referenceIds.includes(id))c.referenceIds.push(id);
 const facts=flowGraph(s).bindings.filter(b=>b.referenceId===id).map(b=>b.factId);
 c.segmentMatches.push({referenceId:id,factIds:[...new Set(facts)],imageIds:[...c.imageIds],note:''});changed(s);
}
// Rebuild content edges only when the user explicitly applies the linear edit.
export function applySequence(s){
 const c=s.canvasCreation,g=flowGraph(s),rows=c.segmentMatches||[];
 const ids=rows.map(r=>r.referenceId),kinds=ids.map(id=>s.library.find(a=>a.id===id)?.kind);
 if(!g.steps.includes('script')||!/^H?S+C?$/.test(kinds.join(''))||kinds.includes(undefined))throw Error('请保留脚本节点和至少一个卖点，钩子和收尾可选');
 if(rows.some((r,i)=>kinds[i]==='S'&&!r.factIds.length))throw Error('每个卖点镜头至少勾选一个我方卖点');
 g.bindings=rows.flatMap(r=>r.factIds.map(factId=>({referenceId:r.referenceId,factId})));
 g.shotLinks=ids.slice(1).map((id,i)=>({from:refNode(ids[i]),to:refNode(id)}));
 g.inputLinks=[{from:refNode(ids.at(-1)),to:'script'}];
 g.agentConnectedMode=true;
 delete c.sequenceEdited;
 c.referenceIds=ids;c.factIds=[...new Set(g.bindings.map(b=>b.factId))];
 changed(s);
}
export function moveReference(s,id,direction){
 const rows=s.canvasCreation.segmentMatches||[],index=rows.findIndex(r=>r.referenceId===id),next=index+direction;
 if(index<0||next<0||next>=rows.length)return;
 [rows[index],rows[next]]=[rows[next],rows[index]];s.canvasCreation.sequenceEdited=true;changed(s);
}
export function removeFlowEdge(s,kind,a,b){
 const graph=flowGraph(s);
 if(kind==='execution')graph.links=graph.links.filter(e=>e.from!==a||e.to!==b);
 else if(kind==='input')graph.inputLinks=(graph.inputLinks||[]).filter(e=>e.from!==a||e.to!==b);
 else if(kind==='shot_order')graph.shotLinks=(graph.shotLinks||[]).filter(e=>e.from!==a||e.to!==b);
 else {graph.bindings=graph.bindings.filter(e=>e.factId!==a||e.referenceId!==b);const row=s.canvasCreation.segmentMatches?.find(r=>r.referenceId===b);if(row)row.factIds=row.factIds.filter(id=>id!==a);changed(s);}
}
export function removeStep(s,id){const graph=flowGraph(s);graph.steps=graph.steps.filter(n=>n!==id);graph.links=graph.links.filter(e=>e.from!==id&&e.to!==id);graph.inputLinks=(graph.inputLinks||[]).filter(e=>e.to!==id);}
export function flowEdges(s){const graph=flowGraph(s);return [...graph.bindings.map(b=>({from:factNode(b.factId),to:refNode(b.referenceId),kind:'binding',a:b.factId,b:b.referenceId})),...graph.links.map(e=>({...e,kind:'execution',a:e.from,b:e.to})),...(graph.inputLinks||[]).map(e=>({...e,kind:'input',a:e.from,b:e.to})),...(graph.shotLinks||[]).map(e=>({...e,kind:'shot_order',a:e.from,b:e.to}))];}
function referenceSort(ids,links){
 const degree=new Map(ids.map(id=>[id,0])),next=new Map(ids.map(id=>[id,[]]));
 for(const e of links){const a=e.from.slice(4),b=e.to.slice(4);if(!degree.has(a)||!degree.has(b))continue;degree.set(b,degree.get(b)+1);next.get(a).push(b);}
 const ready=ids.filter(id=>!degree.get(id)),order=[];
 while(ready.length){const id=ready.shift();order.push(id);for(const to of next.get(id)){degree.set(to,degree.get(to)-1);if(!degree.get(to))ready.push(to);}}
 if(order.length!==ids.length)throw Error('参考片段的镜头顺序形成循环');return order;
}
export function connectFlowInput(s,a,b){
 const [from,to]=FLOW_STEPS[a]?[b,a]:[a,b];const graph=flowGraph(s);
 if(!['match','script'].includes(to)||!graph.steps.includes(to))throw Error('内容卡片请连接到“参考匹配”或“产品替换 Agent”的输入');
 if(from.startsWith('fact:')){if(!s.product.facts.some(f=>f.id===from.slice(5)))throw Error('我方事实已不存在');}
 else if(from.startsWith('ref:')){if(!s.library.some(r=>r.id===from.slice(4)&&!r.superseded&&r.origin!=='own'&&r.origin!=='demo'))throw Error('参考片段已失效');}
 else throw Error('请选择我方卖点或已有分析卡片作为输入');
 graph.inputLinks||=[];graph.agentConnectedMode=true;if(!graph.inputLinks.some(e=>e.from===from&&e.to===to))graph.inputLinks.push({from,to});changed(s);
}
export function connectReferenceOrder(s,from,to){
 const graph=flowGraph(s);for(const id of [from,to])if(!id.startsWith('ref:')||!s.library.some(r=>r.id===id.slice(4)&&!r.superseded))throw Error('镜头顺序线只能连接已有参考片段');
 if(from===to)throw Error('不能连接同一个参考片段');
 const links=copy(graph.shotLinks||[]);if(!links.some(e=>e.from===from&&e.to===to))links.push({from,to});
 const ids=[...new Set(links.flatMap(e=>[e.from.slice(4),e.to.slice(4)]))];referenceSort(ids,links);
 includeReference(s,from.slice(4));includeReference(s,to.slice(4));graph.shotLinks=links;
 const rows=s.canvasCreation.segmentMatches,order=referenceSort(rows.map(r=>r.referenceId),links);rows.sort((a,b)=>order.indexOf(a.referenceId)-order.indexOf(b.referenceId));changed(s);
}
export function compileAgentFlow(s,{apply=false}={}){
 const c=s.canvasCreation,g=flowGraph(s),incoming=g.inputLinks||[];
 if(!incoming.length){if(g.agentConnectedMode)throw Error('Agent已断开内容输入，请连接参考片段或镜头链末端后再生成');return {explicit:false,rows:copy(c.segmentMatches||[]),factIds:[...c.factIds],referenceIds:[...c.referenceIds],snapshot:null};}
 if(!g.steps.includes('script'))throw Error('请先把产品替换 Agent 加入画布');
 const stages=new Set(['script']);let grew=true;while(grew){grew=false;for(const e of g.links)if(stages.has(e.to)&&!stages.has(e.from)){stages.add(e.from);grew=true;}}
 const active=incoming.filter(e=>stages.has(e.to)),refs=new Set(active.filter(e=>e.from.startsWith('ref:')).map(e=>e.from.slice(4))),direct=active.filter(e=>e.from.startsWith('fact:')).map(e=>e.from.slice(5));
 grew=true;while(grew){grew=false;for(const e of g.shotLinks||[])if(refs.has(e.to.slice(4))&&!refs.has(e.from.slice(4))){refs.add(e.from.slice(4));grew=true;}}
 if(!refs.size)throw Error('请把参考片段连接到匹配或Agent节点，或将镜头链的末端接入Agent');
 const candidates=[...(c.segmentMatches||[]).map(r=>r.referenceId).filter(id=>refs.has(id)),...[...refs].filter(id=>!(c.segmentMatches||[]).some(r=>r.referenceId===id))];
 if(!(g.shotLinks||[]).length)candidates.sort((a,b)=>{const rank={H:0,S:1,C:2};return rank[s.library.find(r=>r.id===a)?.kind]-rank[s.library.find(r=>r.id===b)?.kind];});
 const order=referenceSort(candidates,g.shotLinks||[]),facts=new Set(),rows=order.map(id=>{const ref=s.library.find(r=>r.id===id&&!r.superseded);if(!ref)throw Error('连入Agent的参考片段已失效');const bound=g.bindings.filter(b=>b.referenceId===id).map(b=>b.factId),ids=[...new Set([...bound,...(ref.kind==='S'?direct:[])])];ids.forEach(id=>facts.add(id));const previous=c.segmentMatches?.find(r=>r.referenceId===id);return {referenceId:id,factIds:ids,imageIds:copy(previous?.imageIds||c.imageIds),note:previous?.note||''};});
 const snapshot={agent:'script',executionOrder:flowOrder(g).filter(id=>stages.has(id)),inputLinks:copy(active),bindings:copy(g.bindings.filter(b=>refs.has(b.referenceId))),shotLinks:copy((g.shotLinks||[]).filter(e=>refs.has(e.from.slice(4))&&refs.has(e.to.slice(4)))),referenceIds:order,factIds:[...facts]};
 if(apply){c.segmentMatches=rows;c.referenceIds=order;c.factIds=[...facts];c.agentFlowSnapshot=snapshot;}
 return {explicit:true,rows,factIds:[...facts],referenceIds:order,snapshot};
}
export function flowRunIssues(s,id){
 const graph=flowGraph(s),issues=[];try{flowOrder(graph);}catch(e){issues.push(e.message);}
 const predecessor={script:'match',review:'script',clips:'review',mix:'clips'}[id];
 let connected=null;if(id==='script'&&(graph.inputLinks?.length||graph.agentConnectedMode)){try{connected=compileAgentFlow(s);}catch(e){issues.push(e.message);}}
 if(predecessor&&!connected?.explicit&&!graph.links.some(e=>e.from===predecessor&&e.to===id))issues.push(`请把“${FLOW_STEPS[predecessor]}”的输出连接到“${FLOW_STEPS[id]}”`);
 if(id==='script'&&!(connected?.rows||s.canvasCreation.segmentMatches||[]).length)issues.push('请先把参考片段加入镜头，并确认匹配；没有参考时可在脚本面板原创');
 return issues;
}
