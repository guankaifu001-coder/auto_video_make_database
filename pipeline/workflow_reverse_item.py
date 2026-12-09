"""Isolated subprocess for one reverse operation; cancellable without losing prior results."""
import argparse,json
from pathlib import Path
from pipeline import reverse_workflow as rw

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--queue');ap.add_argument('--output');args=ap.parse_args();rw.ANALYSES=Path(args.output)
 item=json.loads(Path(args.queue).read_text(encoding='utf-8'))['items'][0]
 try:
  from playwright.sync_api import sync_playwright
  with sync_playwright() as p:
   browser=p.chromium.connect_over_cdp(rw.CDP,timeout=10000);page=browser.contexts[0].new_page()
   try:rw.analyze_one(page,item,force=True,shots_dir=rw.ANALYSES)
   finally:page.close()
 except (Exception,SystemExit) as exc:
  attention=isinstance(exc,(RuntimeError,SystemExit)) or type(exc).__module__.startswith('playwright')
  message=('请打开独立即梦窗口，确认登录和免费模型后重试。' if attention else '')+str(exc)
  data={'video_id':item['videoId'],'video_url':item['url'],'policy_version':2,'ok':False,'analysis':{},'needs_attention':attention,'failed_reason':message}
  (rw.ANALYSES/f"{item['videoId']}.json").write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
if __name__=='__main__':main()
