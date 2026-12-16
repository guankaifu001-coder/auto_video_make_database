import {HIGH_SCORE,byScore,recommendMatches,matchedRows,candidatesFor} from './reference-match.mjs';
import {factForScript} from './storyboard-facts.mjs';

// Only borrow the shot/wording of a classified reference. No attributes from its owner.
export function sameCategory(index,selected){
 const keys=new Set(selected.map(r=>r.id));
 return index.scopes.all.filter(x=>!x.needsReview&&x.ref.kind==='S'&&!x.current&&!keys.has(x.ref.id)).map(x=>x.ref);
}
export function autoDraft(state,draft,index,refs){
 const c=state.canvasCreation;
 const selected=draft.proposal?.candidateIds||c.autoProposal?.candidateIds||c.factIds||[];
 const facts=state.product.facts.filter(f=>(!selected.length||selected.includes(f.id))&&factForScript(f,draft).text?.trim());
 const usable=x=>!x.needsReview&&(index.category==='unknown'||x.type.id==='unknown'||x.type.id===index.category);
 const active=index.scopes.current.filter(usable).map(x=>x.ref);
 const local=active.length?active:!index.current.size?index.scopes.product.filter(usable).map(x=>x.ref):[];
 const extra=sameCategory(index,local);
 const pool=[...local,...extra];
 const boundary=k=>local.find(a=>a.kind===k&&draft.rows.some(r=>r.referenceId===a.id))?.id||local.find(a=>a.kind===k)?.id;
 const hook=boundary('H'),ending=boundary('C');
 const matches=recommendMatches(facts,local,draft,extra,20-Number(!!hook)-Number(!!ending));
 const ids=new Set(matches.map(m=>m.factId));
 const missing=facts.filter(f=>!ids.has(f.id)).map(f=>f.id);
 const defaults=c.imageIds?.length?c.imageIds:state.product.images?.length?['IMG01']:[];
 const rows=matches.length?matchedRows(draft,pool,matches,hook,ending,defaults):[];
 const imports=pool.filter(a=>rows.some(r=>r.referenceId===a.id)&&!refs.some(r=>r.id===a.id));
 const proposal={matches,method:'本地主题匹配',threshold:HIGH_SCORE,candidateIds:facts.map(f=>f.id)};
 return {rows,imports,proposal,missing};
}
export function scorePlan(state,draft,refs){
 const prev=draft.proposal||state.canvasCreation.autoProposal;
 const ids=prev?.candidateIds||draft.rows.flatMap(r=>r.factIds);
 const rows=new Map(draft.rows.map(r=>[r.referenceId,r]));
 const result=[],known=new Set();
 // Do not overwrite a Codex score with a keyword score or reintroduce a rejected pairing.
 for(const m of prev?.matches||[]){
  if(!rows.has(m.referenceId)||draft.rescore?.includes(m.factId))continue;
  result.push({...m,method:m.method||prev.method});
  known.add(m.referenceId+'|'+m.factId);
 }
 const facts=state.product.facts.filter(f=>!ids.length||ids.includes(f.id)||draft.rows.some(r=>r.factIds.includes(f.id)));
 for(const m of candidatesFor(facts,refs.filter(a=>rows.has(a.id)),draft)){
  if(known.has(m.referenceId+'|'+m.factId))continue;
  if(prev?.method?.includes('Codex')&&!rows.get(m.referenceId).factIds.includes(m.factId))continue;
  result.push(m);
 }
 return result.sort(byScore);
}
