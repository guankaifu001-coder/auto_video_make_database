import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock,patch
from PIL import Image
from pipeline import grok_browser as browser, grok_photos as photos, grok_reverse as reverse
from pipeline.workflow_store import WorkflowStore
from pipeline.workflow_jobs import AwaitingReply,NeedsAttention

class GrokAutomation(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.store=WorkflowStore(Path(self.tmp.name))
        self.item=dict(videoId='7688742768520350998',url='https://live.kalowave.cn/video/7688742768520350998.mp4')
        self.valid=dict(videoId=self.item['videoId'],analysisId='task-x',segments=[dict(label='B',start=0,end=3,visual='展示梳妆台',evidence='画面可见镜面')])

    def test_no_wrong_clip_or_template(self):
        payload={'items':[self.item],'provider':'grok-web','confirmGrokWeb':True}
        reverse.validate_source(payload)
        for fields in (dict(confirmGrokWeb=False),dict(items=[self.item]*2),dict(items=[dict(self.item,url=self.item['url']+'?q=x')])):
            with self.assertRaises(ValueError):reverse.validate_source({**payload,**fields})
        self.assertIsNone(browser.parse_block(reverse.prompt(self.item,'task-x'),'task-x'))
        self.assertIsNone(browser.parse_block(json.dumps(self.valid),'task-y'))
        reverse.validate_reply(self.valid,'task-x',self.item)
        for change in [dict(segments=[]),dict(videoId='99'),dict(segments=[dict(self.valid['segments'][0],visual='实际画面与动作')])]:
            with self.assertRaises(NeedsAttention):
                reverse.validate_reply({**self.valid,**change},'task-x',self.item)

    def test_stable_observations_and_no_resend_after_browser_loss(self):
        page=Mock(url='https://grok.com/c/abcdef')
        page.get_by_text.return_value.first.is_visible.return_value=False
        page.locator.return_value.count.return_value=0
        page.locator.return_value.all_inner_texts.return_value=[json.dumps(self.valid)]
        marker=dict(token='task-x',key='test',conversation=page.url,sentAt=browser.time.time())
        root=self.store.root
        browser.save(root/'sent.json',marker)
        web=Mock(active_pages={'test':page})
        page.is_closed.return_value=False
        with patch.object(browser,'send_once') as submit:
            with self.assertRaises(AwaitingReply):browser.tick(web,root,marker,lambda x:None,lambda:False)
            data,_=browser.tick(web,root,marker,lambda x:None,lambda:False)
            self.assertEqual(data,self.valid)
            self.assertEqual(browser.tick(web,root,marker,lambda x:None,lambda:False)[0],data)
            submit.assert_not_called()
            web.background_page.assert_not_called()

    def test_closed_or_unconfirmed_conversation_does_not_resend(self):
        marker=dict(token='task-x',key='test',conversation='',sentAt=0)
        browser.save(self.store.root/'sent.json',marker)
        web=Mock(active_pages={})
        with self.assertRaises(NeedsAttention):
            browser.tick(web,self.store.root,marker,lambda x:None,lambda:False)
        web.background_page.assert_not_called()
        page=Mock(url='https://grok.com/c/abcdef')
        with self.assertRaises(NeedsAttention):browser.observe(page,self.store.root,marker,lambda x:None)
        self.assertFalse(browser.conversation('https://grok.com.invalid/c/abcdef'))

    def test_numbered_image_folder_pins_and_review(self):
        images=[]
        for i in range(7):
            img=io.BytesIO()
            Image.new('RGB',(12,24),(i,50,130)).save(img,'PNG')
            mid=self.store.add_media('own.png','image/png',img.getvalue())['id']
            images.append({'name':f'IMG{i+1:02}','mediaId':mid})
        spec=dict(sku='P1',site='DE',images=images,takes=[dict(id='G01',options=[i['name'] for i in images],duration=8,lock='IMG02')])
        packet=photos.prepare(self.store,spec)
        folder=Path(packet['savedPath'])
        self.assertEqual(len(list(folder.glob('*.jpg'))),2)
        self.assertNotIn(images[0]['mediaId'],packet['prompt'])
        self.assertEqual(photos.prepare(self.store,spec)['id'],packet['id'])
        first=next(folder.glob('*.txt'))
        first.write_text('manual',encoding='utf8')
        self.assertNotEqual(photos.prepare(self.store,spec)['savedPath'],str(folder))
        self.assertEqual(first.read_text(encoding='utf8'),'manual')
        base=dict(id='G01',first='IMG02',refs=['IMG05'],visual='从桌面向左移动至抽屉正面停住。',reason='可见抽屉')
        def check(**updates):
            return photos.handle(self.store,'photo-check',dict(id=packet['id'],reply=dict(analysisId=packet['token'],takes=[{**base,**updates}])))
        self.assertEqual(check()['takes'][0]['first'],'IMG02')
        for bad in [dict(first='IMG03'),dict(refs=['IMG08']),dict(id='G04'),dict(blocked='需换图'),dict(visual='只用 IMG01 错误图片'),dict(reason='')]:
            with self.assertRaises(ValueError):check(**bad)
        req={'id':packet['id']}
        with self.assertRaises(ValueError):photos.handle(self.store,'photo-start',req)
        req['confirmed']=True
        self.assertEqual(photos.handle(self.store,'photo-start',req),photos.handle(self.store,'photo-start',req))
        job=self.store.claim_next('default')
        self.assertEqual(job['kind'],'grok_photos')
        self.store.defer_reply(job['id'])
        self.assertIsNone(self.store.claim_next('default'))

if __name__=='__main__':
    unittest.main()
