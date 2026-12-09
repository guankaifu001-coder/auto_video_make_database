// 多语版本：术语表命中即翻译，未命中保留原文并标记待翻译。
// 这不是机器翻译：只覆盖演示与常见家具卖点说法，交付前必须母语校对。
export const LANGS=[['zh','中文'],['en','English'],['fr','Français'],['de','Deutsch'],['es','Español']];
const ORDER=['en','fr','de','es'];

// zh -> [en, fr, de, es]
const G={
  // 钩子
  '这张沙发，还藏着一张床和一个储物空间。':[
    'This sofa also hides a bed and a storage space.',
    'Ce canapé cache aussi un lit et un rangement.',
    'Dieses Sofa verbirgt auch ein Bett und Stauraum.',
    'Este sofá también esconde una cama y un almacenamiento.'],
  '客人留下过夜，客厅这样安排。':[
    'When guests stay over, set up the living room like this.',
    'Quand des invités dorment sur place, aménagez le salon comme ceci.',
    'Wenn Gäste übernachten, richten Sie das Wohnzimmer so ein.',
    'Cuando se quedan invitados, organiza el salón así.'],
  '沙发下面，还有你没用上的空间。':[
    'There is unused space underneath the sofa.',
    'Sous le canapé, il reste de l’espace inutilisé.',
    'Unter dem Sofa gibt es ungenutzten Platz.',
    'Debajo del sofá hay espacio sin usar.'],
  // 卖点标题 / 文案
  '抽拉成床':['Pulls out into a bed','Se déplie en lit','Wird zum Bett ausgezogen','Se convierte en cama'],
  '左侧隐藏储物':['Hidden storage on the left','Rangement dissimulé à gauche','Verstauraum links','Almacenamiento oculto a la izquierda'],
  '条纹绒触感':['Ribbed velvet feel','Toucher velours côtelé','Rippenvelours-Griff','Tacto de terciopelo acanalado'],
  '展开后的躺卧空间':['Sleeping space once extended','Espace de couchage une fois déplié','Liegefläche im ausgezogenen Zustand','Zona de descanso una vez extendida'],
  '储物拿取场景':['Using the storage','Utilisation du rangement','Verstauraum in Benutzung','Uso del almacenamiento'],
  '成床动作细节':['Bed conversion detail','Détail du dépliage en lit','Detail der Bettumwandlung','Detalle del desplegado en cama'],
  // 收尾
  '看看哪种摆放适合你的客厅。':[
    'See which layout suits your living room.',
    'Voyez quelle implantation convient à votre salon.',
    'Sehen Sie, welche Aufstellung zu Ihrem Wohnzimmer passt.',
    'Descubre qué disposición encaja en tu salón.'],
  '完整产品全景收尾':['Full product wide shot','Plan large du produit complet','Totale Produktaufnahme','Plano general del producto completo'],
  // 标签
  '功能钩子':['Feature hook','Accroche produit','Funktions-Hook','Gancho de producto'],
  '场景钩子':['Scene hook','Accroche de scène','Szenen-Hook','Gancho de escena'],
  '痛点钩子':['Pain-point hook','Accroche par le problème','Problem-Hook','Gancho de problema'],
  '情绪钩子':['Emotional hook','Accroche émotionnelle','Emotions-Hook','Gancho emocional'],
  '信任钩子':['Trust hook','Accroche de confiance','Vertrauens-Hook','Gancho de confianza'],
  '对比钩子':['Comparison hook','Accroche comparative','Vergleichs-Hook','Gancho de comparación'],
  '互动钩子':['Engagement hook','Accroche interactive','Interaktions-Hook','Gancho de interacción'],
  '视觉/生理钩子':['Visual hook','Accroche visuelle','Visueller Hook','Gancho visual'],
  '文案钩子':['Copy hook','Accroche texte','Text-Hook','Gancho de texto'],
  '营销/促销钩子':['Promo hook','Accroche promotionnelle','Aktions-Hook','Gancho promocional'],
  '使用场景':['Usage scene','Scène d’usage','Nutzungsszene','Escena de uso'],
  '效果对比':['Before / after','Avant / après','Vorher / Nachher','Antes / después'],
  '证据链':['Proof point','Preuve','Nachweis','Prueba'],
  '美好呈现':['Aspirational shot','Plan désirable','Wunschbild','Plano aspiracional'],
  '产品定格':['Product hold','Plan produit fixe','Produkt-Standbild','Plano fijo del producto'],
  '限时优惠':['Limited-time offer','Offre limitée','Zeitlich begrenztes Angebot','Oferta por tiempo limitado'],
  '清库存':['Clearance','Déstockage','Abverkauf','Liquidación'],
  '赠品':['Free gift','Cadeau offert','Gratisgeschenk','Regalo'],
  '折扣':['Discount','Remise','Rabatt','Descuento'],
  '加购提醒':['Add to cart','Ajouter au panier','In den Warenkorb','Añadir al carrito'],
  '引导关注':['Follow for more','Abonnez-vous','Folgen Sie uns','Síguenos'],
  '引导下单或点击':['Tap to shop','Touchez pour acheter','Zum Shop tippen','Toca para comprar']
};

function lookup(text){
  const key=String(text??'').trim();
  return G[key]||null;
}
export function translate(text,lang){
  if(!text)return '';
  if(lang==='zh')return text;
  const hit=lookup(text);
  return hit?hit[ORDER.indexOf(lang)]:'';
}
export function localizeShots(shots,translations={}){
  const rows=shots.map((s,i)=>({i,...s,zh:{title:s.title||'',text:s.text||''},per:{}}));
  for(const row of rows){
    for(const [lang] of LANGS.filter(([l])=>l!=='zh')){
      const entry=translations[lang]?.[row.i];
      const title=entry?.title??translate(row.title,lang),text=entry?.text??translate(row.text,lang);
      row.per[lang]={title,text,status:title&&text?'ok':(title||text?'partial':'pending')};
    }
  }
  const total=rows.length,ok=rows.filter(r=>ORDER.every(l=>r.per[l].status==='ok')).length;
  return {rows,total,ok,missing:rows.filter(r=>ORDER.some(l=>r.per[l].status!=='ok')).map(r=>r.i)};
}
export function languageExport(recipe,product){
  const {rows,total,ok,missing}=localizeShots(recipe.integrated.shots,recipe.integrated.translations);
  return {
    kind:'meiying_multilingual_script',schema:'three-frequency-v1',
    generatedAt:new Date().toISOString(),
    recipe:{name:recipe.name,rev:recipe.rev,productRev:recipe.productRev},
    product:{name:product.name,size:product.size,material:product.material},
    languages:LANGS.map(([code,label])=>({code,label})),
    shots:rows.map(r=>({
      index:r.i+1,start:r.start,end:r.end,kind:r.kind,assetId:r.assetId,
      zh:{title:r.zh.title,text:r.zh.text},
      en:r.per.en,fr:r.per.fr,de:r.per.de,es:r.per.es,
      visual:r.visual,status:ORDER.every(l=>r.per[l].status==='ok')?'translated':'needs_review'
    })),
    coverage:{translated:ok,total,missingShotIndexes:missing.map(i=>i+1)},
    method:recipe.integrated.translationMethod||'glossary_template_no_ai',
    note:'优先使用已编辑或免费模型返回的翻译草稿，其次为术语表。空项待翻译；所有语言交付前需母语校对，画面描述未翻译。'
  };
}
