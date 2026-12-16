"""Isolated subprocess for one reverse operation; cancellable without losing prior results."""
import argparse,json
from pathlib import Path
from pipeline import reverse_workflow as rw
from pipeline.reverse_tab import open_background_tab

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--queue');ap.add_argument('--output');ap.add_argument('--metered-once',action='store_true');ap.add_argument('--dispatch-only',action='store_true');args=ap.parse_args();rw.ANALYSES=Path(args.output)
 item=json.loads(Path(args.queue).read_text(encoding='utf-8'))['items'][0]
 try:
  from playwright.sync_api import sync_playwright
  with sync_playwright() as p:
   browser=p.chromium.connect_over_cdp(rw.CDP,timeout=10000);page=open_background_tab(browser.contexts[0])
   try:
    rw.analyze_one(page,item,force=True,shots_dir=rw.ANALYSES,metered_once=args.metered_once,dispatch_only=args.dispatch_only)
   except (Exception,SystemExit):
    if not (rw.ANALYSES/'submitted.json').exists():page.close()
    raise
   else:
    if not args.dispatch_only:page.close()
 except (Exception,SystemExit) as exc:
  attention=isinstance(exc,(RuntimeError,SystemExit)) or type(exc).__module__.startswith('playwright')
  message=str(exc) if isinstance(exc,(RuntimeError,SystemExit)) else ('请检查独立即梦窗口和网页状态。'+str(exc)[:150])
  data={'video_id':item['videoId'],'video_url':item['url'],'policy_version':2,'ok':False,'analysis':{},'needs_attention':attention,'failed_reason':message}
  (rw.ANALYSES/f"{item['videoId']}.json").write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
if __name__=='__main__':main()
