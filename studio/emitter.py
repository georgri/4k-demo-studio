"""Generate C and GLSL sources from a validated project."""
import re
import shutil
from decimal import Decimal
from .project import RIVER_KEYS, duration, ROOT, SCHEMA, Problem, need, validate, custom_fields

TEMPLATES = {
    'river': ('main.c','synth.h','win32_min.h'),
}


def templates(kind):
    need(kind in TEMPLATES, 'Неизвестный движок')
    base=ROOT/'engine'
    return {f: ((base/kind)/f).read_text(encoding='utf8')
            for f in TEMPLATES[kind]}


def check_source(doc, trusted=False):
    if not doc.get('source'):
        return
    need(trusted, 'Проект меняет нативный код. Просмотрите изменения в редакторе и разрешите запуск или используйте --trust-source.')
    for f, text in doc['source'].items():
        need(f in TEMPLATES[doc['engine']] and isinstance(text,str) and '\0' not in text and len(text)<=180000,
             f'Недопустимый исходник {f}')


def scalar(n,glsl=False):
    # Emit decimal literals for both C and the shader minifier.
    if glsl and n==0:
        return '0.'
    s=format(Decimal(str(n)),'f')
    if glsl:
        if '.' not in s:
            s+='.'
        if s.endswith('.0'):
            s=s[:-1]
        s=re.sub(r'^(-?)0\.',r'\1.',s)
    return s


def variables(doc):
    values={'duration':str(duration(doc))}
    for track,f in custom_fields(doc):
        values[track+'.'+f['key']]=scalar(doc[track][f['key']])
    for track,rules in SCHEMA[doc['engine']].items():
        for name in rules:
            value=doc[track].get(name,rules[name].get('fallback'))
            values[track+'.'+name]=','.join(map(scalar,value)) if isinstance(value,list) else scalar(value)
    m,c=doc['music'],doc['camera']
    values.update(listenerX=str(round(c['x']*1000)),trainA=str(m['first']*1000),trainB=str(m['returnX']*1000),
                  trainC=str(m['second']*1000),dropMs=str(c['drop']*1000))
    return values


def render(template, values):
    def subst(match):
        name=match[1]
        if name not in values:
            raise Problem('Неизвестный параметр в шаблоне · '+name)
        return values[name]
    return re.sub(r'\{\{([\w.]+)\}\}',subst,template)


def shader(doc):
    values={group+'.'+k:scalar(doc[group][k],True)
            for group,rules in SCHEMA['river'].items() for k,r in rules.items() if not r['count']}
    for track,f in custom_fields(doc):
        values[track+'.'+f['key']]=scalar(doc[track][f['key']],f['type']=='float')
    # Interpolate a sparse table of world-space camera samples. Constant
    # channels never emit a mix(), preserving the byte budget.
    keys=doc['camera']['keys']
    if keys:
        for name in RIVER_KEYS:
            expression=scalar(keys[0][name],True)
            for a,b in zip(keys,keys[1:]):
                if a[name]!=b[name]:
                    at=scalar(a['ms']/1000,True)
                    span=scalar((b['ms']-a['ms'])/1000,True)
                    expression=f'mix({expression},{scalar(b[name],True)},clamp((Z-{at})/{span},0.,1.))'
            values['camera.'+name]=expression
    from .mini import plan, select
    program=plan(doc)
    source=doc['graphics']['shader']
    if program.inline:
        from .mini_river import apply
        source=apply(source,select(doc,program.inline),program.inline)
    text=render(source,values)
    need(len(text)<=180000,'Слишком большой GLSL')
    return text


def write(path,text):
    path.write_bytes(text.replace('\r\n','\n').encode('utf-8'))


def emit(doc, out, *, trusted=False, monitor=False):
    validate(doc)
    check_source(doc,trusted)
    kind=doc['engine']
    base=ROOT/'engine'/kind
    out.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(base/(kind+'.cfg'),out/(kind+'.cfg'))
    values=variables(doc)
    files=templates(kind)
    files.update(doc.get('source',{}))
    from . import titles
    titles.prepare(files,doc)
    from .optical_native import prepare as optics
    from .mini import plan, select
    program=plan(doc)
    post=select(doc,program.post)
    if not monitor:
        optics(post,out,files)
    (out/'build').mkdir(exist_ok=True)
    (out/'tools').mkdir(exist_ok=True)
    (out/'src').mkdir(exist_ok=True)
    shutil.copytree(base/'libs',out/'src/libs',dirs_exist_ok=True)
    shutil.copyfile(base/'wav.c',out/'tools/wav.c')
    write(out/'scene.frag',shader(doc))
    for f,text in files.items():
        write(out/'src'/f,render(text,values))
