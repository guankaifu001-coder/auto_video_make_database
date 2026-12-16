// Restrict model evidence to a literal extract without modifying the SKU's source.
export function factForScript(fact,creation){
 const selection=creation.factSelections?.[fact.id];
 if(!selection)return fact;
 if(fact.text!==selection.original||!selection.value?.trim()||!fact.text.includes(selection.value)){
  return {...fact,text:'',verified:false};
 }
 return {...fact,text:selection.value};
}
export function factOptions(text){
 return [...new Set(text.split(/[；;、。\n]|[，,](?!\d)/u).map(s=>s.trim()).filter(Boolean))];
}
export function applyFactSelection(draft,fact,text){
 draft.factSelections||={};
 if(!text||text===fact.text)delete draft.factSelections[fact.id];
 else draft.factSelections[fact.id]={original:fact.text,value:text};
}
