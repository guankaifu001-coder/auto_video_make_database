"""Build a searchable latest-observation index, retaining all source rows by category."""
import json
import math
from collections import defaultdict
from pathlib import Path

def number(value):
    try:
        parsed = float(str(value).replace(',', '').strip())
        return parsed if math.isfinite(parsed) else None
    except (ValueError, TypeError):
        return None


ROOT = Path(__file__).resolve().parent / 'catalog'


def build():
    entries, tables, shards = [], {}, []
    unique_products, sites, categories = set(), set(), set()
    for kind in ('daily', 'monthly'):
        data = json.loads((ROOT / f'{kind}-raw.json').read_text(encoding='utf-8'))
        rows = data['rows']
        assert len(rows) == data['total'], 'Incomplete download'
        buckets = defaultdict(list)
        for row in rows:
            buckets[row.get('一级品类') or '未分类'].append(row)
        table_dates = sorted({r.get('统计时间', '') for r in rows if r.get('统计时间')})
        tables[kind] = {'records': len(rows), 'first': table_dates[0], 'latest': table_dates[-1]}
        for i, (category, items) in enumerate(sorted(buckets.items())):
            file = f'{kind}-{i:02}.json'
            (ROOT / file).write_text(json.dumps({'kind': kind, 'category': category, 'rows': items}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
            shards.append({'file': file, 'kind': kind, 'category': category, 'records': len(items)})
            groups = defaultdict(list)
            for row in items:
                key = (row.get('国家站点', ''), row.get('商品ID', ''), row.get('二级品类', ''), row.get('三级品类', ''), row.get('商品名称', '') if not row.get('商品ID') else '')
                groups[key].append(row)
                if row.get('商品ID'):
                    unique_products.add((row.get('国家站点'), row.get('商品ID')))
                sites.add(row.get('国家站点', ''))
                categories.add(category)
            for key, observations in groups.items():
                latest = max(observations, key=lambda r: str(r.get('统计时间') or ''))
                dates = sorted({r.get('统计时间') or '' for r in observations}, reverse=True)
                entries.append({'key': str(len(entries)), 'kind': kind, 'file': file, 'site': key[0], 'id': key[1], 'category': category, 'sub': key[2], 'leaf': key[3], 'name': latest.get('商品名称', ''), 'brand': latest.get('品牌', ''), 'latest': latest.get('统计时间', ''), 'dates': dates, 'records': len(observations), 'gmv': latest.get('成交金额', ''), 'sales': latest.get('销量', ''), 'rank': latest.get('排名'), 'price': latest.get('商品价格'), 'image': latest.get('商品首图链接'), 'videos': [latest.get(f'成交金额最高视频{n}') or '' for n in (1, 2, 3)], 'videoCount': sum(bool(latest.get(f'成交金额最高视频{n}')) for n in (1, 2, 3))})
                unique_dates = {}
                for observation in observations:
                    unique_dates.setdefault(observation.get('统计时间'), observation)
                entries[-1]['periods'] = [[date, number(r.get('成交金额')), number(r.get('销量'))] for date, r in sorted(unique_dates.items()) if date]
                entries[-1]['duplicatePeriods'] = len(observations) - len(unique_dates)
                entries[-1]['videoCovers'] = [latest.get(f'视频封面{n}') or '' for n in (1, 2, 3)]
    manifest = {'catalog_schema': 4, 'retrieved_at': '2026-12-01', 'source': 'Kalodata MCP current account read-only full export', 'complete': True, 'tables': tables, 'record_count': sum(t['records'] for t in tables.values()), 'product_site_count': len(unique_products), 'missing_id_records': sum(e['records'] for e in entries if not e['id']), 'sites': sorted(sites), 'categories': sorted(categories), 'shards': shards, 'entries': entries}
    assert sum(s['records'] for s in shards) == manifest['record_count']
    (ROOT / 'index.json').write_text(json.dumps(manifest, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(json.dumps({k: v for k, v in manifest.items() if k not in ('entries', 'shards')}, ensure_ascii=False))
    print('index entries', len(entries), 'shards', len(shards))


if __name__ == '__main__':
    build()
