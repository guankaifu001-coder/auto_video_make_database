import {createContext,memo,useContext} from 'react';
import {Handle,Position} from '@xyflow/react';
import {FileText,Package,Images,BrainCircuit,Clapperboard,Film,Plus,ArrowUpRight,Check,LoaderCircle,AlertCircle,Play} from 'lucide-react';
import {TYPES,PORT_COLORS,LANGUAGES} from './workflows';

export const StudioContext=createContext({});
const ICONS={brief:FileText,product:Package,assets:Images,model:BrainCircuit,output:FileText,videoPrompt:Clapperboard,videoModel:Film,videoOutput:Film};

function Ports({type,direction}) {
  return Object.entries(TYPES[type][direction==='target'?'inputs':'outputs']).map(([id,port])=><div key={id} className={`port-row ${direction}`}>
    <Handle type={direction} id={id} position={direction==='target'?Position.Left:Position.Right} style={{background:PORT_COLORS[port.type]}} aria-label={`${port.label}${direction==='target'?'输入':'输出'}端口`}/>
    <span>{direction==='target'&&port.required?<b className="required-dot">·</b>:null}{port.label}</span><small>{port.type}</small>
  </div>);
}

function NodeView({id,type,data,selected}) {
  const studio=useContext(StudioContext),Icon=ICONS[type];
  const status=studio.nodeStatuses?.[id]?.status;
  const result=studio.resultFor?.(id);
  return <div className={`studio-node node-${type} ${selected?'is-selected':''}`} data-node-id={id}>
    <header className="node-header"><span className="node-icon"><Icon size={16}/></span><strong>{data.label||TYPES[type].label}</strong><span className="node-kind">{type==='model'?'GPT':type==='videoModel'?'VIDEO':type==='output'?'OUTPUT':'INPUT'}</span></header>
    <div className="node-body">
      {type==='brief'||type==='videoPrompt'?<><p className="node-text">{data.text||'点击节点，填写你的创作要求…'}</p><button className="inline-link nodrag" onClick={()=>studio.edit(id)}>编辑输入 <ArrowUpRight size={12}/></button></>:null}
      {type==='product'?<><div className="product-name">{data.name||'填写产品名称'}</div><div className="tiny muted">{data.sku||'SKU 可自行填写'}</div><p className="node-text product-facts">{data.facts||'添加产品卖点、已知参数与使用边界。'}</p><button className="inline-link nodrag" onClick={()=>studio.edit(id)}>更换 / 编辑产品 <ArrowUpRight size={12}/></button></>:null}
      {type==='assets'?<><div className="node-image-grid">{(data.images||[]).slice(0,4).map((image,i)=><img src={image.url} key={image.id||i} alt={image.name||`参考图片${i+1}`}/>)}</div><button className="upload-node nodrag" onClick={()=>studio.upload(id)}><Plus size={16}/>{data.images?.length?'继续添加图片':'上传产品图片'}</button><span className="tiny muted">人工上传 · JPG / PNG / WebP</span></>:null}
      {type==='model'?<><div className="model-name"><span className="gpt-mark">G</span>{data.model||studio.connection?.model||'选择 GPT 模型'}</div><div className="model-summary">文案 <span>·</span> 视频脚本 <span>·</span> 分镜规划</div><div className="language-chips">{(data.languages||['en']).map(l=><span key={l}>{LANGUAGES[l]}</span>)}</div><button className="inline-link nodrag" onClick={()=>studio.edit(id)}>模型与提示词 <ArrowUpRight size={12}/></button></>:null}
      {type==='output'?result?<><div className="output-title">{result.title}</div><p className="node-text">{result.creative?.angle||Object.values(result.languages||{})[0]?.voiceover}</p><div className="output-language-count">{Object.keys(result.languages||{}).length} 个语言版本 · 15 秒分镜</div><button className="result-open nodrag" onClick={()=>studio.openResult()}>查看真实生成结果 <ArrowUpRight size={14}/></button></>:<div className="empty-node"><FileText size={25}/><span>文案、脚本与分镜会出现在这里</span><small>连接后运行 GPT 节点</small></div>:null}
      {type==='videoModel'?<><div className="model-name"><Film size={18}/>{data.model||'选择视频生成模型'}</div><div className="model-summary">{data.ratio} <span>·</span> {data.duration}s <span>·</span> {data.resolution}</div><div className="connection-note">视频服务尚未连接</div><button className="inline-link nodrag" onClick={()=>studio.edit(id)}>选择服务与参数 <ArrowUpRight size={12}/></button></>:null}
      {type==='videoOutput'?<div className="empty-node video-empty"><Play size={27}/><span>视频结果</span><small>连接视频服务后生成与播放</small></div>:null}
    </div>
    <div className="port-group"><Ports type={type} direction="target"/><Ports type={type} direction="source"/></div>
    <footer className={`node-footer ${status?.toLowerCase()||''}`}>{status==='RUNNING'?<LoaderCircle size={12} className="spin"/>:status==='SUCCEEDED'?<Check size={12}/>:status==='FAILED'?<AlertCircle size={12}/>:<span className="status-dot"/>}<span>{status==='RUNNING'?'正在真实运行':status==='SUCCEEDED'?'运行完成':status==='FAILED'?'运行失败':type==='videoModel'?'等待连接服务':type==='model'?'按画布连接读取输入':'可编辑'}</span>{type==='model'?<button className="nodrag" onClick={()=>studio.run()} disabled={studio.running} aria-label="运行文案流程"><Play size={12}/></button>:null}</footer>
  </div>;
}

const MemoNode=memo(NodeView);
export const nodeTypes=Object.fromEntries(Object.keys(TYPES).map(t=>[t,MemoNode]));
