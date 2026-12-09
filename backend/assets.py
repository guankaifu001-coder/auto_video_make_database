import base64
import io
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SAMPLE_ASSETS = ROOT / 'design' / 'assets'


def image_for_model(value):
    if value.startswith('/sample-images/'):
        name = value.rsplit('/', 1)[-1]
        if name not in ('cat-tree-1595-1.jpg', 'cat-tree-1595-2.jpg'):
            raise ValueError('不支持的示例图片。')
        raw = (SAMPLE_ASSETS / name).read_bytes()
    elif value.startswith('data:image/') and ';base64,' in value:
        raw = base64.b64decode(value.split(',', 1)[1], validate=True)
    else:
        raise ValueError('请上传图片，不直接读取任意远程地址。')
    if len(raw) > 10 * 1024 * 1024:
        raise ValueError('单张图片请小于 10 MB。')
    with Image.open(io.BytesIO(raw)) as image:
        if image.width * image.height > 40_000_000:
            raise ValueError('图片尺寸过大。')
        image = image.convert('RGB')
        image.thumbnail((1536, 1536))
        target = io.BytesIO()
        image.save(target, format='JPEG', quality=85)
    return 'data:image/jpeg;base64,' + base64.b64encode(target.getvalue()).decode('ascii')


def product_context(data):
    name = str(data.get('name', '')).strip()
    if not name:
        raise ValueError('请在产品信息节点填写产品名称。')
    return {'name': name[:200], 'sku': str(data.get('sku', ''))[:150],
            'facts': str(data.get('facts', ''))[:16000],
            'source': data.get('source', 'user_input'),
            'notice': '用户填写或明确选取的资料；未提供的规格和效果不得推断。'}
