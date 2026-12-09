export const LANGUAGES = {en:'英语',fr:'法语',de:'德语',es:'西班牙语'};
export const PORT_COLORS = {text:'#4e82d8',product:'#8c71bc',images:'#bd8640',storyboard:'#218e8b',video:'#be7452'};
export const TYPES = {
  brief:{label:'创作输入',inputs:{},outputs:{text:{type:'text',label:'创作要求'}}},
  product:{label:'产品信息',inputs:{},outputs:{context:{type:'product',label:'产品资料'}}},
  assets:{label:'参考图片',inputs:{},outputs:{images:{type:'images',label:'参考图片'}}},
  model:{label:'GPT 文案与策划',inputs:{brief:{type:'text',label:'创作要求',required:true},context:{type:'product',label:'产品资料'},images:{type:'images',label:'参考图片'}},outputs:{storyboard:{type:'storyboard',label:'脚本分镜'},text:{type:'text',label:'原始文本'}}},
  output:{label:'文案与分镜结果',inputs:{result:{type:'storyboard',label:'脚本分镜',required:true}},outputs:{}},
  videoPrompt:{label:'视频提示词',inputs:{},outputs:{text:{type:'text',label:'镜头提示词'}}},
  videoModel:{label:'视频生成',inputs:{images:{type:'images',label:'参考图片',required:true},prompt:{type:'text',label:'镜头提示词',required:true}},outputs:{video:{type:'video',label:'生成视频'}}},
  videoOutput:{label:'视频结果',inputs:{video:{type:'video',label:'生成视频',required:true}},outputs:{}},
};
const node = (id,type,x,y,data={}) => ({id,type,position:{x,y},data});
const edge = (id,source,sourceHandle,target,targetHandle) => ({id,source,sourceHandle,target,targetHandle,type:'smoothstep'});

export function initialWorkflows() {
  return {
    text:{revision:1,nodes:[
      node('brief-1','brief',35,65,{text:'为这款猫爬架策划一条 15 秒 TikTok 竖屏视频。先吸引注意，再展示产品全貌和结构细节，最后给出自然的行动引导。语气简洁，避免夸大功效。'}),
      node('product-1','product',35,340,{name:'猫爬架 1595',sku:'CTR26-1595',facts:'产品类别：猫爬架。现有产品组装实拍、部件平铺实拍与规格书引用。承重、尺寸、材质和使用效果尚未核实，不得编造。',source:'verified_sample'}),
      node('model-1','model',410,170,{model:'',languages:['en'],instructions:'面向产品内容营销，先提供创意方向，再生成当地语言的文案、旁白和镜头规划。'}),
      node('output-1','output',800,175,{}),
    ],edges:[edge('e-brief','brief-1','text','model-1','brief'),edge('e-context','product-1','context','model-1','context'),edge('e-result','model-1','storyboard','output-1','result')]},
    video:{revision:1,nodes:[
      node('images-1','assets',35,50,{images:[]}),
      node('video-prompt-1','videoPrompt',35,340,{text:'镜头缓慢推进，保持上传图片中的产品结构与颜色，主体完整呈现。'}),
      node('video-model-1','videoModel',410,150,{provider:'待选择',model:'',duration:15,ratio:'9:16',resolution:'1080p',mode:'image-to-video'}),
      node('video-output-1','videoOutput',800,175,{}),
    ],edges:[edge('e-images','images-1','images','video-model-1','images'),edge('e-prompt','video-prompt-1','text','video-model-1','prompt'),edge('e-video','video-model-1','video','video-output-1','video')]},
  };
}

export function createNode(type, position) {
  const defaults={brief:{text:''},product:{name:'',sku:'',facts:'',source:'user_input'},assets:{images:[]},model:{model:'',languages:['en'],instructions:''},videoPrompt:{text:''},videoModel:{provider:'待选择',model:'',duration:15,ratio:'9:16',resolution:'1080p'},output:{},videoOutput:{}};
  return node(`${type}-${crypto.randomUUID().slice(0,8)}`,type,position.x,position.y,defaults[type]);
}

export function connectionProblem(connection,nodes,edges) {
  const source=nodes.find(n=>n.id===connection.source),target=nodes.find(n=>n.id===connection.target);
  if(!source||!target) return '节点不存在';
  if(source.id===target.id) return '不能连接节点自身';
  const out=TYPES[source.type].outputs[connection.sourceHandle],input=TYPES[target.type].inputs[connection.targetHandle];
  if(!out||!input) return '请选择标明名称的输入、输出端口';
  if(out.type!==input.type) return `类型不匹配：${out.label}不能连接${input.label}`;
  if(edges.some(e=>e.target===target.id&&e.targetHandle===connection.targetHandle))return '该输入端口已有来源，请先删除原连线';
  const visited=new Set();
  function reaches(id){if(id===source.id)return true;if(visited.has(id))return false;visited.add(id);return edges.filter(e=>e.source===id).some(e=>reaches(e.target));}
  if(reaches(target.id))return '这条连线会形成循环';
  return null;
}

export function asMarkdown(result) {
  const lines=[`# ${result.title}`,'',`产品：${result.product_id || ''} · 15 秒`,''];
  if(result.creative)for(const [key,label] of Object.entries({angle:'创意角度',audience:'目标受众',hook:'开场钩子',style:'风格',notes:'核验与素材说明'})){if(result.creative[key])lines.push(`**${label}**：${result.creative[key]}`,'');}
  for(const [lang,data] of Object.entries(result.languages || {})){
    lines.push(`## ${LANGUAGES[lang]||lang}`,'',data.copy?.headline || '',data.copy?.description || '',(data.copy?.hashtags||[]).join(' '),'',`旁白：${data.voiceover}`,'');
    for(const shot of data.shots||[])lines.push(`### ${shot.start}–${shot.end}s`,shot.visual,`字幕：${shot.subtitle}`,`口播：${shot.voiceover}`,`素材：${shot.asset_hint||''}`,'');
  }return lines.join('\n');
}
