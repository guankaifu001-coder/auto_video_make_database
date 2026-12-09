import {useState} from 'react';
import {X,Download,ArrowRight,FileText,Clock,CheckCircle2,ExternalLink} from 'lucide-react';
import {LANGUAGES,asMarkdown} from './workflows';
import {download} from './api';

export default function ResultPanel({run,onClose,onSendToVideo,onLoadRun}) {
  const [tab,setTab]=useState('plan'),[language,setLanguage]=useState('en');
  const record=run?.record,result=Object.values(record?.results||{})[0];
  const calls=record?.model_calls||[],last=calls[calls.length-1];
  const lang=result?.languages?.[language]?language:Object.keys(result?.languages||{})[0];
  const variant=result?.languages?.[lang];
  return <aside className="result-panel" aria-label="生成结果面板">
    <header><div><FileText size={18}/><strong>生成结果</strong>{run?.stale?<span className="pill warning">输入已修改</span>:result?<span className="pill success">真实输出</span>:null}</div><button className="icon-button" onClick={onClose} aria-label="关闭结果面板"><X size={18}/></button></header>
    {result?<><div className="result-intro"><h2>{result.title}</h2><div className="result-meta"><CheckCircle2 size={12}/>{last?.model||'模型结果'}<span>·</span><Clock size={12}/>{((last?.elapsed_ms||0)/1000).toFixed(1)}s</div>{last?.usage?.total_tokens?<p className="tiny muted">实际用量 {last.usage.total_tokens.toLocaleString()} tokens</p>:null}{run.stale?<p className="notice">当前输入与本次结果不同。重跑后查看新的结果。</p>:null}</div><div className="result-tabs">{[['plan','创意规划'],['copy','文案'],['shots','分镜脚本'],['raw','原始结果']].map(([key,label])=><button key={key} className={tab===key?'active':''} onClick={()=>setTab(key)}>{label}</button>)}</div><div className="result-scroll">
      {tab==='plan'?<div className="creative-plan">{Object.entries({audience:'目标受众',angle:'创意角度',hook:'开场钩子',style:'表达风格',notes:'事实与素材说明'}).map(([key,label])=>result.creative?.[key]?<section key={key}><h3>{label}</h3><p>{result.creative[key]}</p></section>:null)}<div className="notice">这是脚本与分镜规划，尚未生成视频或配音。</div></div>:null}
      {tab!=='plan'&&tab!=='raw'?<div className="result-languages">{Object.keys(result.languages).map(l=><button key={l} className={lang===l?'active':''} onClick={()=>setLanguage(l)}>{LANGUAGES[l]||l}</button>)}</div>:null}
      {tab==='copy'?<div className="copy-result"><h2>{variant?.copy?.headline||result.title}</h2><p>{variant?.copy?.description||variant?.voiceover}</p><div className="hashtags">{(variant?.copy?.hashtags||[]).join(' ')}</div><h3>口播文案</h3><p>{variant?.voiceover}</p></div>:null}
      {tab==='shots'?<div className="shot-list">{variant?.shots?.map((shot,i)=><article key={i}><div className="shot-heading"><strong>镜头 {i+1}</strong><span>{shot.start}–{shot.end}s</span></div><p>{shot.visual}</p><label>字幕</label><p className="shot-subtitle">{shot.subtitle}</p><label>口播</label><p>{shot.voiceover}</p>{shot.asset_hint?<small>素材：{shot.asset_hint}</small>:null}</article>)}</div>:null}
      {tab==='raw'?<><div className="tiny muted">响应 ID：{last?.response_id||'—'}</div><pre>{JSON.stringify(result,null,2)}</pre></>:null}
    </div><footer className="result-actions"><button className="button" onClick={()=>download('脚本与分镜.md',asMarkdown(result),'text/markdown;charset=utf-8')}><Download size={14}/>导出脚本</button><button className="button" onClick={()=>download('分镜规划.json',JSON.stringify(result,null,2))}>JSON</button><button className="button primary" onClick={()=>onSendToVideo(result,lang)}>用于视频流程 <ArrowRight size={14}/></button></footer></>:<div className="empty-result"><FileText size={35}/><h3>等待你的第一个结果</h3><p>修改产品和创作要求，连接节点，然后运行 GPT。</p>{record?.error?<div className="error-box">{record.error}</div>:null}{last?.text?<details><summary>查看模型原始返回</summary><pre>{last.text}</pre></details>:null}</div>}
    <details className="run-details"><summary>运行记录 {record?.id?.slice(0,8)||''}</summary><div>{(record?.logs||[]).map((log,i)=><p key={i}><span>{new Date(log.time).toLocaleTimeString()}</span>{log.message}</p>)}</div></details>
  </aside>;
}
