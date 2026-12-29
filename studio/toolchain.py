"""Local build dependencies. No shell, network, registry editing or global installs."""
import os
import shutil
import subprocess as sp
import tempfile
from pathlib import Path

from .project import ROOT, Problem, digest, need, parse

WINDOWS = os.name == 'nt'
WINFLAGS = getattr(sp, 'CREATE_NO_WINDOW', 0)
TOOLS = ROOT/'tools'
PINNED = {
    'Crinkler.exe': '86e4d861105de24a9f599a5e7319e45d052c0dc2413bbe7a08fbd71ab5fb49d8',
    'shader_minifier.exe': 'ce20b02877e2ae841f4b3e822d4f96913d4b57c94b3df7263cee15e3627b745f',
}


def config():
    p = TOOLS/'local.json'
    return parse(p.read_bytes()) if p.is_file() else {}


def resolve(name):
    key = name.upper().replace('-', '_')
    custom = os.getenv('STUDIO_'+key) or config().get(key)
    if custom:
        return shutil.which(str(Path(custom).expanduser())) or ''
    places = []
    if name in ('clang','llvm-dlltool'):
        places += [Path(p)/name for p in ('/opt/homebrew/opt/llvm/bin','/usr/local/opt/llvm/bin')]
        places += [Path(os.environ.get('ProgramFiles',r'C:\Program Files'))/'LLVM/bin'/(name+'.exe')]
    if name=='wine':
        places += [Path('/Applications')/('Wine '+s+'.app')/'Contents/Resources/wine/bin/wine' for s in ('Stable','Devel','Staging')]
    places += [Path(p)/name for p in ('/opt/homebrew/bin','/usr/local/bin','/Library/Frameworks/Mono.framework/Versions/Current/Commands')]
    return next((str(p) for p in places if p.is_file()),None) or shutil.which(name) or ''


def tool(name):
    value=resolve(name)
    need(value, f'Не найден {name}. Проверьте PATH или задайте STUDIO_{name.upper().replace("-","_")}.')
    return value


def bundled(name):
    p=TOOLS/name
    need(p.is_file() and digest(p.read_bytes())==PINNED[name], f'Проверьте tools/{name} · отсутствует или изменён файл')
    return str(p)


def windows_cmd(program):
    return ([] if WINDOWS else [tool('wine')])+[str(program)]


def env():
    e=os.environ.copy()
    if not WINDOWS:
        prefix=e.get('STUDIO_WINEPREFIX') or config().get('WINEPREFIX') or e.get('WINEPREFIX') or Path.home()/'.4k-demo-studio'/'wine'
        p=Path(prefix).expanduser().absolute()
        p.parent.mkdir(parents=True,exist_ok=True)
        e['WINEPREFIX']=str(p)
        e['WINEDEBUG']='-all'
        e['WINEDLLOVERRIDES']='mscoree,mshtml,winemenubuilder.exe=d'
    return e


def run(folder, args, log=None, timeout=100):
    try:
        # A wineserver may retain pipes for several seconds after the linker
        # exits. A regular file lets the editor return as soon as the child exits.
        with tempfile.TemporaryFile() as output:
            proc=sp.run(args, cwd=folder, env=env(), stdin=sp.DEVNULL, stdout=output,
                        stderr=sp.STDOUT, timeout=timeout, creationflags=WINFLAGS)
            output.seek(0)
            proc.stdout=output.read()
    except sp.TimeoutExpired:
        raise Problem(f'{Path(args[0]).name} · превышено время ожидания {timeout} с') from None
    if log:
        (folder/log).write_bytes(proc.stdout)
    out=proc.stdout.decode('utf8','replace')
    if proc.returncode:
        raise Problem(f'{Path(args[0]).name} · код {proc.returncode}\n{out.strip()[-1800:]}')
    return out


def check():
    rows=[]
    for name in ['clang','llvm-dlltool']+([] if WINDOWS else ['wine','mono']):
        p=resolve(name)
        version=''
        if p:
            try:
                # The Homebrew llvm-dlltool alias of llvm-ar does not expose
                # --version. The executable itself does under its native name.
                probe=str(Path(p).resolve()) if name=='llvm-dlltool' else p
                version=sp.check_output([probe,'--version'],stderr=sp.STDOUT,timeout=8,creationflags=WINFLAGS).decode('utf8','replace').splitlines()[0]
            except (OSError,sp.SubprocessError,IndexError):
                version='в PATH'
        rows.append(dict(name=name,path=p,version=version,ok=bool(p)))
    for name in PINNED:
        try:
            p=bundled(name)
        except Problem:
            p=''
        rows.append(dict(name=name,path=p,version='3.0b' if name=='Crinkler.exe' else '1.6.1',ok=bool(p)))
    return rows
