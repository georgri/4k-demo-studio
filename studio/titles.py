"""Title bytes live in the executable, independently of the document name."""
import tempfile
from pathlib import Path
from .project import need, validate, project_id

DEFAULT={'river':''}
SHORT={'river':'River'}


def title(doc):
    return doc.get('windowTitle','')


def check(name):
    need(type(name) is str and len(name)<=63 and all(' '<=c<='~' for c in name),
         'Заголовок EXE · до 63 печатных символов ASCII или пустая строка')


def validate_setting(doc):
    check(doc['windowTitle'])
    need('main.c' not in doc.get('source',{}),
         'В проекте изменён код окна. Верните штатный шаблон или задайте заголовок в коде.')


def set_title(doc,name):
    check(name)
    result={k:v for k,v in doc.items() if k != 'windowTitle'}
    if name!=DEFAULT[doc['engine']]:
        result['windowTitle']=name
    return result


def prepare(files,doc):
    kind=doc['engine']
    if 'windowTitle' not in doc:
        return
    value=title(doc)
    check(value)
    if value==DEFAULT[kind]:
        return
    # Escape printable bytes before substitution in the C string literal.
    target='CreateWindowExA(0, "static", 0,'
    literal=''.join('\\%03o'%ord(c) for c in value)
    need(files['main.c'].count(target)==1,'В шаблоне River изменён код окна')
    files['main.c']=files['main.c'].replace(target,'CreateWindowExA(0, "static", "'+literal+'",')


def measure(doc, *, custom=None, trusted=False, progress=None, stop=None, keep=None):
    """Compare actual Crinkler ALL builds without mutating the open document."""
    from .compiler import build
    from .project import Cancelled
    validate(doc)
    kind=doc['engine']
    need('main.c' not in doc.get('source',{}),
         'В проекте изменён шаблон окна')
    if custom is not None:
        check(custom)
    names=list(dict.fromkeys([title(doc),DEFAULT[kind],SHORT[kind],SHORT[kind][0],'']+
                             ([] if custom is None else [custom])))
    rows=[]
    def snapshot():
        return dict(project=project_id(doc),engine=kind,mode='ALL',checked=len(rows),total=len(names),
                    rows=rows.copy(),original=DEFAULT[kind],current=title(doc),
                    best=min(rows,key=lambda x:x['size'])['title'] if rows else None)
    with tempfile.TemporaryDirectory(prefix='studio-title-') as tmp:
        for i,name in enumerate(names):
            if stop and stop():
                raise Cancelled()
            if progress:
                progress(stage='link',name=name or 'Без заголовка',**snapshot())
            variant=doc if i==0 else set_title(doc,name)
            result=build(variant,Path(keep or tmp)/str(i),trusted=trusted)
            need(result['mode']=='ALL','Для замера нужен одинаковый режим Crinkler')
            rows.append(dict(title=name,size=result['size'],sha256=result['sha256'],
                             project=result['project'],delta=result['size']-rows[0]['size'] if i else 0))
    return snapshot()
