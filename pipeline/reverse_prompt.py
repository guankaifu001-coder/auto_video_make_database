"""One prompt contract shared with manual handoff and browser copy actions."""
import json
from pathlib import Path
TEMPLATE=json.loads((Path(__file__).resolve().parent.parent/'demo/reverse-prompt.json').read_text(encoding='utf-8'))
def reference_analysis_prompt(url,title='',identity=None):
 reference={'url':str(url),'title':str(title)}
 schema=TEMPLATE['schema']
 if identity:
  schema={**identity,**schema}
  reference.update(identity)
 return '\n\n'.join([TEMPLATE['intro'],'请新建独立对话后分析；无法读取视频就说明失败，不套用其他素材。','参考视频（标题仅为背景，不是证据）：',json.dumps(reference,ensure_ascii=False,separators=(',',':')),*[f'{i+1}. {r}' for i,r in enumerate(TEMPLATE['rules'])],'严格按以下结构返回JSON（示例内容必须替换为真实观察）：',json.dumps(schema,ensure_ascii=False,indent=2)])
