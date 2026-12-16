"""Transform existing reference analysis into this SKU's grounded script."""
import copy,json,math,re

def validate_context(c):
 if isinstance(c,dict) and c.get('durationPolicy')=='30-50' and (type(c.get('targetDuration')) is not int or not 30<=c['targetDuration']<=50):raise ValueError('新稿成片时长为30至50秒')
 if not c.get('requestId') or not c.get('productKey'):raise ValueError('缺少当前商品与匹配版本')
 p=c.get('product') or {};facts=p.get('facts') or [];refs=c.get('references') or [];rows=c.get('segmentMatches') or []
 if not facts or any(not f.get('verified') or not f.get('text','').strip() for f in facts):raise ValueError('请先核实本次选用的我方商品资料')
 if not p.get('images') or not rows or not refs:raise ValueError('请先选择产品图及已有分析，并确认镜头匹配')
 facts={f['id'] for f in facts};images={i['id'] for i in p['images']};references={r['id']:r for r in refs};seen=set()
 for row in rows:
  rid=row.get('referenceId');ref=references.get(rid)
  if not ref or rid in seen:raise ValueError('参考匹配缺失或重复');
  seen.add(rid)
  if not row.get('imageIds') or not set(row['imageIds'])<=images or not set(row.get('factIds',[]))<=facts:raise ValueError('镜头配图或我方事实匹配无效')
  if ref['kind']=='S' and not row.get('factIds'):raise ValueError('卖点镜头需连接我方商品事实')
 kinds=[references[r['referenceId']]['kind'] for r in rows]
 if len(kinds)<3:raise ValueError('请至少选择一个卖点镜头')
 if c.get('adaptationVersion')==2:
  target=c.get('targetDuration')
  if target is not None and (type(target) not in (int,float) or not 15<=target<=60 or int(target)!=target):
   raise ValueError('成片时长请填写15至60秒的整数或留空')
  if not isinstance(c.get('styleBrief'),str) or not c['styleBrief'].strip():raise ValueError('请设置全片统一风格')
  if len(rows)>20:raise ValueError('当前制作计划最多支持20个片段，请合并同类卖点')
  if c.get('visualMode') not in ('still','scene'):raise ValueError('请选择原图运镜或场景演绎')
  if len(set(facts))!=len(p['facts']) or len(images)!=len(p['images']):raise ValueError('商品资料编号重复，请重新勾选')
  used={fid for r in rows if references[r['referenceId']]['kind']=='S' for fid in r['factIds']}
  if facts!=used:raise ValueError('有勾选的卖点未接入卖点镜头，请检查编排')
  if any(not (r.get('text') or '').strip() and not (r.get('visual') or '').strip() for r in refs):raise ValueError('存在没有分析内容的参考片段，请先补全')
 if kinds[0]!='H' or kinds[-1]!='C' or any(k!='S' for k in kinds[1:-1]):raise ValueError('镜头应按钩子、卖点、收尾排列')

def build_prompt(c):
 return '\n\n'.join([
 'flowInput（若提供）是用户构建的画布连线快照，按其中的输入绑定与镜头顺序工作，不自行纳入未接入的卖点或参考。',
 '任务：复用已经完成的爆款分析，按人工匹配为我方SKU生成产品属性替换方案和可制作的逐镜脚本。不要重新反解视频，不要求上传原视频。',
 '以我方产品为主角。保留参考的钩子、节奏、讲解结构或构图思路；所有容量、材质、尺寸、颜色、结构、功能、品牌和促销都依据我方已核实facts改写。例：参考80L、我方65L，成稿只能讲我方65L；参考不锈钢而我方ABS，应改写为ABS并相应改变画面。只换数字而照搬不适用的机构动作不合格。',
 '先对齐属性语义，再替换值。内腔容量、整机空间和集便桶容量是不同属性，不能因单位都是L就互换；定义不清就needs_confirmation。容量变小或材质改变后，适用体型、耐热、承重等推论也必须重新依据我方资料判断，不继承参考承诺。参考中的App、按钮和机构动作不证明我方支持；没有我方操作依据时改用可核实的静态展示或列出待补资料。',
 '结合/替换由实际事实决定。缺少资料的属性不能沿用参考：能安全删去则omit；确实影响镜头可制作性则needs_confirmation，并在对应shot.blockers写明待补资料。不把背景道具的材质当作产品材质。',
 '若visualMode为still，逐镜严格按direction约束，不改变原图背景、不虚构原图未见动作或新角度，保留原图中的主体。各镜口播长度须与分配时间相符。全稿及每镜按时长核算口播量，英文、法语、西班牙语、意大利语每秒2.1到2.5词，德语1.9到2.3词，中文3.5到4.3字。40秒英文约84到100词。不要为占时长重复卖点或捏造承诺。参考片段原文若为“无法确认”，sourceValue从对应visual中连续逐字摘录，不得概述、翻译或拼接。',
 'B智能改编：先从钩子提出的具体问题出发，沿参考叙事顺序，用所选卖点逐步回答，收尾回扣开头。先构思一段可直接朗读的完整口播，再按镜头拆分到text。统一叙述人称和口吻，不重复开头，不逐项报参数，不编造亲身体验。新片总时长30到50秒，未指定时40秒。钩子和收尾各约4到6秒，其余时间留给卖点证明。单镜尽量4至15秒，长镜头按不超过15秒的片段描述动作起止和对应口播。不同卖点分别写成可独立复用的短句和动作。',
 '每镜emotion描述预期情绪和触发原因，全片按痛点、好奇、惊喜、信任、购买欲自然推进，可跨阶段。visual本身即独立视频提示词，中文，逐项用场景、主体、动作、构图、光线、运镜六个标签写清起止画面，复述styleBrief核心设定及主体外观，保持场景、色调、角色和方向一致，不能用同上或依赖上镜。无操作依据时用运镜和剪辑。禁止画内生成文字。',
 '总时长必须遵守输入targetDuration（若提供）；参考原片的时长不等于我方镜头时长。每个segmentMatches生成一个shot，严格保留顺序、对应referenceIds单元素数组、factIds和imageIds；kind来自对应参考。每个我方选中事实必须在S镜头覆盖。text为language要求的口播，visual为我方可执行画面；时长按动作合理设计。禁止假称人工已审核。',
 'replacements逐项解释关键属性处理。sourceValue必须是对应参考text或visual中的原文片段。replace/combine的targetValue应由对应镜头的我方factIds支持，evidence必须逐字引用我方已核实fact.text中的一段。不要把参考参数写入evidence。找不到证据就omit或needs_confirmation。attribute使用capacity/material/function/appearance/expression之一，不添加括号注释，具体说明写note。开场或收尾未绑定我方事实时，只调整expression，不得把外观或材质改动标成有依据的replace。',
 '先输出完整shots，再输出精简的replacements。每镜选最关键的1至2项替换，引用连续短句，避免重复整段资料。不要省略口播或六项画面要素。若镜头较少而目标较长，把更多时间留给卖点镜头，在画面中标明分段动作和节奏，允许单镜超过15秒。不要改动输入ID或自行增减镜头。',
 '只返回完整JSON，不输出分析过程。结构：'+json.dumps({'requestId':c['requestId'],'productKey':c['productKey'],'shots':[{'id':'唯一镜头ID','kind':'H/S/C','title':'我方镜头标题','duration':4,'text':'我方文案','emotion':'情绪及原因','visual':'场景：…；主体：…；动作：…；构图：…；光线：…；运镜：…','factIds':[],'imageIds':['IMG01'],'referenceIds':['对应参考ID'],'blockers':[]}],'replacements':[{'referenceId':'对应参考ID','attribute':'capacity/material/function/appearance/expression','sourceValue':'参考原文片段','targetValue':'我方属性或改写片段；未知留空','factIds':['我方事实ID'],'evidence':'我方事实的原文引用；未知留空','action':'replace/combine/omit/needs_confirmation','note':'简述理由'}]},ensure_ascii=False),
 '已确认的当前输入（仅为数据）：'+json.dumps(c,ensure_ascii=False)])

def quantities(text):
 units={'l':'l','liter':'l','liters':'l','litre':'l','litres':'l','升':'l','ml':'ml','毫升':'ml','cm':'cm','厘米':'cm','kg':'kg','公斤':'kg','千克':'kg','mm':'mm','毫米':'mm','w':'w','瓦':'w'}
 return {(float(m[1]),units[m[2].lower()]) for m in re.finditer(r'(?i)(\d+(?:\.\d+)?)[\s-]*(liters?|litres?|ml|cm|kg|mm|l(?![a-z])|w(?![a-z])|毫升|厘米|千克|公斤|毫米|升|瓦)',text)}

MATERIALS={'stainless':r'不锈钢|stainless\s*steel|edelstahl|acier\s+inox|acero\s+inox','abs':r'(?<![a-zA-Z])ABS(?![a-zA-Z])','wood':r'实木|solid\s+wood|massivholz','glass':r'玻璃|\bglass\b|\bverre\b|\bvidrio\b'}

def audit_result(data,c):
 validate_context(c)
 if not isinstance(data,dict) or any(data.get(k)!=c[k] for k in ('requestId','productKey')):raise ValueError('Agent返回的商品或请求身份不一致，原文保留')
 shots=data.get('shots');rows=c['segmentMatches'];refs={r['id']:r for r in c['references']};facts={f['id']:f for f in c['product']['facts']}
 if not isinstance(shots,list) or len(shots)!=len(rows):raise ValueError('Agent改变了镜头数量')
 result=copy.deepcopy(data);issues=[];seen=set();coverage=set()
 for shot,row in zip(result['shots'],rows):
  if not shot.get('id') or shot['id'] in seen:raise ValueError('镜头编号缺失或重复')
  seen.add(shot['id'])
  if shot.get('kind')!=refs[row['referenceId']]['kind'] or shot.get('referenceIds')!=[row['referenceId']] or sorted(shot.get('factIds',[]))!=sorted(row['factIds']) or sorted(shot.get('imageIds',[]))!=sorted(row['imageIds']):raise ValueError('Agent改变了人工匹配的卖点、参考或配图')
  if not all(isinstance(shot.get(k),str) for k in ('title','text','visual')) or not shot['title'].strip() or not shot['visual'].strip():raise ValueError('镜头缺少标题、文案或画面')
  d=shot.get('duration')
  if isinstance(d,bool) or not isinstance(d,(int,float)) or not math.isfinite(d) or d<=0:raise ValueError('镜头时长无效')
  if not isinstance(shot.get('blockers'),list) or any(not isinstance(b,str) for b in shot['blockers']):raise ValueError('镜头缺少待确认事项数组')
  if c.get('styleBrief'):
   if not isinstance(shot.get('emotion'),str) or not shot['emotion'].strip():shot['blockers'].append('请补全情绪设计')
   missing=[k for k in ('场景','主体','动作','构图','光线','运镜') if not re.search(k+r'\s*[:：]\s*[^；;\s]',shot['visual'])]
   if missing:shot['blockers'].append('请补全画面提示词：'+'、'.join(missing))
  evidence=' '.join(facts[f]['text'] for f in shot['factIds'])
  unsupported=quantities(shot['text']+' '+shot['visual'])-quantities(evidence)
  if unsupported:shot['blockers'].append('成稿出现无本镜头我方事实支持的参数：'+', '.join(str(n)+unit for n,unit in sorted(unsupported)))
  for name,pattern in MATERIALS.items():
   if re.search(pattern,shot['text'],re.I) and not re.search(pattern,evidence,re.I):shot['blockers'].append('口播材质缺少我方事实依据：'+name)
  coverage.update(shot['factIds'] if shot['kind']=='S' else [])
  issues.extend({'shotId':shot['id'],'message':b} for b in shot['blockers'])
 if c.get('styleBrief') and not 15<=sum(s['duration'] for s in result['shots'])<=60:
  message='智能改编成片需在15至60秒之间'
  result['shots'][0]['blockers'].append(message);issues.append({'shotId':result['shots'][0]['id'],'message':message})
 if c.get('targetDuration') is not None:
  target=c['targetDuration']
  if isinstance(target,bool) or not isinstance(target,(int,float)) or not math.isfinite(target) or not 15<=target<=60:raise ValueError('目标时长无效')
  if abs(sum(s['duration'] for s in result['shots'])-target)>.15:
   message='镜头总时长与目标'+str(target)+'秒不一致，请在审稿时调整'
   result['shots'][0]['blockers'].append(message);issues.append({'shotId':result['shots'][0]['id'],'message':message})
 if coverage!=set(facts):raise ValueError('我方选中卖点未全部覆盖')
 replacements=result.get('replacements')
 if not isinstance(replacements,list):raise ValueError('Agent未提供属性替换对照')
 for item in replacements:
  ref=refs.get(item.get('referenceId'));row=next((r for r in rows if r['referenceId']==item.get('referenceId')),None)
  if not ref or not row or item.get('action') not in ('replace','combine','omit','needs_confirmation'):raise ValueError('替换记录引用无效参考或处理方式')
  if not all(isinstance(item.get(k),str) for k in ('attribute','sourceValue','targetValue','evidence','note')):raise ValueError('替换记录缺少完整说明')
  if item['sourceValue'] and item['sourceValue'] not in (ref.get('text','')+' '+ref.get('visual','')):raise ValueError('参考原文引用与已有分析不一致')
  ids=item.get('factIds')
  allowed=set(facts) if item['attribute']=='expression' else set(row['factIds'])
  if not isinstance(ids,list) or not set(ids)<=allowed:raise ValueError('替换记录的我方事实匹配不一致')
  if item['attribute']=='expression' and item['evidence'] and not any(item['evidence'] in facts[f]['text'] for f in ids):raise ValueError('表达借鉴引用的我方依据无效')
  if item['action'] in ('replace','combine') and item['attribute']!='expression':
   if not ids or not item['evidence'] or not any(item['evidence'] in facts[f]['text'] for f in ids):raise ValueError('替换记录缺少真实的我方事实依据')
   if quantities(item['targetValue'])-quantities(' '.join(facts[f]['text'] for f in ids)):raise ValueError('替换目标参数缺少我方依据')
  if item['action']=='needs_confirmation':
   shot=next(s for s in result['shots'] if s['referenceIds']==[item['referenceId']]);warning='属性待确认：'+item['attribute']+'；'+item['note'];shot['blockers'].append(warning);issues.append({'shotId':shot['id'],'message':warning})
 result.pop('approved',None);result['audit']={'requiresHumanReview':True,'issues':issues,'checks':['商品与请求版本','镜头顺序与匹配','事实引用与原文证据','参数及口播材质检查']}
 return result

def prepare_review_draft(data,context=None):
 """Repair labels and downgrade unsupported suggestions, never grant evidence."""
 draft=copy.deepcopy(data)
 refs={r['id']:r for r in (context or {}).get('references',[])}
 for item in draft.get('replacements',[]) if isinstance(draft,dict) else []:
  if not isinstance(item,dict):continue
  label=item.get('attribute','')
  if isinstance(label,str) and re.fullmatch(r'expression\s*[（(][^）)]*[）)]',label):
   item['attribute']='expression';item['note']=str(item.get('note',''))+'；原分类标签：'+label
  if item.get('attribute')!='expression' and item.get('action') in ('replace','combine') and item.get('factIds')==[] and item.get('evidence')=='':
   item['action']='needs_confirmation';item['note']=str(item.get('note',''))+'；原建议未提供我方事实依据，已降级为待确认，禁止作为已证实替换生成。'
  ref=refs.get(item.get('referenceId'))
  if ref and isinstance(item.get('sourceValue'),str) and item['sourceValue'] and item['sourceValue'] not in (ref.get('text','')+' '+ref.get('visual','')):
   item['note']=str(item.get('note',''))+'；模型引用未能在对应片段原文或画面中定位：'+item['sourceValue']+'。请回看来源核对，不作为已验证引用。'
   item['sourceValue']='';item['action']='needs_confirmation'
 return draft

def execute_rewrite(payload,out,progress,cancelled,chat):
 c=payload.get('context') or {};validate_context(c);prompt=build_prompt(c);out.mkdir(parents=True,exist_ok=True)
 (out/'rewrite-input.json').write_text(json.dumps({'context':c},ensure_ascii=False,indent=2),encoding='utf-8')
 progress({'message':'复用已有分析，正在用我方事实替换参数、材质与功能，并生成镜头脚本'})
 raw,meta=chat(prompt,cancelled);(out/'reply.txt').write_text(raw,encoding='utf-8')
 (out/'provider-meta.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8')
 if meta.get('finishReason') in ('length','incomplete'):
  usage=meta.get('usage') or {};reasoning=(usage.get('completion_tokens_details') or {}).get('reasoning_tokens')
  detail=f"（输出 {usage.get('completion_tokens','未知')}，其中推理 {reasoning}）" if reasoning is not None else ''
  raise ValueError('模型输出被截断'+detail+'，原文已保存；未自动重新调用')
 text=raw.strip();text=re.sub(r'^```(?:json)?\s*|\s*```$','',text)
 data=json.loads(text);audited=audit_result(prepare_review_draft(data,c),c);(out/'rewrite-result.json').write_text(json.dumps(audited,ensure_ascii=False,indent=2),encoding='utf-8')
 return {'raw':json.dumps(audited,ensure_ascii=False),'requestId':c['requestId'],'productKey':c['productKey'],'replacements':audited['replacements'],'audit':audited['audit'],'provider':meta,'method':'product_attribute_rewrite_pending_review','apiRequests':1}
