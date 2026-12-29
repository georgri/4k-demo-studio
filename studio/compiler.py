"""The EXE path always starts from the project's numeric data / GLSL and templates."""
import json
import re
import time
from pathlib import Path
from .emitter import emit, write
from .budget import budget
from .project import digest, need, reference, project_id
from .toolchain import tool, run, bundled, windows_cmd, WINDOWS

TARGET = ['-target','i686-pc-windows-msvc']
RIVER_LIBS=('kernel32','user32','gdi32','opengl32','winmm')
FILENAMES={'river':'night-river.exe'}


def crinkler():
    return windows_cmd(bundled('Crinkler.exe'))


def minify(out):
    args=[] if WINDOWS else [tool('mono')]
    run(out,args+[bundled('shader_minifier.exe'),'--format','c-variables','-o','shader.inl','scene.frag'],timeout=25)
    p=out/'shader.inl'
    text=p.read_text(encoding='utf-8-sig')
    # Use only a literal string for the fragment. Never feed an arbitrary
    # preprocessor directive or C statement from the minifier into clang.
    contents=text.partition('const char *scene_frag =')[2].strip()
    parts=[]
    for line in contents.splitlines():
        line=line.strip()
        done=line.endswith(';')
        item=line[:-1] if done else line
        need(re.fullmatch(r'"(?:[^"\\\x00-\x1f]|\\[nrt\\"])*"',item) and '??/' not in item,
             'Неверная строка шейдера после Shader Minifier')
        parts.append(item)
        if done:
            break
    need(parts and done, 'Shader Minifier не вернул scene_frag')
    write(out/'literal.h','const char *scene_frag =\n'+'\n'.join(parts)+';\n')
    src=out/'src/main.c'
    write(src,src.read_text(encoding='utf8').replace('#include "../shader.inl"','#include "../literal.h"'))


def river(out,optics=False):
    minify(out)
    if optics:
        from .optical_native import GL_IMPORTS
        with (out/'src/libs/opengl32.def').open('ab') as extra:
            extra.write(('\n'+'\n'.join(GL_IMPORTS.split())+'\n').encode('ascii'))
    run(out,[tool('clang'),*TARGET,'-Os','-c','-ffreestanding','-fno-stack-protector','-fno-builtin',
             '-fno-asynchronous-unwind-tables','-fno-unwind-tables','-fms-extensions',
             '-o','build/main.obj','src/main.c'])
    for name in RIVER_LIBS:
        run(out,[tool('llvm-dlltool'),'-m','i386','-k','-d',f'src/libs/{name}.def','-l',f'build/{name}.lib'])
    return ['/ENTRY:entrypoint','/SUBSYSTEM:WINDOWS','/COMPMODE:SLOW','/ORDERTRIES:4000',
            '/HASHSIZE:200','/UNSAFEIMPORT','/EXPORT:NvOptimusEnablement=1',
            '/EXPORT:AmdPowerXpressRequestHighPerformance=1','build/main.obj',
            *(f'build/{lib}.lib' for lib in RIVER_LIBS)]


def sections(log, size):
    """Use only Crinkler's two-space section rows. Children overlap their parent."""
    rows=[]
    for line in log.splitlines():
        m=re.fullmatch(r'  (\S+)\s+(\d+)\s+[\d.]+\s+(\d+)\s+([\d.]+)\s*',line)
        if m:
            rows.append(dict(name=m[1],offset=int(m[2]),raw=int(m[3]),packed=float(m[4])))
    if rows:
        rows.append(dict(name='PE + Crinkler',offset=None,raw=None,packed=round(size-sum(r['packed'] for r in rows),2)))
    return rows


def build(doc, out, *, trusted=False, optimize=False):
    begin=time.monotonic()
    out=Path(out).resolve()
    emit(doc,out,trusted=trusted)
    kind=doc['engine']
    filename=FILENAMES[kind]
    from .mini import plan
    program=plan(doc)
    stack=program.post
    flags=river(out,bool(stack))
    if stack:
        from .optical_native import minify_effects
        minify_effects(out)
        run(out,[tool('clang'),*TARGET,'-Oz','-c','-ffreestanding','-fno-stack-protector','-fno-builtin',
                 '-fno-asynchronous-unwind-tables','-fno-unwind-tables','-fms-extensions',
                 '-o','optics.obj','optics.c'])
        flags.append('optics.obj')
    outfile=out/filename
    if outfile.is_file():
        outfile.unlink()
    mode='PARTS' if optimize else 'ALL'
    args=crinkler()+['/REPORT:report.html','/REUSE:'+kind+'.cfg','/REUSEMODE:'+mode,
                      '/PRINT:LABELS','/OUT:'+filename]+flags
    log=run(out,args,'crinkler.log',timeout=1200 if optimize else 150)
    need(outfile.is_file(),'Crinkler не записал EXE')
    data=outfile.read_bytes()
    need(data[:2]==b'MZ','Crinkler не вернул Windows EXE')
    size=len(data)
    expected=reference(kind)
    sha=digest(data)
    result=dict(engine=kind,title=doc['title'],project=project_id(doc),file=filename,size=size,
                free=4096-size,within=size<=4096,sha256=sha,reference=expected['exe_sha256'],
                exact=sha==expected['exe_sha256'] and size==expected['size'],
                sections=sections(log,size),mode=mode,seconds=round(time.monotonic()-begin,3))
    if stack:
        from .optical_shader import groups
        result['optics']=dict(profile=program.profile,count=len(stack)+program.baked,
                              baked=program.baked,passes=len(groups(stack)),
                              shader=digest((out/'effects.min').read_bytes()))
    elif program.baked:
        result['optics']=dict(profile=program.profile,count=program.baked,baked=program.baked,passes=0)
    from .titles import title
    result['windowTitle']=title(doc)
    html=(out/'report.html').read_text(encoding='latin1')
    result['budget']=budget(log,html,size,result['sections'],kind,bool(doc.get('source')))
    result['shader_sha256']=digest((out/'shader.inl').read_bytes().replace(b'\r\n',b'\n'))
    write(out/'result.json',json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    write(out/'project.4k.json',json.dumps(doc,ensure_ascii=False,indent=2)+'\n')
    return result
