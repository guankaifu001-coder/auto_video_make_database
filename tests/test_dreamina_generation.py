import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pipeline.workflow_store import WorkflowStore
from pipeline.dreamina_generation import DreaminaGeneration, quote_summary, validate_settings, media_checks


MODEL = {'model': 'seedance_2.5', 'displayName': '即梦 Seedance 2.5', 'modes': [
    {'name': 't2v', 'flags': [{'flag': '--duration', 'min': 4, 'max': 30, 'step': 1},
        {'flag': '--ratio', 'values': ['9:16']}, {'flag': '--resolution', 'values': ['720P']}],
     'references': {'min': 0, 'max': 0}},
    {'name': 'first_last_frame', 'flags': [{'flag': '--duration', 'min': 4, 'max': 30, 'step': 1},
        {'flag': '--ratio', 'values': ['9:16']}, {'flag': '--resolution', 'values': ['720P']}],
     'references': {'min': 1, 'max': 1, 'types': [{'mediaType': 'image', 'min': 1, 'max': 1}]}},
]}


class FakeCLI:
    def __init__(self):
        self.calls = []
        self.fail_submit = False
        self.state = 'running'

    def __call__(self, args, cancelled=lambda: False):
        self.calls.append(args)
        command = args[:2]
        if command == ['model', 'ls']:
            return {'items': [MODEL]}
        if command == ['auth', 'account']:
            return {'userId': 12, 'displayName': '测试账号', 'availableCredits': '100', 'teamSpaceDiscovery': {'status': 'known', 'hasTeamSpace': False}}
        if command == ['space', 'current']:
            return {'kind': 'personal', 'userId': '12'}
        if command == ['canvas', 'create']:
            return {'project': {'projectId': args[args.index('--project-id')+1], 'webUrl': 'https://jimeng.jianying.com/canvas/test'}}
        if command == ['node', 'create']:
            return {'node': {'nodeId': args[args.index('--node-id')+1]}}
        if command == ['resource', 'upload']:
            return {'resourceId': args[args.index('--resource-id')+1]}
        if command == ['node', 'quote']:
            return {'items': [{'nodeId': args[args.index('--node-id')+1], 'maxCredits': 20}], 'totalMaxCredits': 20,
                'draftVersion': 2, 'consumptionSubject': {'kind': 'personal', 'userId': '12'}}
        if command == ['node', 'confirm']:
            return {'creditConfirmationToken': 'never-persist-me', 'creditCeiling': 20}
        if command == ['node', 'run']:
            if self.fail_submit:
                raise RuntimeError('网络中断')
            return {'items': [{'nodeId': args[args.index('--node-id')+1], 'submitId': args[args.index('--submit-id')+1], 'state': 'accepted', 'resources': []}]}
        if command == ['operation', 'status']:
            return {'state': self.state, 'resources': []}
        raise AssertionError(args)


class GenerationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.store = WorkflowStore(Path(self.temp.name))
        self.cli = FakeCLI()
        self.manager = DreaminaGeneration(self.store, cli=self.cli, synchronous=True)
        self.payload = {'title': '测试片段', 'prompt': '产品静态展示，不改变产品外观', 'model': 'seedance_2.5',
            'mode': 't2v', 'duration': 5, 'ratio': '9:16', 'resolution': '720P', 'mediaIds': [], 'uploadConsent': True}

    def tearDown(self):
        self.temp.cleanup()

    def prepare(self):
        return self.manager.create(self.payload, 'test-key')

    def test_prepare_quotes_without_confirmation_or_generation(self):
        task = self.prepare()
        self.assertEqual(task['status'], 'awaiting_approval')
        self.assertEqual(task['quote']['totalMaxCredits'], 20)
        self.assertFalse(any(c[:2] in (['node', 'confirm'], ['node', 'run']) for c in self.cli.calls))

    def test_long_product_title_is_shortened_only_for_remote_canvas(self):
        self.payload['title']='完整商品标题与镜头名称'*7
        task=self.prepare()
        command=next(c for c in self.cli.calls if c[:2]==['canvas','create'])
        self.assertLessEqual(len(command[2]),30)
        self.assertEqual(task['settings']['title'],self.payload['title'])

    def test_refresh_preparation_recovers_original_identity_without_generation(self):
        task=self.prepare();task['status']='needs_attention';self.manager.save(task)
        recovered=self.manager.refresh(task['id'])
        self.assertEqual(recovered['id'],task['id'])
        self.assertEqual(recovered['projectId'],task['projectId'])
        self.assertEqual(recovered['status'],'awaiting_approval')
        self.assertFalse(any(c[:2] in (['node','confirm'],['node','run']) for c in self.cli.calls))

    def test_unknown_or_partial_price_is_not_zero(self):
        with self.assertRaises(ValueError):
            quote_summary({'items': [{'maxCredits': 0, 'error': {'code': 3}}], 'totalMaxCredits': 0})
        with self.assertRaises(ValueError):
            quote_summary({'items': [], 'totalMaxCredits': 0})

    def test_submission_requires_explicit_approval_and_current_quote(self):
        task = self.prepare()
        with self.assertRaises(ValueError):
            self.manager.submit(task['id'], {'approved': False, 'quoteFingerprint': task['quoteFingerprint'], 'creditCeiling': 20})
        with self.assertRaises(ValueError):
            self.manager.submit(task['id'], {'approved': True, 'quoteFingerprint': 'outdated', 'creditCeiling': 20})
        self.assertFalse(any(c[:2] == ['node', 'run'] for c in self.cli.calls))

    def test_repeated_approval_only_submits_once_and_token_never_persists(self):
        task = self.prepare()
        approval = {'approved': True, 'quoteFingerprint': task['quoteFingerprint'], 'creditCeiling': 20}
        self.manager.submit(task['id'], approval)
        self.manager.submit(task['id'], approval)
        self.assertEqual(sum(c[:2] == ['node', 'run'] for c in self.cli.calls), 1)
        with self.store.connect() as connection:
            raw = connection.execute('SELECT record FROM dreamina_generation_tasks').fetchone()[0]
        self.assertNotIn('never-persist-me', raw)

    def test_uncertain_submit_can_only_be_observed_not_replayed(self):
        task = self.prepare()
        self.cli.fail_submit = True
        approval = {'approved': True, 'quoteFingerprint': task['quoteFingerprint'], 'creditCeiling': 20}
        self.manager.submit(task['id'], approval)
        self.manager.submit(task['id'], approval)
        self.manager.refresh(task['id'])
        self.assertEqual(sum(c[:2] == ['node', 'run'] for c in self.cli.calls), 1)
        self.assertTrue(any(c[:2] == ['operation', 'status'] for c in self.cli.calls))

    def test_empty_resource_set_is_not_a_completed_video(self):
        task = self.prepare()
        self.manager.submit(task['id'], {'approved': True, 'quoteFingerprint': task['quoteFingerprint'], 'creditCeiling': 20})
        self.cli.state = 'succeeded'
        self.manager.refresh(task['id'])
        self.assertNotEqual(self.manager.get(task['id'])['status'], 'done')

    def test_completed_video_download_is_verified_and_archived_unreviewed(self):
        task = self.prepare()
        self.manager.submit(task['id'], {'approved': True, 'quoteFingerprint': task['quoteFingerprint'], 'creditCeiling': 20})
        original = self.cli
        def completed(args, cancelled=lambda: False):
            if args[:2] == ['operation', 'status']:
                return {'state': 'succeeded', 'resources': [{'resourceId': 'a-valid-resource', 'state': 'succeeded'}]}
            if args[:2] == ['resource', 'download']:
                Path(args[args.index('--output')+1]).write_bytes(b'fixture-video')
                return {'size': 13}
            return original(args, cancelled)
        self.manager.cli = completed
        with patch('pipeline.segment_store.probe_video', return_value={'duration': 5, 'width': 720, 'height': 1280, 'hasAudio': False}):
            self.manager.refresh(task['id'])
        task = self.manager.get(task['id'])
        self.assertEqual(task['status'], 'done')
        self.assertEqual(self.store.media(task['media']['id'])['mime'], 'video/mp4')
        self.assertNotIn('reviewed', task)
        self.assertIn('尚未人工审片', task['message'])

    def test_changed_price_returns_to_approval_without_confirming(self):
        task = self.prepare()
        original = self.cli
        def changed_quote(args, cancelled=lambda: False):
            data = original(args, cancelled)
            if args[:2] == ['node', 'quote']:
                data['totalMaxCredits'] = data['items'][0]['maxCredits'] = 30
            return data
        self.manager.cli = changed_quote
        self.manager.submit(task['id'], {'approved': True, 'quoteFingerprint': task['quoteFingerprint'], 'creditCeiling': 20})
        task = self.manager.get(task['id'])
        self.assertEqual(task['status'], 'awaiting_approval')
        self.assertEqual(task['quote']['totalMaxCredits'], 30)
        self.assertFalse(any(c[:2] == ['node', 'confirm'] for c in self.cli.calls))

    def test_completed_bound_task_attaches_once_and_remains_unreviewed(self):
        task = self.prepare()
        task.update(status='done', media={'id': 'downloaded-media'})
        task['settings']['segmentId'] = 'reviewed-segment'
        self.manager.save(task)
        with patch('pipeline.segment_store.SegmentStore.add_clip', return_value={'id': 'new-version', 'reviewed': False}) as attach:
            first = self.manager.refresh(task['id'])
            second = self.manager.refresh(task['id'])
        attach.assert_called_once_with('reviewed-segment', 'downloaded-media')
        self.assertEqual(first['clip'], second['clip'])
        self.assertFalse(second['clip']['reviewed'])

    def test_missing_consumption_subject_blocks_preparation(self):
        original = self.cli
        def missing_subject(args, cancelled=lambda: False):
            data = original(args, cancelled)
            if args[:2] == ['node', 'quote']:
                data.pop('consumptionSubject')
            return data
        self.manager.cli = missing_subject
        task = self.prepare()
        self.assertEqual(task['status'], 'needs_attention')
        self.assertFalse(task['submitAttempted'])

    def test_reusing_input_key_does_not_create_another_canvas(self):
        first = self.prepare()
        second = self.prepare()
        self.assertEqual(first['id'], second['id'])
        self.assertEqual(sum(c[:2] == ['canvas', 'create'] for c in self.cli.calls), 1)
        with self.assertRaises(ValueError):
            self.manager.create({**self.payload, 'prompt': '不同提示词'}, 'test-key')

    def test_model_limits_and_reference_type_checked_before_write(self):
        with self.assertRaises(ValueError):
            validate_settings({**self.payload, 'duration': 3}, [MODEL])
        with self.assertRaises(ValueError):
            validate_settings({**self.payload, 'mode': 'first_last_frame'}, [MODEL])
        self.assertFalse(any(c[:2] == ['canvas', 'create'] for c in self.cli.calls))

    def test_generated_media_mismatch_is_visible_not_silently_cropped(self):
        task = {'settings': {'ratio': '9:16', 'duration': 4}, 'metadata': {'width': 786, 'height': 1178, 'duration': 4.06}}
        result = media_checks(task)
        self.assertFalse(result['validation']['specificationMatched'])
        self.assertIn('画幅', result['validation']['warnings'][0])

    def test_account_change_blocks_approval(self):
        task = self.prepare()
        original = self.cli
        def other_account(args, cancelled=lambda: False):
            if args[:2] == ['auth', 'account']:
                return {'userId': 'other'}
            return original(args, cancelled)
        self.manager.cli = other_account
        with self.assertRaises(ValueError):
            self.manager.submit(task['id'], {'approved': True, 'quoteFingerprint': task['quoteFingerprint'], 'creditCeiling': 20})


if __name__ == '__main__':
    unittest.main()
