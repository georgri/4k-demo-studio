"""Project schema and validation for numeric tracks. Native overrides require separate trust."""
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FORMAT = "4k-demo-studio/1"
KINDS = {"river": 109000}
TRACKS = ("graphics", "music", "synth", "camera", "motion")
MAX_DOC = 2_000_000

class Problem(ValueError):
    """Something the author can fix in their project or toolchain."""


def digest(b):
    return hashlib.sha256(b).hexdigest()


def need(cond, message):
    if not cond:
        raise Problem(message)


class Cancelled(Exception):
    pass


def duration(doc):
    return KINDS[doc['engine']]


def parse(raw):
    need(len(raw) <= MAX_DOC, "Проект больше 2 МБ")
    try:
        return json.loads(raw, parse_constant=lambda x: (_ for _ in ()).throw(Problem(x)))
    except (ValueError, RecursionError, UnicodeError) as e:
        raise Problem(f"Ошибка JSON · {e}") from None


def example(kind):
    need(kind in KINDS, "Неизвестный движок")
    return parse((ROOT/"projects"/(kind+".4k.json")).read_bytes())


def reference(kind):
    return parse((ROOT/"checks"/(kind+".json")).read_bytes())


def project_id(doc):
    return digest(json.dumps(doc, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode())


def read(path):
    if str(path) in KINDS:
        return example(str(path))
    p = Path(path)
    if p.is_dir():
        doc = parse((p/'project.json').read_bytes())
        for track in TRACKS:
            doc[track] = parse((p/(track+'.json')).read_bytes())
        return doc
    return parse(p.read_bytes())


def split(doc, folder):
    validate(doc)
    folder.mkdir(parents=True, exist_ok=True)
    for n in ('project', *TRACKS):
        info = {k:v for k,v in doc.items() if k not in TRACKS} if n == 'project' else doc[n]
        (folder/(n+'.json')).write_text(json.dumps(info, ensure_ascii=False, indent=2)+'\n', encoding='utf8')


# Names, order, groups and slider settings live in the document. The runtime
# retains only hard limits for data passed to the renderer or synthesizer.
SCHEMA = {k:parse((ROOT/'engine'/k/'limits.json').read_bytes()) for k in KINDS}


def blank(kind, title=None):
    need(kind in KINDS, "Неизвестный движок")
    doc=parse((ROOT/'starters'/(kind+'.4k.json')).read_bytes())
    if title is not None:
        doc['title']=title
    validate(doc)
    return doc


def custom_fields(doc):
    for track, groups in doc.get('panels',{}).items():
        for group in groups:
            for field in group['controls']:
                if field['key'] not in SCHEMA[doc['engine']][track]:
                    yield track,field


def panel_text(value, size, where, optional=False):
    need(isinstance(value,str) and (optional or value.strip()) and len(value)<=size and value.isprintable(),
         f'{where} · ожидается подпись до {size} символов')


def validate_panels(doc):
    extra={track:set() for track in TRACKS}
    if 'panels' not in doc:     # Older /1 documents still round-trip unchanged.
        return extra
    exact_keys(doc['panels'],TRACKS,'Инспектор')
    for track, groups in doc['panels'].items():
        limits=SCHEMA[doc['engine']][track]
        seen=set()
        need(isinstance(groups,list) and len(groups)<=64,f'{track} · до 64 групп')
        for i,group in enumerate(groups,1):
            loc=f'{track} · группа {i}'
            need(isinstance(group,dict) and {'title','controls'}<=set(group)<={'title','controls','tag','hint'},
                 f'{loc} · задайте title и controls')
            panel_text(group['title'],80,loc)
            panel_text(group.get('tag',''),40,loc,True)
            panel_text(group.get('hint',''),500,loc,True)
            controls=group['controls']
            need(isinstance(controls,list) and len(controls)+len(seen)<=128,f'{loc} · до 128 параметров на дорожке')
            for j,f in enumerate(controls,1):
                required={'key','label','min','max','step','default'}
                need(isinstance(f,dict) and required<=set(f)<=required|{'unit','type'},
                     f'{loc} · у параметра {j} нужны key, label, min, max, step, default')
                name=f['key']
                need(isinstance(name,str) and re.fullmatch(r'[a-zA-Z][a-zA-Z0-9_]{0,47}',name)
                     and name not in {'shader','keys','constructor','prototype',
                                      'toString','valueOf','toLocaleString','hasOwnProperty','isPrototypeOf','propertyIsEnumerable'},
                     f'{loc} · недопустимый ключ параметра {j}')
                field=track+'.'+name
                need(name not in seen,f'{field} · уже есть в другой группе')
                seen.add(name)
                panel_text(f['label'],80,field)
                panel_text(f.get('unit',''),24,field,True)
                rule=limits.get(name)
                if rule:
                    need('type' not in f,f'{field} · тип задаёт движок')
                    integer=rule['step']>=1
                    lower,upper=rule['min'],rule['max']
                else:
                    need(f.get('type') in ('int','float'),f'{field} · задайте type int или float')
                    integer=f['type']=='int'
                    lower,upper=-2147483648,2147483647
                    extra[track].add(name)
                lo=number(f['min'],lower,upper,field+' · минимум',integer)
                hi=number(f['max'],lower,upper,field+' · максимум',integer)
                need(hi>lo,f'{field} · максимум должен быть больше минимума')
                number(f['step'],1 if integer else 1e-12,hi-lo,field+' · шаг',integer)
                count=rule['count'] if rule else 0
                initial=f['default']
                if count:
                    need(type(initial) is list and len(initial)==count,f'{field} · нужно {count} исходных значений')
                for x in initial if count else [initial]:
                    number(x,lo,hi,field+' · сброс',integer)
                    if rule and rule['choices']:
                        need(x in rule['choices'],f'{field} · недопустимое исходное значение')
                need(isinstance(doc[track],dict),f'{track} · ожидается объект')
                current=doc[track].get(name)
                if count:
                    need(isinstance(current,list) and len(current)==count,f'{field} · нужно {count} значений')
                for x in current if count else [current]:
                    number(x,lo,hi,field+' · значение ползунка',integer)
    return extra


def number(x, low, high, label, integer=False):
    need(type(x) in ((int,) if integer else (int,float)) and low<=x<=high,
         f"{label} · ожидается {'целое ' if integer else ''}значение от {low} до {high}")
    return x


def exact_keys(obj, allowed, label):
    need(type(obj) is dict, f"{label} · ожидается объект")
    unknown = set(obj)-set(allowed)
    missing = set(allowed)-set(obj)
    if unknown or missing:
        msg = 'лишние поля ' + ', '.join(sorted(unknown)) if unknown else 'отсутствуют ' + ', '.join(sorted(missing))
        raise Problem(f'{label} · {msg}')


def validate(doc):
    need(isinstance(doc,dict),'Проект должен быть объектом JSON')
    native=('source',) if 'source' in doc else ()
    optional=[k for k in ('panels','labels','effects','windowTitle') if k in doc]
    exact_keys(doc, ('format','title','engine',*TRACKS,*native,*optional), "Проект")
    if native:
        need(type(doc['source']) is dict, 'source должен содержать файлы')
    kind=doc['engine']
    need(doc['format']==FORMAT and isinstance(kind,str) and kind in KINDS,"Ожидается проект 4k-demo-studio/1")
    need(isinstance(doc['title'],str) and 1<=len(doc['title'])<=100 and doc['title'].isprintable(),"Некорректное название")
    extra_keys=validate_panels(doc)
    if 'windowTitle' in doc:
        from .titles import validate_setting
        validate_setting(doc)
    if 'effects' in doc:
        from .optics import validate_effects
        validate_effects(doc)
    if 'labels' in doc:
        counts={'camera':3, 'motion':3, 'music':4}
        exact_keys(doc['labels'],counts,'Подписи')
        for name,n in counts.items():
            items=doc['labels'][name]
            need(type(items) is list and len(items)==n,f'{name} · нужно {n} подписей')
            for label in items:
                panel_text(label,48,name)
    for group, fields in SCHEMA[kind].items():
        extra={'graphics':{'shader'},'camera':{'keys'}}.get(group,set())
        # A new optional lens control must not change existing /1 documents.
        fields={k:r for k,r in fields.items() if 'fallback' not in r or
                isinstance(doc[group],dict) and k in doc[group]}
        exact_keys(doc[group],set(fields)|extra|extra_keys[group],group)
        for k,r in fields.items():
            value=doc[group][k]
            loc=group+'.'+k
            if r['count']:
                need(type(value) is list and len(value)==r['count'],f"{loc} · нужно {r['count']} значений")
            for x in value if r['count'] else [value]:
                number(x,r['min'],r['max'],loc,r['step'] >= 1)
                need(not r['choices'] or x in r['choices'], f"{loc} · варианты {r['choices']}")
    g,c=doc['graphics'],doc['camera']
    shader=g['shader']
    need(isinstance(shader,str) and 12<len(shader)<96000 and shader.isascii() and '\0' not in shader,
         "Графика · GLSL 1.30 в ASCII, до 96 КБ")
    need(shader.startswith('#version 130\n') and '#' not in shader[13:],
         "Допустима только директива #version 130 в первой строке")
    validate_camera(c,kind)


RIVER_KEYS=('x','height','yaw','pitch','lens')


def validate_camera(c,kind,length=None):
    length=length or KINDS[kind]
    keys=c["keys"]
    need(type(keys) is list and len(keys)<=64,"Не больше 64 ключей камеры")
    previous=-1
    for i,k in enumerate(keys):
        loc=f"Ключ {i+1}"
        exact_keys(k,('ms',*RIVER_KEYS),loc)
        previous=number(k["ms"],previous+1,length-1,loc+" · время",True)
        for field in RIVER_KEYS:
            r=SCHEMA['river']['camera'][field]
            number(k[field],r['min'],r['max'],loc+' · '+field)
