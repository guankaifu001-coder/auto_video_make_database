import json
import unittest

from backend.graph import validate_graph, validate_storyboard, GraphError
from backend.provider import extract_response_text, ModelError


def workflow():
    return {
        'nodes': [
            {'id': 'brief', 'type': 'brief', 'data': {'text': '为猫爬架制作15秒视频'}},
            {'id': 'product', 'type': 'product', 'data': {'product_id': 'CTR26-1595'}},
            {'id': 'model', 'type': 'model', 'data': {'model': 'gpt-6.1-sol', 'languages': ['en']}},
            {'id': 'out', 'type': 'output', 'data': {}},
        ],
        'edges': [
            {'source': 'brief', 'sourceHandle': 'text', 'target': 'model', 'targetHandle': 'brief'},
            {'source': 'product', 'sourceHandle': 'context', 'target': 'model', 'targetHandle': 'context'},
            {'source': 'model', 'sourceHandle': 'storyboard', 'target': 'out', 'targetHandle': 'result'},
        ],
    }


def storyboard():
    return {'title': '产品介绍', 'product_id': 'CTR26-1595', 'duration_seconds': 15,
            'languages': {'en': {'voiceover': 'Meet this cat tree.', 'shots': [
                {'start': 0, 'end': 5, 'visual': '产品全貌', 'subtitle': 'Meet this cat tree.', 'voiceover': 'Meet this cat tree.'},
                {'start': 5, 'end': 15, 'visual': '实拍细节', 'subtitle': 'Take a closer look.', 'voiceover': 'Take a closer look.'},
            ]}}}


class GraphTests(unittest.TestCase):
    def test_connected_inputs_and_output_have_execution_order(self):
        order = validate_graph(workflow())
        self.assertLess(order.index('brief'), order.index('model'))
        self.assertLess(order.index('model'), order.index('out'))

    def test_disconnected_required_input_is_rejected(self):
        graph = workflow()
        graph['edges'] = graph['edges'][1:]
        with self.assertRaisesRegex(GraphError, '创作要求|brief'):
            validate_graph(graph)

    def test_text_cannot_connect_to_storyboard_port(self):
        graph = workflow()
        graph['edges'][-1]['source'] = 'brief'
        graph['edges'][-1]['sourceHandle'] = 'text'
        with self.assertRaisesRegex(GraphError, '类型'):
            validate_graph(graph)

    def test_cycle_is_rejected_before_model_submission(self):
        graph = workflow()
        graph['edges'].append({'source': 'model', 'sourceHandle': 'text', 'target': 'model', 'targetHandle': 'brief'})
        with self.assertRaises(GraphError):
            validate_graph(graph)

    def test_storyboard_has_contiguous_fifteen_seconds(self):
        self.assertEqual(validate_storyboard(storyboard(), ['en'])['duration_seconds'], 15)

    def test_storyboard_supports_arbitrary_contiguous_durations(self):
        for duration in (8, 30, 90, 720):
            data=storyboard();data['duration_seconds']=duration
            data['languages']['en']['shots'][-1]['end']=duration
            self.assertEqual(validate_storyboard(data,['en'])['duration_seconds'],duration)

    def test_overlong_or_missing_language_is_rejected(self):
        data = storyboard()
        data['languages']['en']['shots'][-1]['end'] = 16
        with self.assertRaises(GraphError):
            validate_storyboard(data, ['en'])
        with self.assertRaises(GraphError):
            validate_storyboard(storyboard(), ['en', 'fr'])

    def test_responses_text_is_extracted_without_reasoning(self):
        response = {'output': [
            {'type': 'reasoning', 'summary': [{'text': 'not a result'}]},
            {'type': 'message', 'content': [{'type': 'output_text', 'text': '{"title":"真实结果"}'}]},
        ]}
        self.assertEqual(json.loads(extract_response_text(response))['title'], '真实结果')

    def test_empty_model_output_is_failure_not_a_sample(self):
        with self.assertRaises(ModelError):
            extract_response_text({'output': []})


if __name__ == '__main__':
    unittest.main()
