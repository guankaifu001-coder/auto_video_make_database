import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch, Mock
from pipeline import local_codex as service


class LocalWriter(unittest.TestCase):
    spec = {'requestId':'CREATE-0123abcd','productKey':'["B0F3DB3SX4","DE"]','shots':[{}]}
    task = '请为我方商品做短视频智能改编\n\n'+json.dumps(spec)

    def test_reject_non_tasks(self):
        for text in ('arbitrary', '请为我方商品做短视频智能改编\n\n{}', None):
            with self.assertRaises(ValueError):
                service.task_info(text)
        self.assertEqual(service.task_info(self.task), self.spec)

    def test_origin(self):
        h = Mock()
        h.headers = {'Host':'127.0.0.1:3017','Origin':'https://unrelated.invalid'}
        h.client_address = ('127.0.0.1',4000)
        service.handle(h, '/api/codex/script', 'POST')
        self.assertEqual(h.send.call_args.args[0],403)
        h.body.assert_not_called()

    def test_unsigned_cannot_run(self):
        with patch.object(service,'session',return_value={'ready':False,'message':'login'}), patch.object(service,'write_script') as run:
            with self.assertRaisesRegex(ValueError,'login'):
                service.submit(self.task)
            run.assert_not_called()

    def test_only_cli_stdin_and_valid_response(self):
        def fake(args,**kwargs):
            self.assertNotIn(self.task,args)
            self.assertIn(self.task.encode(),kwargs['input'])
            self.assertIn('read-only',args)
            self.assertIn('--ephemeral',args)
            Path(args[args.index('-o')+1]).write_text(json.dumps(self.spec),encoding='utf8')
            return subprocess.CompletedProcess(args,0)
        with patch.object(service,'executable',return_value='codex'),patch.object(subprocess,'run',side_effect=fake):
            self.assertEqual(json.loads(service.write_script(self.task,self.spec)),self.spec)
            with self.assertRaises(ValueError):
                service.write_script(self.task,dict(self.spec,productKey='different'))
