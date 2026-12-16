export function libraryImageUrl(payload,resolveImage,mediaUrl,base){
 const raw=payload.mediaId?mediaUrl(payload.mediaId):payload.url||payload.images?.[0]||'';
 if(!raw)return '';
 // Cache keys are exact original URLs, including their unencoded Chinese path.
 let image=resolveImage(raw)||raw;
 if(image===raw){try{image=resolveImage(decodeURI(raw))||raw;}catch{}}
 try{const url=new URL(image,base);return ['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}
}
