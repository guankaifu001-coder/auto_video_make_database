"""Creation scripts use the same confirmed prompt as manual handoff."""
import json

def execute_script(payload, out, progress, cancelled, chat):
 context=payload.get('context') or {};prompt=payload.get('prompt')
 if not isinstance(prompt,str) or not prompt.strip() or len(prompt)>250000:
  raise ValueError('脚本任务内容缺失或过大')
 if not context.get('requestId') or not context.get('productKey'):
  raise ValueError('缺少已确认的匹配身份')
 (out/'generation-packet.json').write_text(json.dumps(payload,ensure_ascii=False,indent=2),encoding='utf-8')
 progress({'message':'正在通过即梦生成已确认匹配的脚本'})
 raw=chat(prompt,cancelled)
 (out/'reply.txt').write_text(raw,encoding='utf-8')
 decoder=json.JSONDecoder();data=None
 for i,c in enumerate(raw):
  if c!='{':continue
  try:candidate,_=decoder.raw_decode(raw[i:])
  except ValueError:continue
  if isinstance(candidate,dict) and 'shots' in candidate:data=candidate;break
 if not data:raise ValueError('返回缺少镜头脚本；原文保留在任务记录')
 if any(data.get(k)!=context[k] for k in ('requestId','productKey')):
  raise ValueError('脚本返回身份不一致；原文已保留')
 if not isinstance(data.get('shots'),list) or not data['shots']:
  raise ValueError('脚本返回没有有效镜头')
 return {'raw':raw,'requestId':context['requestId'],'productKey':context['productKey'],'method':'jimeng_automatic_script_pending_review','paidCalls':0}
