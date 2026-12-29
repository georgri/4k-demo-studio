"""Paired, reproducible Crinkler measurements, including all shared costs."""
import tempfile
from pathlib import Path
from .compiler import build
from .optics import active, definitions
from .project import Cancelled
from .project import ROOT, need, project_id, read, validate


def measure(doc, *, catalog=False, mini=False, trusted=False, progress=None, stop=None, keep=None):
    """Report exact file sizes, never differences between rounded .text rows."""
    validate(doc)
    from .titles import title
    spec=definitions(doc['engine'])
    pool=doc.get('effects',[])
    rows=[dict(index=i,type=f['type'],name=spec[f['type']]['name'],layer=f)
          for i,f in enumerate(pool) if active(dict(doc,effects=[f]))]
    stack=[r['layer'] for r in rows]
    if catalog:
        used={f['type'] for f in stack}
        rows.extend(dict(index=None,type=k,name=s['name'],layer={'type':k,**({'mini':True} if mini else {})})
                    for k,s in spec.items() if k not in used)
    need(rows,'Добавьте или включите хотя бы один эффект')
    variants={}
    def plan(layers,tag,label):
        key=project_id(layers)
        variants.setdefault(key,(layers,tag,label))
        return key
    base=plan([],'base','Без эффектов')
    full=plan(stack,'stack','Весь стек')
    for i,r in enumerate(rows):
        tag=str(i+1).zfill(2)+'-'+r['type']
        r['solo']=plan([r['layer']],tag,'Отдельно · '+r['name'])
        if r['index'] is not None:
            r['minus']=plan(stack[:i]+stack[i+1:],'minus-'+tag,'Без слоя · '+r['name'])
            r['prefix']=plan(stack[:i+1],'prefix-'+tag,'По порядку · '+r['name'])
    results={}

    def report():
        processed=[]
        def size(key):
            return results[key]['size']
        for i,r in enumerate(rows):
            if r['solo'] not in results:
                continue
            row={k:r[k] for k in ('index','type','name','layer')}
            row.update(alone=size(r['solo']),extra=size(r['solo'])-size(base),build=results[r['solo']]['tag'],
                       profile=results[r['solo']]['profile'])
            if r.get('minus') in results:
                row.update(without=size(r['minus']),saved=size(full)-size(r['minus']))
            if r.get('prefix') in results:
                before=base if i==0 else rows[i-1]['prefix']
                if before in results:
                    row.update(prefix=size(r['prefix']),increment=size(r['prefix'])-size(before))
            processed.append(row)
        return dict(project=project_id(doc),engine=doc['engine'],mode='ALL',catalog=catalog,mini=mini,windowTitle=title(doc),
                    profile=results.get(full,{}).get('profile'),
                    total=len(variants),checked=len(results),rows=processed,
                    base=results.get(base,{}).get('size'),size=results.get(full,{}).get('size'),
                    builds=list(results.values()))

    with tempfile.TemporaryDirectory(prefix='studio-fx-') as tmp:
        for key,(layers,tag,label) in variants.items():
            if stop and stop():
                raise Cancelled()
            if progress:
                progress(stage='link',name=label,**report())
            variant=dict(doc,effects=layers)
            where=Path(keep or tmp)/tag
            r=build(variant,where,trusted=trusted)
            need(r['mode']=='ALL','Для сравнения нужен одинаковый режим Crinkler')
            results[key]=dict(tag=tag,size=r['size'],sha256=r['sha256'],project=r['project'],
                              profile=r.get('optics',{}).get('profile','base'))
    return report()

def reference_costs():
    """Reference deltas for the picker. Never claim these as current builds."""
    from .titles import DEFAULT
    result={}
    kind='river'
    result[kind]={'mini':{},'full':{}}
    for folder in ('mini','optics'):
        report=read(ROOT/'checks'/folder/(kind+'.json'))
        target=result[kind]['mini' if folder=='mini' else 'full']
        title=report.get('windowTitle',DEFAULT[kind])
        target[title]=dict(base=report['base'],
                           delta={r['type']:r['extra'] for r in report['rows']})
    return result
