import tempfile,unittest,subprocess,json
from pathlib import Path
from PIL import Image
from pipeline.workflow_render import render_video
class RenderTests(unittest.TestCase):
 def test_render_accepts_more_than_sixty_seconds(self):
  from pipeline.workflow_store import WorkflowStore
  from pipeline.workflow_executor import Executor
  from pipeline.segment_store import probe_video
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);image=root/'owned.png';Image.new('RGB',(90,160),(220,210,190)).save(image)
   store=WorkflowStore(root/'store');media=store.add_media(image.name,'image/png',image.read_bytes())
   job=store.create_job('render',{'shots':[{'start':0,'end':61,'mediaId':media['id']}]})
   result=Executor(store)(job,lambda x:None,lambda:False)
   self.assertEqual(result['duration'],61)
   self.assertAlmostEqual(probe_video(store.root/'outputs'/job['id']/'video.mp4')['duration'],61,delta=.1)
 def test_real_portrait_mp4_and_no_competitor_fallback(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);image=root/'owned.png';Image.new('RGB',(90,160),(220,210,190)).save(image)
   payload={'shots':[{'start':0,'end':1,'mediaPath':str(image),'kind':'image','text':'Own product\nSecond line'}]}
   output=render_video(payload,root,lambda d:None,lambda:False,allowed_root=root)
   self.assertTrue((root/output['file']).exists());self.assertGreater((root/output['file']).stat().st_size,1000)
   with self.assertRaisesRegex(ValueError,'我方素材'):render_video({'shots':[{'start':0,'end':1,'sourceUrl':'https://competitor/video.mp4'}]},root,lambda d:None,lambda:False,allowed_root=root)
 def test_overlong_audio_is_rejected_before_encoding(self):
  import wave
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);audio=root/'long.wav'
   with wave.open(str(audio),'wb') as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(8000);f.writeframes(b'\x00\x00'*16000)
   with self.assertRaisesRegex(ValueError,'配音超过'):
    render_video({'shots':[{'start':0,'end':1}],'audioPath':str(audio)},root,lambda d:None,lambda:False,root)
 def test_clip_audio_is_preserved_and_missing_audio_padded_with_caption(self):
  from pipeline.workflow_render import encoder
  from pipeline.segment_store import probe_video
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);a=root/'audio.mp4';b=root/'silent.mp4'
   subprocess.run([encoder(),'-y','-loglevel','error','-f','lavfi','-i','color=c=red:s=90x160:r=24','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','2','-c:v','libx264','-preset','ultrafast','-c:a','aac',str(a)],check=True)
   subprocess.run([encoder(),'-y','-loglevel','error','-f','lavfi','-i','color=c=blue:s=90x160:r=24','-t','2','-c:v','libx264','-preset','ultrafast',str(b)],check=True)
   render_video({'keepClipAudio':True,'shots':[{'start':0,'end':1,'mediaPath':str(a),'kind':'video','hasAudio':True,'noLoop':True,'text':'First'},{'start':1,'end':2,'mediaPath':str(b),'kind':'video','hasAudio':False,'noLoop':True,'text':'Second'}]},root/'out',lambda x:None,lambda:False,root)
   meta=probe_video(root/'out/video.mp4');self.assertTrue(meta['hasAudio']);self.assertAlmostEqual(meta['duration'],2,delta=.1)
if __name__=='__main__':unittest.main()
