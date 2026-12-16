from pathlib import Path
import io
import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from PIL import Image
from pipeline.grok_web import stage_files, local_file
from pipeline.workflow_store import WorkflowStore
from pipeline.video_package import list_packages, package_name, open_package


class WebTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store=WorkflowStore(Path(tmp.name))
        imgs=[]
        for key,colour in [("IMG01","red"),("IMG02","green")]:
            buf=io.BytesIO()
            Image.new("RGB",(32,64),colour).save(buf,format="PNG")
            m=self.store.add_media(key,"image/png",buf.getvalue())
            imgs.append({"name":key,"mediaId":m["id"]})
        shots=[dict(id=f"SH0{i+1}",kind=kind,visual="move",title="Title",text="Use two photos.",
                    factIds=[],imageIds=["IMG01","IMG02"],firstImage="IMG02",duration=d)
               for i,(kind,d) in enumerate(zip("HSC",[18,29,13]))]
        self.data=dict(text="Use only these images",images=imgs,board=dict(sku="A",shots=shots))

    def test_canvas_workflow_and_individual_graphs(self):
        packet=stage_files(self.store,self.data)
        root=Path(packet['savedPath'])
        self.assertTrue(root.is_dir())
        self.assertFalse(list(self.store.root.rglob('*.zip')))
        names=[f.relative_to(root).as_posix() for f in root.rglob('*') if f.is_file()]
        def read(name):return (root/name).read_bytes()
        self.assertEqual(len([k for k in names if k.startswith("comfy/segments/")]),13)
        board=json.loads(read("canvas.json"))
        self.assertEqual(len(board["edges"]),9)
        self.assertEqual(sum(c["keepFrames"] for c in board["nodes"][-1]["clips"]),1440)
        nodes=json.loads(read("comfy/workflow.json"))
        execution=json.loads(read("comfy/workflow_api.json"))
        lookup={n["id"]:n for n in nodes["nodes"]}
        for lid,src,port,dst,slot,kind in nodes["links"]:
            self.assertIn(lid,lookup[src]["outputs"][port]["links"])
            self.assertEqual(lookup[dst]["inputs"][slot]["link"],lid)
            self.assertEqual(lookup[dst]["inputs"][slot]["type"],kind)
            self.assertEqual(execution[str(dst)]["inputs"][lookup[dst]["inputs"][slot]["name"]],[str(src),port])
        for node in nodes["nodes"]:
            if node["type"]=="LoadImage":
                self.assertEqual(node["mode"],0)
                self.assertTrue(node["widgets_values"][0].endswith("IMG02.jpg"))
                self.assertIn("input/"+node["widgets_values"][0],names)
        self.assertIn(b"00:01:00,000",read("subtitles.srt"))

    def test_grok_only_package(self):
        takes = [dict(first="IMG02", duration=10, prompt="Move slowly") for _ in range(6)]
        packet = stage_files(self.store, dict(self.data, grokOnly=True, takes=takes))
        root=Path(packet['savedPath'])
        names={f'G{i:02}.{ext}' for i in range(1,7) for ext in ('txt','jpg')}
        self.assertEqual({p.name for p in root.iterdir()},names)
        self.assertEqual((root/'G01.jpg').read_bytes(),local_file(self.store,packet['id'],'IMG02.jpg').read_bytes())
        self.assertEqual((root/'G06.txt').read_bytes(),b'Move slowly')
        self.assertEqual(list_packages(self.store)[0]['takeCount'],6)
        self.assertTrue(local_file(self.store,packet['id'],'subtitles.srt').is_file())
        self.assertEqual(json.loads(local_file(self.store,packet['id'],'canvas.json').read_bytes())['nodes'][-1]['clips'][-1]['end'],60)
        with self.assertRaises(ValueError):
            stage_files(self.store, dict(self.data, grokOnly=True, takes=takes[:1]))

    def test_agent_only_and_dangerous_filenames(self):
        self.data.pop("board")
        packet=stage_files(self.store,self.data)
        self.assertEqual({f.name for f in Path(packet['savedPath']).iterdir()},{'storyboard.txt','IMG01.jpg','IMG02.jpg'})
        with self.assertRaises(ValueError):
            local_file(self.store,packet["id"],"../../etc.txt")
        with self.assertRaises(ValueError):
            stage_files(self.store,dict(self.data,text="http://192.168.0.1/foo"))
        self.data["images"][0]["name"]="../escaped"
        with self.assertRaises(ValueError):
            stage_files(self.store,self.data)

    def test_local_versions_are_named_and_do_not_replace_existing_files(self):
        data = dict(self.data, planName="转角沙发方案.zip", site="DE")
        first = stage_files(self.store, data)
        dest = Path(first["savedPath"])
        self.assertEqual(dest.name, "转角沙发_A_DE_60秒_视频方案")
        self.assertEqual(dest.parent, self.store.root.resolve() / "本地视频库" / "视频方案")
        before = (dest/'storyboard.txt').read_bytes()
        self.assertEqual(before,local_file(self.store, first['id'],'storyboard.txt').read_bytes())
        again = stage_files(self.store, data)
        self.assertTrue(again["reused"])
        self.assertEqual(first["savedPath"], again["savedPath"])
        changed = stage_files(self.store, dict(data, text="New copy"))
        self.assertTrue(changed["fileName"].endswith("_v02"))
        self.assertEqual(len(list_packages(self.store)), 2)
        self.assertEqual(before, (dest/'storyboard.txt').read_bytes())

    def test_local_path_is_fixed_and_failure_preserves_download(self):
        data = dict(text="Agent copy", seconds=40, planName="../CON:<test>?/..", sku="X", site="DE")
        packet = stage_files(self.store, data)
        self.assertEqual(Path(packet["savedPath"]).parent, self.store.root.resolve() / "本地视频库" / "视频方案")
        self.assertNotRegex(packet["fileName"], r'[<>:/?*]')
        self.assertIn("40秒", package_name(data))
        self.assertTrue(package_name(dict(planName="COM1.zip")).startswith("_COM1"))
        (Path(packet["savedPath"])/"storyboard.txt").write_bytes(b"previous user file")
        changed = stage_files(self.store, data)
        self.assertTrue(changed["fileName"].endswith("_v02"))
        self.assertEqual((Path(packet["savedPath"])/"storyboard.txt").read_bytes(), b"previous user file")
        with patch("pipeline.video_package.tempfile.TemporaryDirectory", side_effect=PermissionError):
            failed = stage_files(self.store, data)
        self.assertNotIn("savedPath", failed)
        self.assertIn("warning", failed)
        self.assertTrue(local_file(self.store, failed["id"], "storyboard.txt").is_file())


    def test_open_only_saved_folder(self):
        saved=stage_files(self.store,dict(text="Text",planName="Test"))
        with patch("pipeline.video_package.os.startfile",create=True) as launch:
            for name in ("..","another","C:/Windows",saved["savedPath"]):
                with self.assertRaises(ValueError):
                    open_package(self.store,name)
            open_package(self.store,saved["fileName"])
            launch.assert_called_once_with(saved["savedPath"],"open")

    def test_concurrent_plain_folder(self):
        with ThreadPoolExecutor(max_workers=4) as pool:
            items=list(pool.map(lambda _:stage_files(self.store,dict(text="hello",planName="a")),range(4)))
        self.assertEqual(len({p["savedPath"] for p in items}),1)
        self.assertEqual(len(list_packages(self.store)),1)
        self.assertEqual(list_packages(self.store)[0]["fileCount"],1)
