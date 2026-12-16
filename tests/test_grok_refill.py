"""Six-step workflow. Only synthetic pixels and temporary local storage."""
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from PIL import Image
from pipeline.clip_library import ClipLibrary
from pipeline.grok_web import stage_files
from pipeline.segment_store import SegmentStore
from pipeline.video_package import list_packages
from pipeline.workflow_store import WorkflowStore
from pipeline.workflow_render import encoder


class RefillTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = WorkflowStore(Path(tmp.name))
        self.segments = SegmentStore(self.store)
        self.library = ClipLibrary(self.store)
        photos = []
        for key, colour in [('IMG01', 'red'), ('IMG02', 'green'), ('IMG06', 'blue')]:
            buf = io.BytesIO()
            Image.new('RGB', (32, 64), colour).save(buf, format='PNG')
            media = self.store.add_media(key, 'image/png', buf.getvalue())
            photos.append(dict(name=key, mediaId=media['id']))
        shots = [dict(id='SH01', kind='S', title='收纳', visual='推近桌面', text='Storage',
                      duration=15, factIds=[], imageIds=['IMG01','IMG06'], firstImage='IMG06'),
                 dict(id='SH02', kind='S', title='灯镜', visual='平移至镜框', text='LED',
                      duration=15, factIds=[], imageIds=['IMG02'], firstImage='IMG02')]
        takes = [dict(first=img, duration=d, kind='S', sourceId=shot['id'], text=shot['text'],
                      prompt='只用 '+img) for shot, img in zip(shots, ['IMG06','IMG02']) for d in [8,7]]
        self.data = dict(images=photos, grokOnly=True, includePhotos=True, site='DE',
                         board=dict(sku='VANITY', language='en-GB', shots=shots), text='Full script', takes=takes)

    def test_hand_off_saves_all_images_and_named_script_files(self):
        folder = Path(stage_files(self.store, self.data)['savedPath'])
        self.assertEqual(len(list((folder/'商品图').glob('*.jpg'))), 3)
        self.assertEqual(len(list((folder/'脚本').glob('*'))), 3)
        self.assertEqual((folder/'G01.jpg').read_bytes(), (folder/'商品图/IMG06.jpg').read_bytes())
        self.assertEqual((folder/'G04.txt').read_text('utf8'), '只用 IMG02')
        self.assertFalse(list(folder.rglob('*.zip')))
        item = list_packages(self.store)[0]
        self.assertEqual((item['takeCount'],item['fileCount']), (4,14))
        self.assertEqual(item['refill']['takes'][1]['title'], '收纳')
        self.assertEqual(item['refill']['takes'][1]['image'], 'IMG06')

    def test_refuse_wrong_image_and_reordered_or_retimed_takes(self):
        takes = self.data['takes']
        def invalid(rows):
            with self.assertRaises(ValueError):
                stage_files(self.store, dict(self.data, takes=rows))
        invalid([dict(takes[0], first='IMG02', prompt='IMG02'),*takes[1:]])
        invalid([dict(takes[0], prompt='IMG01'),*takes[1:]])
        invalid([takes[0],takes[2],takes[1],takes[3]])
        invalid([dict(takes[0],duration=7),takes[1],dict(takes[2],duration=9),takes[3]])
        self.assertEqual(list_packages(self.store), [])

    def test_owned_clips_product_check_review_optional_boundaries_and_final(self):
        saved = stage_files(self.store,self.data)
        src = self.store.root/'clip.mp4'
        subprocess.run([encoder(), '-loglevel','error','-f','lavfi','-i','color=c=blue:s=108x192:d=30',
                        '-c:v','libx264','-pix_fmt','yuv420p',str(src)], check=True)
        media = self.store.add_media('G02.mp4','video/mp4',src.read_bytes())
        data = dict(sku='VANITY',site='DE',role='S',title='G02 收纳',owned=True,mediaId=media['id'])
        linked = dict(data,planName=saved['fileName'],take='G02')
        with self.assertRaises(ValueError):
            self.library.add_owned(dict(linked,sku='OTHER'))
        clip = self.library.add_owned(linked)
        self.assertEqual(clip['source']['image'],'IMG06')
        self.assertEqual(self.library.add_owned(linked)['id'],clip['id'])
        payload = dict(libraryMix=True,confirmed=True,productKey=clip['productKey'],
                       rows=[dict(clipId=clip['id'],duration=30)])
        with self.assertRaises(ValueError):
            self.segments.mix_payload(payload)
        self.segments.review_clip(clip['id'],True,'核对可见画面和声音')
        self.assertEqual(self.segments.mix_payload(payload)['shots'][0]['end'],30)
        with self.assertRaises(ValueError):
            self.segments.mix_payload(dict(payload,productKey='["VANITY","UK"]'))
        final = self.library.add_owned(dict(data,role='F',title='外部剪辑'))
        self.assertTrue((self.library.root/final['relativePath']).is_file())
        self.assertIn('04_成片',final['relativePath'])
        results = self.library.mixes(self.library.items(save=True))
        self.assertEqual([x['id'] for x in results],[final['id']])
        self.assertNotIn('subtitleUrl',results[0])

    def test_queue_labels_exact_video_counts_without_full_responses(self):
        job = self.store.create_job('catalog_batch',dict(items=[dict(videoId='A'),dict(videoId='B')]))
        self.store.update_job(job['id'],status='done',partial=dict(projectId='p',count=3,videos=[
            dict(ok=True,videoId='A',analysis=dict(segments=[{},{}]),raw='do not publish'),
            dict(ok=True,videoId='B',analysis=dict(segments=[{}])),
            dict(ok=False,videoId='C',analysis=dict(segments=[{}]))]))
        row = self.store.batch_records()[0]
        self.assertEqual(row['videoCounts'],{'A':2,'B':1})
        self.assertNotIn('do not publish',json.dumps(row))
