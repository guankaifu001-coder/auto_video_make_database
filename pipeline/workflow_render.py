"""Free local MP4 composition, exclusively from explicitly attached owned media."""
import json,subprocess,time,math
from pathlib import Path
from pipeline.workflow_jobs import Cancelled

def encoder():
 import imageio_ffmpeg
 return imageio_ffmpeg.get_ffmpeg_exe()
def run_encoder(args,cancelled):
 import tempfile
 with tempfile.TemporaryFile() as log:
  proc=subprocess.Popen([encoder(),'-y','-hide_banner','-loglevel','error',*args],stdout=log,stderr=log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  while proc.poll() is None:
   if cancelled():proc.terminate();proc.wait();raise Cancelled('视频合成已取消')
   time.sleep(.1)
  if proc.returncode:log.seek(0);raise RuntimeError('视频编码失败：'+log.read().decode('utf-8',errors='replace')[-1600:])
def safe_file(value,root):
 path=Path(value).resolve();root=Path(root).resolve()
 if not path.is_relative_to(root) or not path.is_file():raise ValueError('媒体不属于已上传的我方素材')
 return path

def render_video(payload,output,progress,cancelled,allowed_root):
 output=Path(output);output.mkdir(parents=True,exist_ok=True);shots=payload.get('shots') or []
 if not shots:raise ValueError('请先整合脚本并绑定我方素材')
 audio=payload.get('audioPath')
 if audio:
  import re
  audio=safe_file(audio,allowed_root)
  probe=subprocess.run([encoder(),'-hide_banner','-i',str(audio)],capture_output=True,timeout=20,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  match=re.search(r'Duration: (\d+):(\d+):(\d+(?:\.\d+)?)',probe.stderr.decode('utf-8',errors='replace'))
  if not match:raise ValueError('无法读取配音时长，请重新上传有效音频')
  length=int(match[1])*3600+int(match[2])*60+float(match[3])
  total=float(shots[-1]['end'])
  if length>total+.15:raise ValueError('配音超过脚本时长，请缩短文案或加快语速，避免截断')
 clips=[];timepoint=0
 for index,shot in enumerate(shots):
  start,end=float(shot['start']),float(shot['end']);duration=end-start
  if not all(math.isfinite(v) for v in (start,end,duration)) or abs(start-timepoint)>.02 or duration<=0:raise ValueError('镜头时间必须是连续的有效正数')
  timepoint=end
  if not shot.get('mediaPath'):raise ValueError(f'第{index+1}镜缺少我方素材，不会用竞品原片替代')
  media=safe_file(shot['mediaPath'],allowed_root);clip=output/f'clip-{index}.mp4';kind=shot.get('kind','video')
  args=['-loop','1'] if kind=='image' else ([] if shot.get('noLoop') else ['-stream_loop','-1'])
  if shot.get('inPoint'):args+=['-ss',str(shot['inPoint'])]
  args+=['-i',str(media),'-t',str(duration),'-vf','scale=576:1024:force_original_aspect_ratio=decrease,pad=576:1024:(ow-iw)/2:(oh-ih)/2:color=white,setsar=1','-r','24','-an','-c:v','libx264','-preset','ultrafast','-crf','23','-pix_fmt','yuv420p',str(clip)]
  if payload.get('keepClipAudio'):
   args.remove('-an')
   if not shot.get('hasAudio'):
    index=args.index('-t');args[index:index]=['-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000']
   args[-1:-1]=['-map','0:v','-map','0:a:0' if shot.get('hasAudio') else '1:a:0','-c:a','aac','-ar','48000','-ac','2','-af','apad','-shortest']
  subtitle=shot.get('text','').strip()
  if subtitle:
   from PIL import Image,ImageDraw,ImageFont
   font_path=Path('C:/Windows/Fonts/msyh.ttc');font=ImageFont.truetype(str(font_path),25) if font_path.exists() else ImageFont.load_default()
   overlay=Image.new('RGBA',(576,1024));draw=ImageDraw.Draw(overlay);lines=[];line=''
   for char in subtitle:
    if char=='\n' or draw.textlength(line+char,font=font)>510:lines.append(line);line='' if char=='\n' else char
    else:line+=char
   if line:lines.append(line)
   if len(lines)>5:raise ValueError(f'第{index+1}镜字幕超过5行，请缩短文案后重试')
   height=len(lines)*37+24;draw.rounded_rectangle((16,984-height,560,984),radius=9,fill=(0,0,0,160))
   for n,line in enumerate(lines):draw.text((288,996-height+n*37),line,font=font,anchor='mt',fill='white')
   caption=output/f'caption-{index}.png';overlay.save(caption)
   input_end=args.index('-f') if payload.get('keepClipAudio') and not shot.get('hasAudio') else args.index('-t');args=args[:input_end]+['-i',str(caption)]+args[input_end:]
   if payload.get('keepClipAudio') and not shot.get('hasAudio'):
    args=[('2:a:0' if x=='1:a:0' else x) for x in args]
   filter_index=args.index('-vf');vf=args[filter_index+1];suffix='[captioned]' if payload.get('keepClipAudio') else '';args[filter_index:filter_index+2]=['-filter_complex',f'[0:v]{vf}[base];[base][1:v]overlay=0:0:format=auto'+suffix]
   if payload.get('keepClipAudio'):args=[('[captioned]' if x=='0:v' else x) for x in args]
  run_encoder(args,cancelled);clips.append(clip);progress({'message':f'已合成{index+1}/{len(shots)}镜','completed':index+1,'total':len(shots)})
 concat=output/'concat.txt';concat.write_text(''.join("file '"+p.name+"'\n" for p in clips),encoding='utf-8');target=output/'video.mp4'
 args=['-f','concat','-safe','0','-i',str(concat)]
 audio=payload.get('audioPath')
 if audio:args+=['-i',str(safe_file(audio,allowed_root)),'-map','0:v','-map','1:a','-c:a','aac','-af','apad','-t',str(timepoint)]
 args+=['-c:v','copy','-movflags','+faststart',str(target)];run_encoder(args,cancelled)
 def stamp(value):
  ms=round(float(value)*1000);return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'
 (output/'subtitles.srt').write_text('\n\n'.join(f'{i+1}\n{stamp(s["start"])} --> {stamp(s["end"])}\n{s.get("text","")}' for i,s in enumerate(shots)),encoding='utf-8')
 return {'file':'video.mp4','subtitles':'subtitles.srt','duration':timepoint,'width':576,'height':1024,'method':'owned_media_local_ffmpeg','audio':'uploaded' if audio else 'original_clips' if payload.get('keepClipAudio') else 'silent','paidCalls':0}
