import tempfile, unittest
from pathlib import Path

from pipeline.dreamina_bridge import sync_canvas
from pipeline.dreamina_canvas_flow import verify_links, video_parts
from pipeline.workflow_jobs import NeedsAttention


class GraphTests(unittest.TestCase):
    def test_split_only_if_the_actual_model_needs_it(self):
        rule = {'min':4, 'max':30}
        self.assertEqual([r[-1] for r in video_parts({'duration':29},rule)],[29])
        self.assertEqual([r[-1] for r in video_parts({'duration':60},rule)],[30,30])

    def test_missing_wire_or_frozen_ref_is_not_a_live_link(self):
        for kind,ids in [('res',['a']),('node',[])]:
            with self.assertRaises(NeedsAttention):
                verify_links({'generation':{'references':[{'kind':kind,'id':'a'}]},'upstreamNodeIds':ids},['a'])

    def test_reuse_existing_nodes_attach_only_relevant_facts_and_never_run(self):
        calls=[];nodes={}
        def cli(args,cancelled):
            calls.append(args)
            val=lambda k: args[args.index(k)+1]
            if args[:2]==['model','ls']:
                flags=[{'flag':'--duration','min':4,'max':30},{'flag':'--resolution','values':['720p']},{'flag':'--ratio','values':['9:16']}]
                return {'items':[{'model':'seedance_2.5','modes':[{'name':'m2v','flags':flags}]}]}
            pid=val('--project-id')
            if args[0]=='canvas':return {'project':{'projectId':pid,'webUrl':'https://jimeng.jianying.com/test'}}
            if args[0]=='resource':return {'resourceId':val('--resource-id')}
            if args[1]=='show':return {'projectId':pid,'nodes':[{'node':nodes[args[i+1]]} for i,v in enumerate(args) if v=='--node-id']}
            nid=val('--node-id')
            if args[1]=='create':
                self.assertNotIn(nid,nodes)
                refs=[args[i+1].split(':')[1] for i,v in enumerate(args) if v=='--ref']
                nodes[nid]={'projectId':pid,'type':args[2],'nodeId':nid,'title':val('--title'),'status':'success','text':val('--text') if '--text' in args else '',
                            'upstreamNodeIds':refs,'generation':{'references':[{'id':n,'kind':'node'} for n in refs]},
                            'layout':{'x':0,'y':0,'width':1000 if args[2]=='image' else 320,'height':320}}
            if '--x' in args:nodes[nid]['layout'].update(x=val('--x'),y=val('--y'))
            return {'node':nodes[nid]}
        packet={'schema':'meiying-generation-package-v1','status':'reviewed_handoff','requestId':'REQ','productKey':'SKU','review':{'fingerprint':'verified'},
                'product':{'name':'test','facts':[{'id':'F1','verified':True,'text':'米色'}]},'images':[{'id':'IMG01','mediaId':'abc'}],
                'shots':[{'id':k,'kind':k,'title':k,'visual':'自然光','imageIds':['IMG01'],'factIds':['F1'] if k=='S' else [],'duration':d} for k,d in zip('HSC',[18,29,13])]}
        with tempfile.TemporaryDirectory() as folder:
            img=Path(folder)/'pic';img.write_bytes(b'demo')
            args=(packet,Path(folder)/'journal',lambda _:img,lambda _:None,lambda:False,cli)
            base=sync_canvas(*args)
            linked=sync_canvas(*args,linked=True)
            self.assertEqual(base['projectId'],linked['projectId'])
            self.assertEqual((linked['nodeCount'],linked['edgeCount']),(8,7))
            self.assertEqual([len(nodes[c['nodeId']]['upstreamNodeIds']) for c in linked['clips']],[2,3,2])
            self.assertEqual(len([a for a in calls if a[0]=='resource']),1)
            self.assertFalse(any('--run' in a or 'quote' in a or 'confirm' in a for a in calls))
            count=len(calls)
            self.assertEqual(sync_canvas(*args,linked=True),linked)
            self.assertEqual(len(calls),count)
