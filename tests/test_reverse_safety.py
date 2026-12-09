import unittest
from pipeline.reverse_workflow import ensure_free_model,assert_free_selection,validate_analysis,PROMPT
from unittest.mock import MagicMock,patch
class EmptyLocator:
 def count(self): return 0
class NoModelPage:
 def get_by_text(self,*a,**k):return EmptyLocator()
 def wait_for_timeout(self,*a):pass
class ReverseSafetyTests(unittest.TestCase):
 def test_missing_free_model_stops(self):
  with self.assertRaisesRegex(RuntimeError,'免费|模型'):
   ensure_free_model(NoModelPage())
 def test_prompt_allows_missing_hook_and_cta(self):
  self.assertNotIn('0-4s 为 A',PROMPT)
  self.assertIn('未出现',PROMPT)
class AnalysisValidationTests(unittest.TestCase):
 def test_missing_cta_is_valid_but_unknown_label_or_bad_time_is_not(self):
  valid={'duration_seconds':10,'segments':[{'label':'B','start':0,'end':10}], 'hooks':[], 'cta':{'type':'无'}}
  validate_analysis(valid)
  for bad in [{'segments':[]},{'segments':[{'label':'D','start':0,'end':1}]},{'duration_seconds':2,'segments':[{'label':'B','start':0,'end':3}]}]:
   with self.assertRaises(ValueError):validate_analysis(bad)
 def test_numbered_selling_points_are_valid_without_changing_original_labels(self):
  a={'duration_seconds':6,'segments':[{'label':'B'+str(i+1),'start':i,'end':i+1} for i in range(5)]}
  validate_analysis(a)
  self.assertEqual(a['segments'][4]['label'],'B5')
  for label in ['B0','B-1','UNKNOWN','C2']:
   with self.assertRaises(ValueError):validate_analysis({'segments':[{'label':label,'start':0,'end':1}]})
 def test_zero_cost_evidence_required(self):
  page=MagicMock();selected=page.locator.return_value.filter.return_value;selected.count.return_value=1;selected.nth.return_value.is_visible.return_value=True
  with patch('pipeline.reverse_workflow._visible',side_effect=[False,False]):
   with self.assertRaisesRegex(RuntimeError,'0积分'):assert_free_selection(page)
  with patch('pipeline.reverse_workflow._visible',return_value=True):
   with self.assertRaisesRegex(RuntimeError,'消耗积分'):assert_free_selection(page)
  with patch('pipeline.reverse_workflow._visible',side_effect=[False,True]):assert_free_selection(page)
if __name__=='__main__':unittest.main()

