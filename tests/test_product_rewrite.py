import json,tempfile,unittest
from pathlib import Path
from pipeline.product_rewrite import validate_context,audit_result,execute_rewrite

def context():
 return {'requestId':'CREATE-test','productKey':'["OWN","UK"]','product':{'asin':'OWN','name':'我方猫砂盆','facts':[{'id':'P1','text':'我方容量65L，材质为ABS塑料','verified':True}], 'images':[{'id':'IMG01','url':'/own.png'}]},'references':[{'id':'H','kind':'H','text':'meet this product','visual':'完整产品','start':0,'end':3},{'id':'S','kind':'S','text':'80L stainless steel litter box','visual':'参考产品','start':3,'end':8},{'id':'C','kind':'C','text':'learn more','visual':'产品收尾','start':8,'end':11}],'segmentMatches':[{'referenceId':r,'factIds':['P1'] if r=='S' else [],'imageIds':['IMG01'],'note':''} for r in ['H','S','C']]}
def result():
 return {'requestId':'CREATE-test','productKey':'["OWN","UK"]','replacements':[{'referenceId':'S','attribute':'capacity','sourceValue':'80L','targetValue':'65L','factIds':['P1'],'evidence':'我方容量65L，材质为ABS塑料','action':'replace','note':'以我方容量替换参考容量'}],'shots':[{'id':r,'kind':r if r!='S' else 'S','title':r,'duration':4,'text':'A 65L litter box made of ABS plastic' if r=='S' else '', 'visual':'我方完整产品图','factIds':['P1'] if r=='S' else [],'imageIds':['IMG01'],'referenceIds':[r],'blockers':[]} for r in ['H','S','C']]}
class RewriteTests(unittest.TestCase):
 def test_block_partial_draft_and_preserve_single_call_diagnostics(self):
  with tempfile.TemporaryDirectory() as tmp:
   calls=[]
   def truncated(prompt,cancelled):
    calls.append(prompt)
    return '{"shots":[',{'finishReason':'length','usage':{'completion_tokens':8192,'completion_tokens_details':{'reasoning_tokens':7870}}}
   with self.assertRaisesRegex(ValueError,'7870'):
    execute_rewrite({'context':context()},Path(tmp),lambda x:None,lambda:False,truncated)
   self.assertEqual(len(calls),1)
   self.assertLess(calls[0].index('"shots"'),calls[0].index('"replacements"'))
   self.assertTrue((Path(tmp)/'provider-meta.json').exists())
   self.assertFalse((Path(tmp)/'rewrite-result.json').exists())
 def test_storyboard_rejects_invalid_plan_before_model_call(self):
  c={**context(),'adaptationVersion':2,'styleBrief':'柔光','visualMode':'still'}
  for t in [None,15,30,60]:validate_context({**c,'targetDuration':t})
  for t in [0,14,61,30.5,'30',True]:
   with self.assertRaisesRegex(ValueError,'成片时长'):validate_context({**c,'targetDuration':t})
  with self.assertRaisesRegex(ValueError,'统一风格'):validate_context({**c,'styleBrief':'  '})
  c['product']['facts'].append({'id':'P2','text':'ABS','verified':True})
  with self.assertRaisesRegex(ValueError,'未接入'):validate_context(c)

 def test_units_touching_chinese_match_same_english_units(self):
  from pipeline.product_rewrite import quantities
  self.assertEqual(quantities('90L空间、8.5L集便抽屉'),quantities('90L space, 8.5L waste drawer'))
  self.assertEqual(quantities('10W功率'),{(10.0,'w')})
 def test_model_label_and_unsupported_replacement_become_reviewable_blocked_draft(self):
  d=result();d['replacements'] += [{'referenceId':'H','attribute':'expression（钩子）','sourceValue':'meet this product','targetValue':'see our product','factIds':[],'evidence':'','action':'replace','note':'表达调整'},{'referenceId':'H','attribute':'appearance','sourceValue':'完整产品','targetValue':'我方颜色','factIds':[],'evidence':'','action':'replace','note':'没有事实依据'}]
  with tempfile.TemporaryDirectory() as tmp:
   actual=execute_rewrite({'context':context()},Path(tmp),lambda x:None,lambda:False,lambda *args:(json.dumps(d,ensure_ascii=False),{'finishReason':'stop'}))
   checked=json.loads(actual['raw']);self.assertEqual(checked['replacements'][1]['attribute'],'expression');self.assertEqual(checked['replacements'][2]['action'],'needs_confirmation');self.assertTrue(checked['shots'][0]['blockers']);self.assertTrue(checked['audit']['requiresHumanReview']);self.assertEqual(json.loads((Path(tmp)/'reply.txt').read_text(encoding='utf-8'))['replacements'][2]['action'],'replace')
 def test_existing_analysis_context_requires_verified_matched_inputs(self):
  validate_context(context());c=context();c['product']['facts'][0]['verified']=False
  with self.assertRaisesRegex(ValueError,'核实'):validate_context(c)
 def test_own_capacity_passes_reference_capacity_becomes_blocker(self):
  c=context();good=audit_result(result(),c);self.assertEqual(good['shots'][1]['blockers'],[])
  bad=result();bad['shots'][1]['text']='This 80L litter box';checked=audit_result(bad,c)
  self.assertTrue(checked['shots'][1]['blockers']);self.assertTrue(checked['audit']['requiresHumanReview'])
 def test_evidence_and_exact_mapping_cannot_be_fabricated(self):
  bad=result();bad['replacements'][0]['evidence']='容量80L'
  with self.assertRaisesRegex(ValueError,'依据'):audit_result(bad,context())
  bad=result();bad['shots'][1]['factIds']=[]
  with self.assertRaisesRegex(ValueError,'匹配'):audit_result(bad,context())
 def test_raw_return_archived_and_unreviewed_no_reverse_needed(self):
  with tempfile.TemporaryDirectory() as tmp:
   called=[]
   def chat(prompt,cancelled):called.append(prompt);return json.dumps(result(),ensure_ascii=False),{'model':'deepseek-flash','usage':{'total_tokens':20}}
   actual=execute_rewrite({'context':context()},Path(tmp),lambda x:None,lambda:False,chat)
   self.assertEqual(len(called),1);self.assertEqual(actual['method'],'product_attribute_rewrite_pending_review');self.assertTrue((Path(tmp)/'reply.txt').exists());self.assertNotIn('approved',json.loads(actual['raw']));self.assertIn('80L',called[0]);self.assertIn('65L',called[0])
 def test_hyphenated_capacity_and_wrong_material_are_blocked(self):
  bad=result();bad['shots'][1]['text']='An 80-litre stainless steel box'
  checked=audit_result(bad,context());self.assertGreaterEqual(len(checked['shots'][1]['blockers']),2)
 def test_requested_total_duration_is_checked_without_silently_stretching(self):
  c=context();c['targetDuration']=15;checked=audit_result(result(),c)
  self.assertTrue(checked['shots'][0]['blockers']);self.assertEqual(sum(s['duration'] for s in checked['shots']),12)
