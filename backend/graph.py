"""Typed graph and media-plan contracts shared by API validation and execution."""
import json
import math


class GraphError(ValueError):
    pass


NODE_TYPES = {
    'brief': {'label': '创作输入', 'inputs': {}, 'outputs': {'text': {'type': 'text', 'label': '创作要求'}}},
    'product': {'label': '产品知识', 'inputs': {}, 'outputs': {'context': {'type': 'product', 'label': '产品资料'}}},
    'assets': {'label': '参考素材', 'inputs': {}, 'outputs': {'images': {'type': 'images', 'label': '参考图片'}}},
    'model': {'label': '大模型', 'inputs': {
        'brief': {'type': 'text', 'label': '创作要求', 'required': True},
        'context': {'type': 'product', 'label': '产品资料'},
        'images': {'type': 'images', 'label': '参考图片'},
    }, 'outputs': {'storyboard': {'type': 'storyboard', 'label': '脚本分镜'}, 'text': {'type': 'text', 'label': '原始文本'}}},
    'output': {'label': '结果输出', 'inputs': {'result': {'type': 'storyboard', 'label': '脚本分镜', 'required': True}}, 'outputs': {}},
}
LANGUAGES = {'en': '英语', 'fr': '法语', 'de': '德语', 'es': '西班牙语'}


def validate_graph(graph):
    nodes, edges = graph.get('nodes', []), graph.get('edges', [])
    if not isinstance(nodes, list) or not 1 <= len(nodes) <= 30:
        raise GraphError('画布需要 1–30 个节点。')
    if not isinstance(edges, list) or len(edges) > 60:
        raise GraphError('连线数量无效。')
    by_id = {}
    for node in nodes:
        if not isinstance(node, dict) or node.get('type') not in NODE_TYPES:
            raise GraphError('存在不支持的节点类型。')
        node_id = node.get('id')
        if not isinstance(node_id, str) or not node_id or node_id in by_id:
            raise GraphError('节点标识为空或重复。')
        by_id[node_id] = node
    if not any(n['type'] == 'output' for n in nodes):
        raise GraphError('请添加“结果输出”节点。')
    if not any(n['type'] == 'model' for n in nodes):
        raise GraphError('请添加“大模型”节点。')
    if sum(n['type'] == 'model' for n in nodes) > 3:
        raise GraphError('本版每次最多执行 3 个模型节点。')
    incoming, followers = {}, {node_id: [] for node_id in by_id}
    indegree = dict.fromkeys(by_id, 0)
    for edge in edges:
        source, target = edge.get('source'), edge.get('target')
        if source not in by_id or target not in by_id:
            raise GraphError('连线引用了已删除的节点。')
        out_port = NODE_TYPES[by_id[source]['type']]['outputs'].get(edge.get('sourceHandle'))
        in_port = NODE_TYPES[by_id[target]['type']]['inputs'].get(edge.get('targetHandle'))
        if not out_port or not in_port:
            raise GraphError('连线端口不存在。')
        if out_port['type'] != in_port['type']:
            raise GraphError('端口类型不匹配：%s → %s。' % (out_port['type'], in_port['type']))
        key = (target, edge['targetHandle'])
        if key in incoming:
            raise GraphError('每个输入端口只能连接一个来源。')
        incoming[key] = edge
        followers[source].append(target)
        indegree[target] += 1
    queue, order = [n for n, d in indegree.items() if not d], []
    while queue:
        current = queue.pop(0)
        order.append(current)
        for child in followers[current]:
            indegree[child] -= 1
            if indegree[child] == 0:
                queue.append(child)
    if len(order) != len(nodes):
        raise GraphError('画布存在循环连接，不能执行。')
    # Execute only ancestors of outputs. Disconnected draft nodes never incur cost.
    required = set()
    def visit(node_id):
        if node_id in required:
            return
        required.add(node_id)
        for (target, _), edge in incoming.items():
            if target == node_id:
                visit(edge['source'])
    for node in nodes:
        if node['type'] == 'output':
            visit(node['id'])
    reachable_models = 0
    for node_id in required:
        node = by_id[node_id]
        schema = NODE_TYPES[node['type']]
        for port_id, port in schema['inputs'].items():
            if port.get('required') and (node_id, port_id) not in incoming:
                raise GraphError('“%s”缺少输入：%s（%s）。' % (schema['label'], port['label'], port_id))
        if node['type'] == 'brief' and not str(node.get('data', {}).get('text', '')).strip():
            raise GraphError('请在“创作输入”中填写要求。')
        if node['type'] == 'model':
            reachable_models += 1
            data = node.get('data', {})
            langs = data.get('languages', ['en'])
            if not isinstance(langs, list) or not langs or any(l not in LANGUAGES for l in langs):
                raise GraphError('请选择英语、法语、德语或西班牙语。')
    if not reachable_models:
        raise GraphError('结果输出必须连接到大模型的脚本分镜端口。')
    return [node_id for node_id in order if node_id in required]


def parse_storyboard(text, languages):
    candidate = text.strip()
    if candidate.startswith('```'):
        candidate = candidate.split('\n', 1)[-1]
        candidate = candidate.rsplit('```', 1)[0].strip()
    try:
        result = json.loads(candidate)
    except (ValueError, TypeError) as exc:
        raise GraphError('模型未返回有效 JSON。原始响应已保留，可查看后调整提示词重跑。') from exc
    return validate_storyboard(result, languages)


def validate_storyboard(data, languages):
    if not isinstance(data, dict) or not isinstance(data.get('title'), str) or not data['title'].strip():
        raise GraphError('模型结果缺少标题。')
    duration=data.get('duration_seconds')
    if isinstance(duration,bool) or not isinstance(duration,(int,float)) or not math.isfinite(duration) or duration<=0:
        raise GraphError('分镜总时长必须为有效正数。')
    variants = data.get('languages', {})
    if not isinstance(variants, dict):
        raise GraphError('模型结果缺少语言版本。')
    for language in languages:
        variant = variants.get(language)
        if not isinstance(variant, dict) or not isinstance(variant.get('voiceover'), str):
            raise GraphError('模型缺少%s口播版本。' % LANGUAGES[language])
        shots = variant.get('shots', [])
        if not isinstance(shots, list) or not 2 <= len(shots) <= 8:
            raise GraphError('%s分镜应有 2–8 个镜头。' % LANGUAGES[language])
        previous = 0.0
        for shot in shots:
            if not isinstance(shot, dict):
                raise GraphError('分镜格式错误。')
            start, end = shot.get('start'), shot.get('end')
            if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) for v in (start, end)):
                raise GraphError('镜头起止时间必须为有限数字。')
            if abs(start - previous) > .02 or end <= start or end > duration+.02:
                raise GraphError('镜头必须从0秒连续覆盖声明的总时长，不能重叠或超长。')
            for field in ('visual', 'subtitle', 'voiceover'):
                if not isinstance(shot.get(field), str):
                    raise GraphError('镜头缺少画面、字幕或口播字段。')
            previous = end
        if abs(previous - duration) > .02:
            raise GraphError('%s分镜未覆盖声明的总时长。' % LANGUAGES[language])
    return data
