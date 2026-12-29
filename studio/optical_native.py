"""Optional native optical path. Unused unless at least one layer is visible."""
import json
import re
import shutil
from .optical_shader import needs_mips, groups, history, source
from .optics import active
from .project import ROOT, need
from .toolchain import WINDOWS, bundled, run, tool

GL_IMPORTS='glBindTexture@8 glTexParameteri@12 glPixelStorei@8 glTexImage2D@36 glCopyTexImage2D@32 glViewport@16 glClear@4'


def replace_one(src,old,new):
    need(src.count(old)==1,'В нативном шаблоне изменена точка подключения эффектов · '+old.strip()[:50])
    return src.replace(old,new)


def prepare(doc,out,files):
    """Called after the camera template is chosen, before variable expansion."""
    stack=active(doc)
    if not stack:
        return
    shader=source(doc)
    delay=history(doc)
    flags=[f'#define PASSES {len(groups(stack))}']
    if any(needs_mips(f) for f in stack):
        flags.append('#define MIPS 1')
    if delay:
        # The same expression drives the delayed renderer, in milliseconds.
        flags.append('#define HISTORY ('+delay.replace('T.x','(float)ms').replace('cos(','cosine(')+')')
    files['main.c']=river_host(files['main.c'],delay)
    (out/'effects.frag').write_bytes(shader.encode('ascii'))
    (out/'effects.defs').write_bytes(('\n'.join(flags)+'\n').encode('ascii'))
    shutil.copyfile(ROOT/'engine/optics.c',out/'optics.c')
    shutil.copyfile(ROOT/'engine/river/win32_min.h',out/'win32_min.h')


def river_host(code,delay):
    code=replace_one(code,'void entrypoint(void)', """
void WINAPI fxInit(HDC,int);
int WINAPI fxPost(HDC,unsigned);
int WINAPI fxPast(unsigned);
void entrypoint(void)""")
    code=replace_one(code,'((PFNGLUSEPROGRAMPROC)wglGetProcAddress("glUseProgram"))(',
                     'fxInit(dc,0);\n\tGLuint scene=')
    code=replace_one(code,'&scene_frag));','&scene_frag);')
    start='unsigned now=GetTickCount()-start; unsigned frame='
    start+=('fxPast(now);' if delay else 'now;')
    start+='\n\t\tdo {\n\t\t\t((PFNGLUSEPROGRAMPROC)wglGetProcAddress("glUseProgram"))(scene);\n\t\t\t'
    code=replace_one(code,'((PFNGLUNIFORM1IPROC)',start+'((PFNGLUNIFORM1IPROC)')
    code=replace_one(code,'(0, GetTickCount() - start);','(0, frame);')
    return replace_one(code,'SwapBuffers(dc);','frame=now;\n\t\t} while(fxPost(dc,now));')


def minify_effects(out):
    args=[] if WINDOWS else [tool('mono')]
    run(out,args+[bundled('shader_minifier.exe'),'--format','text','--preserve-externals',
                  '--no-sequence','-o','effects.min','effects.frag'],timeout=70)
    shader=(out/'effects.min').read_text(encoding='utf-8-sig')
    need(shader.startswith('#version 120') and 'void main(' in shader
         and '??/' not in shader and re.fullmatch(r'[\x20-\x7e\n\r\t]+',shader),
         'Shader Minifier не вернул фрагмент эффектов')
    # Never include output from a tool as arbitrary C tokens.
    (out/'effects.h').write_bytes((out/'effects.defs').read_bytes()+
          ('static const char opticalSource[]='+json.dumps(shader)+';\n').encode('ascii'))
