import unittest
from pipeline.cache_product_images import image_urls

class GalleryCacheTests(unittest.TestCase):
 def test_all_gallery_images_not_only_main_are_collected(self):
  data={'categories':[{'spus':[{'versions':[{'asin':'A','images':['main','detail','main']},{'asin':'B','images':['other',None]}]}]}]}
  self.assertEqual(image_urls(data),['main','detail','other'])
  self.assertEqual(image_urls(data,'A'),['main','detail'])
  self.assertEqual(image_urls(data,'missing'),[])
