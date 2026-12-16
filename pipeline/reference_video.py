"""Read one public Kalodata MP4 by numeric id. Never proxy arbitrary URLs or redirects."""
import re
import time
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def reference_file(video_id, output, max_bytes=100*1024*1024):
    if not re.fullmatch(r'[0-9]{10,25}', video_id):
        raise ValueError('无效原片编号')
    url = f'https://live.kalowave.cn/video/{video_id}.mp4'
    start = time.monotonic()
    with urllib.request.build_opener(NoRedirect).open(url, timeout=12) as response:
        if response.status != 200 or int(response.headers.get('Content-Length') or 0) > max_bytes:
            raise ValueError('原片不可用或超过 100 MB')
        size = 0
        with output.open('wb') as file:
            while data := response.read(256*1024):
                if size == 0 and data[4:8] != b'ftyp':
                    raise ValueError('参考文件不是有效的 MP4')
                size += len(data)
                if size > max_bytes or time.monotonic()-start > 24:
                    raise ValueError('原片过大或读取超时')
                file.write(data)
        if not size or size != int(response.headers.get('Content-Length') or size):
            raise ValueError('原片内容不完整')
