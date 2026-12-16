// Both pasted web scripts and company model jobs can drive steps 5 and 6.
// A pasted script has no remote job to poll. Never infer one from a previous project.
export function currentCanvas(s){
 const p=s.product||{},c=s.canvasCreation;
 const sku=p.asin||p.ourPick?.asin||p.sku;
 return sku&&c?.productKey===JSON.stringify([sku,p.market||p.ourPick?.site||''])?c:null;
}
export const webScript=c=>!!(c?.scriptOrigin==='external_handoff'&&c.shots?.length&&c.scriptRequestId&&!c.rewriteJob);
export const hasScript=c=>webScript(c)||!!c?.rewriteJob?.applied;
