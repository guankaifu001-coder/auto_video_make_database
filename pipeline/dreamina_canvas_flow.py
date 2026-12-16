"""Build editable Dreamina nodes with real upstream references. Never run a model."""
import math
import uuid

from pipeline.dreamina_bridge import stable_node
from pipeline.workflow_jobs import NeedsAttention


MODEL = 'seedance_2.5'
ROLES = {'H': '钩子', 'S': '卖点', 'C': '收尾'}


def read_nodes(cli, pid, ids, cancelled):
    nodes = {}
    for i in range(0, len(ids), 20):
        args = ['node', 'show', '--project-id', pid]
        for nid in ids[i:i+20]:
            args.extend(['--node-id', nid])
        response = cli(args, cancelled)
        if response.get('projectId') != pid:
            raise NeedsAttention('画布编号不一致，未继续编辑。')
        for entry in response.get('nodes', []):
            node = entry.get('node') or {}
            if node.get('nodeId') in ids and node.get('projectId') == pid:
                nodes[node['nodeId']] = node
    if set(nodes) != set(ids):
        raise NeedsAttention('原画布部分节点已移除或未保存，请检查原画布。')
    return nodes


def layout_columns(columns, nodes):
    """Use the real node sizes. Images and facts feed the script and draft columns."""
    x = 0
    targets = {}
    for col in columns:
        boxes = [nodes[n]['layout'] for n in col]
        width = max(b['width'] for b in boxes)
        y = 0
        for nid, box in zip(col, boxes):
            targets[nid] = (x + round(width-box['width']), y)
            y += math.ceil(box['height']) + 112
        x += math.ceil(width) + 230
    return targets


def verify_links(node, upstream):
    references = node.get('generation', {}).get('references', [])
    refs = [r.get('id') for r in references if r.get('kind') == 'node']
    if (len(references) != len(upstream) or len(refs) != len(upstream)
            or set(refs) != set(upstream) or set(node.get('upstreamNodeIds', [])) != set(upstream)):
        raise NeedsAttention('即梦未完整保存「'+node.get('title', '分镜')+'」的上游连线，请保留画布检查。')


def video_parts(shot, rule):
    duration = shot['duration']
    maximum, minimum = int(rule['max']), int(rule['min'])
    count = math.ceil(duration / maximum)
    for i in range(count):
        start = round(i * duration / count, 3)
        end = round((i + 1) * duration / count, 3)
        seconds = min(maximum, max(minimum, math.ceil(round(end-start, 3))))
        yield i, count, start, end, seconds


def link_canvas(packet, identity, pid, step, cli, progress, cancelled):
    images = {i['id']: stable_node(identity + i['id']) for i in packet['images']}
    facts = {f['id']: stable_node(identity + 'fact:' + f['id']) for f in packet['product']['facts']}
    scripts = {s['id']: stable_node(identity + 'shot' + s['id']) for s in packet['shots']}
    progress({'message': '正在核对即梦画布中的原图和分镜'})
    base = read_nodes(cli, pid, [*images.values(), *scripts.values()], cancelled)
    for nid in images.values():
        if base[nid]['type'] != 'image' or base[nid].get('status') != 'success':
            raise NeedsAttention('商品图尚未就绪，请核对即梦画布中的原图。')
    for nid in scripts.values():
        if base[nid]['type'] != 'text' or not base[nid].get('text', '').strip():
            raise NeedsAttention('即梦脚本文字为空，未创建关联。')
    if any(n.get('parentNodeId') for n in base.values()):
        raise NeedsAttention('同步的节点已被移动到分组，已保留你的布局，请先在即梦中核对。')
    catalog = cli(['model', 'ls', '--type', 'video'], cancelled)
    mode = next((m for model in catalog.get('items', []) if model.get('model') == MODEL
                 for m in model.get('modes', []) if m['name'] == 'm2v'), None)
    if not mode:
        raise NeedsAttention('当前即梦账号未提供 Seedance 2.5 多图参考，已保留原图和脚本。')
    flags = {f['flag']: f for f in mode['flags']}
    resolution = next((v for v in flags['--resolution']['values'] if v.lower() == '720p'), None)
    if not resolution or '9:16' not in flags['--ratio']['values']:
        raise NeedsAttention('当前模型不支持竖屏 9:16 和 720p 的草稿规格。')
    def update(key):
        return str(uuid.uuid5(uuid.NAMESPACE_URL, identity + ':graph:' + key))

    for f in packet['product']['facts']:
        fid = f['id']
        label = f['text'].strip().split('：')[0].split('，')[0][:14]
        title = (fid + ' · ' + (label or '我方卖点'))[:28]
        step('卖点 '+fid, ['node', 'create', 'text', '--project-id', pid,
            '--node-id', facts[fid], '--update-id', update('fact:' + fid),
            '--title', title, '--text', '## 我方商品依据 · '+fid+'\n\n'+f['text']])
    sources = read_nodes(cli, pid, list(facts.values()), cancelled)
    if any(n['type'] != 'text' or not n.get('text', '').strip() for n in sources.values()):
        raise NeedsAttention('部分商品卖点没有正确保存。')
    links, clips, offset = {}, [], 0
    for order, shot in enumerate(packet['shots'], 1):
        sid = shot['id']
        photo_ids = list(dict.fromkeys(images[k] for k in shot['imageIds']))
        reference_ids = [*photo_ids, *dict.fromkeys(facts[k] for k in shot['factIds']), scripts[sid]]
        for i, count, start, end, seconds in video_parts(shot, flags['--duration']):
            key = sid + ':' + str(i)
            nid = stable_node(identity + 'clip:' + key)
            part = f' · {i+1}/{count}' if count > 1 else ''
            title = f"{order:02} {ROLES[shot['kind']]} · {offset+start:g}–{offset+end:g}s"+part
            prompt = '以接入的商品原图锁定主体外观、颜色和结构。只执行接入的本镜脚本，卖点仅作为事实依据，不逐条朗读。'
            if count > 1:
                prompt += f'本段仅执行该镜头第 {start:g} 至 {end:g} 秒对应的动作与口播，保持前后景别和运动方向连贯。'
            if seconds > round(end-start,3):
                prompt += f'有效内容 {end-start:g} 秒，余下时间保持尾帧。'
            prompt += '不添加字幕、水印或额外促销字样。'
            if packet.get('language'):
                prompt += '口播语言 '+packet['language']+'。'
            if packet.get('styleBrief'):
                prompt += '全片风格为'+packet['styleBrief'].replace('{{', '（（')+'。'
            args = ['node', 'create', 'video', '--project-id', pid, '--node-id', nid,
                    '--update-id', update('clip:'+key), '--title', title,
                    '--model', MODEL, '--mode', 'm2v', '--duration', seconds,
                    '--resolution', resolution, '--ratio', '9:16', '--count', 1, '--prompt', prompt]
            for ref in reference_ids:
                args.extend(['--ref', 'node:'+ref])
            step('分镜草稿 '+key, args)
            links[nid] = reference_ids
            clips.append({'shotId':sid,'nodeId':nid,'duration':seconds,'start':offset+start,'end':offset+end})
        offset += shot['duration']
    columns = [list(images.values()), list(facts.values()), list(scripts.values()), list(links)]
    ids = [n for column in columns for n in column]
    nodes = read_nodes(cli, pid, ids, cancelled)
    for nid, refs in links.items():
        verify_links(nodes[nid], refs)
    if any(n.get('parentNodeId') for n in nodes.values()):
        raise NeedsAttention('画布节点已分组，请在即梦内检查布局。')
    targets = layout_columns(columns, nodes)
    for nid,(x,y) in targets.items():
        node = nodes[nid]
        if abs(node['layout']['x']-x)<1 and abs(node['layout']['y']-y)<1:
            continue
        step('排列 '+node['title'][:30]+' '+nid, ['node','edit',node['type'],'--project-id',pid,
             '--node-id', nid,'--update-id',update(f'layout:{nid}:{x}:{y}'),'--x',x,'--y',y])
    progress({'message':'正在逐镜核对商品图、卖点、脚本和视频草稿连线'})
    final = read_nodes(cli, pid, ids, cancelled)
    for nid,refs in links.items():
        verify_links(final[nid], refs)
    for nid,(x,y) in targets.items():
        box=final[nid]['layout']
        if abs(box['x']-x)>1 or abs(box['y']-y)>1:
            raise NeedsAttention('节点已生成，但布局位置与预期不一致，请打开即梦核对。')
    return {'linked':True, 'factCount':len(facts), 'draftCount':len(links), 'nodeCount':len(ids),
            'edgeCount':sum(map(len,links.values())), 'clips':clips, 'model':MODEL}
