"""Free installed Windows speech voices; files only, no sound-device playback."""
import json,subprocess,wave
from pathlib import Path
SCRIPT=Path(__file__).with_name('speech.ps1')
def command(**values):
 quote=lambda v:"'"+str(v).replace("'","''")+"'"
 code=';'.join('$'+k+'='+('$true' if v is True else '$false' if v is False else str(v) if isinstance(v,int) else quote(v)) for k,v in values.items())+';\n'+SCRIPT.read_text(encoding='utf-8-sig').split('\n',1)[1]
 return ['powershell','-NoProfile','-Command',code]
def voices():
 r=subprocess.run(command(List=True),capture_output=True,timeout=20)
 if r.returncode:raise RuntimeError('当前系统没有可调用的本地语音，请上传口播音频')
 value=json.loads(r.stdout.decode('utf-8-sig'));return value if isinstance(value,list) else [value]
def synthesize(payload,out,progress,cancelled,store):
 from pipeline.workflow_jobs import Cancelled
 text=payload.get('text','').strip();name=payload.get('voice','');rate=int(payload.get('rate',0))
 if not text or len(text)>5000 or not -4<=rate<=4:raise ValueError('口播为空、过长或语速无效')
 if name not in [v['name'] for v in voices()]:raise ValueError('请选择可用的本地语音')
 textfile=out/'voiceover.txt';textfile.write_text(text,encoding='utf-8');target=out/'voiceover.wav'
 with (out/'speech.log').open('wb') as log:
  proc=subprocess.Popen(command(List=False,TextPath=textfile,OutputPath=target,VoiceName=name,Rate=rate),stdout=log,stderr=log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  import time
  while proc.poll() is None:
   if cancelled():proc.terminate();proc.wait();raise Cancelled('配音任务已取消')
   time.sleep(.1)
  if proc.returncode:raise RuntimeError('系统语音生成失败，请选择其他语音或上传音频')
 with wave.open(str(target)) as audio:duration=audio.getnframes()/audio.getframerate()
 media=store.add_media('voiceover.wav','audio/wav',target.read_bytes())
 return {'media':media,'audioUrl':media['url'],'duration':round(duration,2),'voice':name,'rate':rate,'recipeId':payload.get('recipeId'),'scriptHash':payload.get('scriptHash'),'warning':'口播超过当前剧本时长，请增加镜头时长、缩短文案或调整语速后再合成' if isinstance(payload.get('duration'),(int,float)) and payload['duration']>0 and duration>payload['duration']+.15 else '', 'method':'windows_sapi_local_free','paidCalls':0}
