import json
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from pipeline.catalog_batch import submit, authorize_one
from pipeline.reverse_workflow import bound_analysis
from pipeline.workflow_executor import Executor
from pipeline.workflow_jobs import JobRunner, NeedsAttention
from pipeline.workflow_store import WorkflowStore


def item(num='1234567890123456789', parsed=True):
    data = dict(url=f'https://live.kalowave.cn/video/{num}.mp4', videoId=num, title='参考素材')
    if parsed:
        data['analysis'] = {'segments':[{'label':l, 'start':i, 'end':i+1, 'visual':'参考画面'} for i,l in enumerate('ABC')]}
    return data


def payload(asin='CAT123', market='UK', items=None):
    return dict(product=dict(name='我方商品'+asin, asin=asin, market=market, images=['own'+asin], facts=[]), items=items or [item()])


class CatalogBatchTests(unittest.TestCase):
    def setUp(self):
        td=tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        self.store=WorkflowStore(Path(td.name),job_table='jobs_v4')
        self.executor=Executor(self.store)

    def run_job(self,job):
        def update(p):
            self.store.update_job(job['id'],partial=p)
        return self.executor(job,update,lambda:False)

    def test_identity_and_provider_restrictions(self):
        data=payload()
        first=submit(self.store,data)
        self.assertEqual(first['id'],submit(self.store,data)['id'])
        for value in [dict(data,retryOf='a'),dict(data,oneRequest='a'),payload(items=[item(),item()]),
                      payload(items=[dict(item(parsed=False),url='https://my-site.invalid/123.mp4')])]:
            with self.assertRaises(ValueError):
                submit(self.store,value)
        self.assertIsNone(self.store.claim_next('default'))
        self.assertEqual(first['id'],self.store.claim_next('catalog')['id'])
        submit(self.store,payload(items=[item('9876543210123456789')]))
        de=submit(self.store,payload(market='DE'))
        self.assertEqual(de['id'],self.store.claim_next('catalog')['id'])
        self.assertIsNone(self.store.claim_next('catalog'))

    def test_different_products_reuse_only_reference(self):
        a=self.run_job(submit(self.store,payload()))
        b=self.run_job(submit(self.store,payload('OTHER','DE',[item(parsed=False)])))
        self.assertNotEqual(a['projectId'],b['projectId'])
        for entry,asin in ((a,'CAT123'),(b,'OTHER')):
            state=self.store.get_project(entry['projectId'])['state']
            self.assertEqual([seg['kind'] for seg in state['library']],list('HSC'))
            self.assertFalse(any(seg['confirmed'] for seg in state['library']))
            self.assertEqual(state['product']['images'],['own'+asin])
            self.assertEqual(state['libraryProjectId'],entry['projectId'])
            self.assertEqual(entry['reused'],1)
            self.assertEqual(self.store.get_project(entry['projectId'])['revision'],1)

    @patch('pipeline.catalog_batch.browser_ready',return_value=False)
    def test_offline_partial_and_retry(self,_):
        missing=item('9876543210123456789',False)
        job=submit(self.store,payload(items=[missing,item()]))
        with self.assertRaises(NeedsAttention):
            self.run_job(job)
        partial=self.store.get_job(job['id'])['partial']
        self.assertEqual(partial['completed'],1)
        self.assertEqual(partial['count'],3)
        self.store.update_job(job['id'],status='needs_attention')
        retry=self.store.retry_job(job['id'])
        self.store.cache_reference(missing['url'],item()['analysis'],'')
        outcome=self.run_job(retry)
        self.assertEqual(outcome['count'],6)
        self.assertEqual(self.store.get_project(outcome['projectId'])['state']['sources'][0]['url'],missing['url'])
        self.assertEqual(len(self.store.get_project(partial['projectId'])['state']['library']),3)

    def test_one_consent_is_bound_and_not_inherited(self):
        source=item(parsed=False)
        job=submit(self.store,payload(items=[source]))
        self.store.update_job(job['id'],status='needs_attention',error='未确认0积分')
        with self.assertRaises(ValueError):
            authorize_one(self.store,job['id'],'wrong')
        approved=authorize_one(self.store,job['id'],source['videoId'])
        self.assertEqual(approved['id'],authorize_one(self.store,job['id'],source['videoId'])['id'])
        self.store.update_job(approved['id'],status='failed')
        self.assertNotIn('oneRequest',self.store.retry_job(approved['id'])['payload'])

    def test_stale_or_foreign_analysis_cannot_enter(self):
        data=dict(item()['analysis'],analysisId='REV-123',videoId='video')
        self.assertFalse(bound_analysis(json.dumps(data),'REV-124','video'))
        self.assertFalse(bound_analysis(json.dumps(data),'REV-123','other'))
        self.assertEqual(bound_analysis(json.dumps(data),'REV-123','video'),data)
        self.assertFalse(bound_analysis('{"rows":[]}','REV-123','video'))

    @patch('pipeline.catalog_batch.browser_ready',return_value=True)
    def test_parallel_same_video_has_one_call(self,_):
        jobs=[submit(self.store,payload(n,items=[item(parsed=False)])) for n in ['A','B']]
        def reverse(*args):
            time.sleep(.08)
            return {'results':[dict(item(),ok=True)]}
        with patch.object(self.executor,'reverse',side_effect=reverse) as fn:
            with ThreadPoolExecutor(2) as pool:
                results=list(pool.map(self.run_job,jobs))
            self.assertEqual(fn.call_count,1)
        self.assertEqual(sum(r['reused'] for r in results),1)

    def test_workers_run_two_skus_and_keep_regular_queue(self):
        jobs=[submit(self.store,payload(asin)) for asin in ['A','B','C','D']]
        normal=self.store.create_job('mix',{})
        lock=threading.Lock()
        live=set()
        peak=[]
        def work(job,progress,cancel):
            if job['kind']=='mix':return {}
            with lock:
                live.add(job['id'])
                peak.append(len(live))
            time.sleep(.2)
            with lock:live.remove(job['id'])
            return {}
        runner=JobRunner(self.store,work)
        runner.start()
        try:
            end=time.time()+5
            while time.time()<end and not all(self.store.get_job(j['id'])['status']=='done' for j in jobs+[normal]):
                time.sleep(.04)
        finally:runner.stop()
        self.assertEqual(max(peak),2)
        self.assertTrue(all(self.store.get_job(j['id'])['status']=='done' for j in jobs+[normal]))

    def test_video_api_requires_consent_and_does_not_leak_product(self):
        from pipeline import video_understanding as api
        import os
        from io import BytesIO
        sent=[]
        def respond(request,timeout):
            body=json.loads(request.data)
            sent.append(body)
            content=body['messages'][0]['content']
            identity=json.loads(content[-1]['text'].split('保留字符串原值 ')[-1])
            analysis={**item()['analysis'],**identity}
            return BytesIO(json.dumps({'choices':[{'message':{'content':json.dumps(analysis)}}]}).encode())
        env={'MEIYING_VIDEO_API_BASE':'https://example.invalid/v1','MEIYING_VIDEO_API_KEY':'localhost-test-only','MEIYING_VIDEO_API_MODEL':'video-understanding'}
        with patch.dict(os.environ,env),patch('urllib.request.build_opener') as opener:
            opener.return_value.open.side_effect=respond
            spec=api.status()
            self.assertNotIn('key',spec)
            data=dict(payload(items=[item(parsed=False)]),videoApi=spec)
            with self.assertRaises(ValueError):
                submit(self.store,data)
            job=submit(self.store,{**data,'confirmVideoApi':True})
            self.assertEqual(self.run_job(job)['count'],3)
            self.assertEqual(len(sent),1)
            self.assertNotIn('CAT123',json.dumps(sent))
            self.assertEqual(sent[0]['messages'][0]['content'][0]['video_url']['url'],item()['url'])
            self.store.update_job(job['id'],status='needs_attention')
            with self.assertRaises(ValueError):self.store.retry_job(job['id'])

    def test_raw_account_balance_is_not_operation_price(self):
        from playwright.sync_api import sync_playwright
        from pipeline.reverse_workflow import assert_free_selection
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            try:
                page=browser.new_page()
                html='<span class="lv-select-view-value">GLM 5.3 Flash</span><aside>余额 0 积分</aside>'
                page.set_content(html+'<div role="tooltip">111k Token/积分</div>')
                with self.assertRaises(RuntimeError):assert_free_selection(page)
                page.set_content(html+'<div role="tooltip"><span>本次消耗 0 积分</span></div>')
                assert_free_selection(page)
                page.set_content(html+'<div role="tooltip">本次消耗 2 积分</div>')
                with self.assertRaises(RuntimeError):assert_free_selection(page)
            finally:browser.close()

    @patch('pipeline.catalog_batch.browser_ready',return_value=True)
    def test_slow_item_releases_worker_and_resumes_without_new_submission(self,_):
        from pipeline.workflow_jobs import AwaitingReply
        from pipeline.reverse_recovery import receipt
        old=item()
        slow=item('9876543210123456789',False)
        a=submit(self.store,payload(items=[old,slow]))
        self.assertEqual(self.store.claim_next('catalog')['id'],a['id'])
        def dispatch(sub,out,*_):
            folder=out/'item-0'
            folder.mkdir()
            (folder/'submitted.json').write_text(json.dumps({'videoId':slow['videoId'],'analysisId':'REV-1'}))
            raise AwaitingReply('等待即梦')
        with patch.object(self.executor,'reverse',side_effect=dispatch) as send:
            with self.assertRaises(AwaitingReply):
                self.run_job(a)
            self.store.defer_reply(a['id'])
            job=self.store.get_job(a['id'])
            first=job['partial']['projectId']
            self.assertEqual(job['status'],'waiting_reply')
            self.assertEqual(len(self.store.get_project(first)['state']['library']),3)
            second=submit(self.store,payload('FAST',items=[old]))
            self.assertEqual(self.store.claim_next('catalog')['id'],second['id'])
            self.assertEqual(self.run_job(second)['count'],3)
            duplicate=submit(self.store,payload('DUPLICATE',items=[slow]))
            with self.assertRaises(AwaitingReply):
                self.run_job(duplicate)
            folder,token=receipt(self.store,job,slow)
            answer=dict(old['analysis'],analysisId=token,videoId=slow['videoId'])
            (folder/'response.txt').write_text(json.dumps(answer),encoding='utf-8')
            result=self.run_job(job)
            self.assertEqual(result['count'],6)
            self.assertNotEqual(first,result['projectId'])
            self.assertEqual(len(self.store.get_project(first)['state']['library']),3)
            self.assertEqual(self.run_job(duplicate)['reused'],1)
            self.assertEqual(send.call_count,1)
