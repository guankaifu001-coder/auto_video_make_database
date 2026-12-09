import unittest,tempfile,io
from pathlib import Path
from pipeline.workflow_server import Handler
class DownloadTests(unittest.TestCase):
 def response(self,url):
  with tempfile.TemporaryDirectory() as tmp:
   path=Path(tmp)/'video.mp4';path.write_bytes(b'video-bytes')
   handler=object.__new__(Handler);handler.path=url;handler.headers={};handler.wfile=io.BytesIO();headers={};handler.send_response=lambda code:None;handler.send_header=lambda k,v:headers.update({k:v});handler.end_headers=lambda:None
   handler.file(path,'video/mp4');return headers,handler.wfile.getvalue()
 def test_explicit_download_is_attachment_and_streaming_remains_inline(self):
  h,body=self.response('/api/output/id/video.mp4?download=1');self.assertIn('attachment',h.get('Content-Disposition',''));self.assertEqual(body,b'video-bytes')
  h,_=self.response('/api/output/id/video.mp4');self.assertNotIn('Content-Disposition',h)
