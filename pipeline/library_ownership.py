"""Resolve provenance from actual saved identities; never infer another project's ID."""
import json,re
SEED=re.compile(r'^沙发素材研究\s*[·・-]?\s*第0?1批$')
def project_index(store):
 with store.connect() as c:rows=c.execute('SELECT id,state FROM projects').fetchall()
 return {r['id']:json.loads(r['state']) for r in rows}
def normalize_owner(asset,projects):
 owner=dict(asset.get('owner') or {});record=asset.get('payload',{}).get('record') or {};snapshot=record.get('projectSnapshot')
 if isinstance(snapshot,dict) and snapshot.get('projectId') and snapshot.get('projectName'):
  for field in ('projectId','projectName','projectKind'):
   if field in snapshot:owner[field]=snapshot[field]
 pid=owner.get('projectId','');saved=projects.get(pid)
 if saved is not None:
  owner['projectName']=saved.get('batch') or saved.get('name') or pid;owner['projectKind']='saved'
 elif pid.startswith(('draft-','local:')):
  owner['projectKind']='draft'
  if SEED.fullmatch(owner.get('projectName','')) and not re.search(r'沙发|sofa',owner.get('productName',''),re.I):
   owner['projectName']='未保存项目 · '+(owner.get('productName') or owner.get('productAsin') or '商品视频草稿')+(' · '+owner['productAsin'] if owner.get('productAsin') else '')+(' · '+owner['market'] if owner.get('market') else '')
 else:owner.setdefault('projectKind','unknown')
 return owner
def signature(body):
 return json.dumps({k:v for k,v in body.items() if k!='id'},ensure_ascii=False,sort_keys=True)
