// Conservative, explainable product-type tags. Broad departments never imply a match.
const TYPES=[
 ['climate-pet-bed','冷暖智能宠物床',/冷暖.{0,6}宠物床|宠物床.{0,12}(制冷|加热)|(?:cooling|heated|heating).{0,15}(?:pet|dog|cat)\s*bed/i],
 ['pet-ramp','宠物台阶 / 坡道',/宠物(?:台阶|坡道)|猫砂盆.{0,6}(台阶|坡道)|(?:cat|dog|pet)\s*(?:stairs?|steps?|ramp)|katzen(?:klo)?\s*rampe|katzentreppe|hundetreppe/i],
 ['air-purifier','空气净化器',/空气净化|air\s*purifi|luftreiniger|purificateur\s+d.air|purificador\s+de\s+aire/i],
 ['litter-bag','猫砂盆垃圾袋',/猫砂.{0,6}(垃圾袋|集便袋)|litter.{0,20}(waste\s*bags?|liners?)|waste\s*bags?\s+for\s+(cat\s+)?litter/i],
 ['pet-deodorizer','宠物除味配件',/除味配件|除臭配件|deodori[sz](?:er|ing).{0,15}(pods?|refills?|cartridge)|odor.{0,15}refill/i],
 ['cat-tree','猫爬架',/猫爬架|猫树|cat\s*(tree|tower)|scratching\s*post|kratzbaum|katzenbaum|arbre\s+[àa]\s+chat/i],
 ['litter-box','猫砂盆 / 猫厕所',/猫砂盆|猫厕所|cat\s*(litter\s*(box|tray)|toilet)|litter\s*(box|tray)|katzentoilette|bac\s+[àa]\s+liti[eè]re/i],
 ['cat-litter','猫砂耗材',/猫砂|cat\s*litter|tofu\s*litter|katzenstreu/i],
 ['pet-bed','宠物床',/宠物床|猫窝|狗窝|(?:dog|cat|pet)\s*(beds?|cave)|tierbett|hundebett|katzenbett/i],
 ['vanity','化妆台',/化妆台|梳妆台|dressing\s*table|vanity\s*(table|desk)|makeup\s*vanity|schminktisch|coiffeuse|tocador/i],
 ['recliner','休闲椅 / 躺椅',/休闲椅|按摩椅|电视椅|recliner\s*chair|relaxsessel|massagesessel|fernsehsessel|lounge\s*chair/i],
 ['ottoman','脚凳',/^(?:.*?\b)?(?:storage\s+)?ottoman(?:\s+footstool)?$|^脚凳|^储物凳/i],
 ['sofa','沙发 / 沙发床',/沙发|sofa|couch|canap[eé]|schlafsofa/i],
];
export function productType(product={}){
 // Main product title takes precedence over details mentioning compatible accessories.
 for(const text of [product.title||product.name||'',product.titleOriginal||'',product.ourPick?.titleOriginal||'']){
  // Consumable titles sometimes incorrectly say Katzentoilette: require concrete pack/material evidence.
  if(/\b\d+(?:[.,]\d+)?\s*(?:l|kg)\s+(?:bio[- ]?)?(?:tofu|bentonit)/i.test(text)&&/(?:streu|litter|katzenbettung)/i.test(text)&&!/(?:self[- ]?clean|selbstreinig|automatic|auto[- ]?nettoy)/i.test(text))return {id:'cat-litter',label:'猫砂耗材',basis:'包装容量、猫砂材质与耗材描述'};
  const rule=TYPES.find(([, ,pattern])=>pattern.test(text));if(rule)return {id:rule[0],label:rule[1],basis:'商品标题关键词'};
 }
 return {id:'unknown',label:'待识别类型',basis:'未识别，不按大类兜底'};
}
export function matchingCandidates(product,items){
 const type=productType(product);const matched=type.id==='unknown'?[]:items.filter(item=>productType(item).id===type.id);
 return {type,items:[...matched].sort((a,b)=>Number(b.gmv||0)-Number(a.gmv||0)),basis:'同产品类型参考，非同款认定'};
}
export function mainProductImage(version={}){
 for(const entry of version.images||[]){const url=typeof entry==='string'?entry:entry?.url||entry?.src||'';if(/^https?:\/\//i.test(url))return url;}
 return '';
}

export const PRODUCT_TYPES=TYPES.map(([id,label])=>({id,label}));
