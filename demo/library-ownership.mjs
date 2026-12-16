const seedName=/^沙发素材研究\s*[·・-]?\s*第0?1批$/;
export function draftProjectName(product={}){return '未保存项目 · '+(product.name||product.asin||'商品视频草稿')+(product.asin?' · '+product.asin:'')+(product.market?' · '+product.market:'');}
export function resolveLibraryOwner(s){
 const product=s.product||{},saved=s.libraryProjectRecord||s.sharedProject||s.canvasCreation?.savedProject;
 const batch=s.batch||s.canvasCreation?.solutionName||'画布草稿';
 const inherited=seedName.test(batch)&&!/(沙发|sofa)/i.test(product.name||'');
 return {projectId:saved?.id||s.libraryProjectId||'local:'+JSON.stringify([batch,product.asin||'',product.market||'']),projectName:saved?.name||(!saved&&inherited?draftProjectName(product):batch),productAsin:product.asin||'',productName:product.name||'',market:product.market||'',projectKind:saved?'saved':'draft'};
}
export function captureLibraryOwner(s){
 if(!s.libraryProjectId&&!s.sharedProject?.id&&!s.canvasCreation?.savedProject?.id)s.libraryProjectId='draft-'+crypto.randomUUID();
 return resolveLibraryOwner(s);
}
