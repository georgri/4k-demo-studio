"""Local-only HTTP bridge. No user-controlled file paths or build flags."""
import contextlib
import io
import json
import os
import re
import secrets
import signal
import tempfile
import threading
import traceback
import webbrowser
import zipfile
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from . import optical_meter, titles
from .optical_shader import web_library
from .compiler import build
from .emitter import templates, shader, check_source
from .player import Player
from .project import Cancelled
from .project import (ROOT, KINDS, SCHEMA, RIVER_KEYS, MAX_DOC, Problem, parse, need, read, blank,
                      validate, project_id, example, reference, custom_fields)
from .toolchain import check


def encode(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode()


def inspect(doc):
    validate(doc)
    check_source(doc,trusted=True)
    shader(doc)
    return dict(id=project_id(doc),native=project_id(doc['source']) if doc.get('source') else '')


def zipped(folder):
    stream=io.BytesIO()
    with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED) as z:
        for path in sorted(folder.rglob('*')):
            if path.is_file() and not path.is_symlink() and path.suffix not in ('.o','.obj','.lib'):
                z.write(path,path.relative_to(folder).as_posix())
    return stream.getvalue()


def keep(cache,key,value,limit,dispose=None):
    cache[key]=value
    cache.move_to_end(key)
    while len(cache)>limit:
        _,evicted=cache.popitem(last=False)
        if dispose:
            dispose(evicted)


class MeasureJob:
    """Keep immutable progress snapshots for polling without holding the render lock."""
    def __init__(self):
        self.cancel=threading.Event()
        self.state=dict(stage='queue',name='Ожидаю Crinkler',rows=[],checked=0)
        self.thread=None

    def update(self,**status):
        self.state=status

    def run(self,linker,doc,args,measure=False):
        try:
            with linker:
                method=titles.measure if measure=='titles' else optical_meter.measure
                data=method(doc,**args,progress=self.update,stop=self.cancel.is_set)
            self.update(stage='done',**data)
        except Cancelled:
            self.update(stage='cancelled')
        except Exception as exc:
            self.update(stage='error',message=str(exc)[:1800] or type(exc).__name__)


class Studio:
    def __init__(self,initial,workspace):
        self.initial=initial
        self.workspace=Path(workspace).resolve()
        self.players=OrderedDict()
        self.projects=OrderedDict()
        self.outputs=OrderedDict()
        self.jobs=OrderedDict()
        self.lock=threading.RLock()
        self.render=threading.Lock()
        self.linker=threading.Lock()
        self.shutdown=False

    def close(self):
        with self.lock:
            self.shutdown=True
            for job in self.jobs.values():
                job.cancel.set()
        with self.render, self.lock:
            for host in self.players.values():
                host.close()
            self.players.clear()

    def files(self):
        rows=[]
        for path in self.workspace.glob('*.4k.json'):
            if not re.fullmatch(r'[a-f0-9]{16}\.4k\.json',path.name) or path.is_symlink():
                continue
            try:
                doc=read(path)
                if doc['engine'] not in KINDS: continue
                rows.append(dict(id=path.name[:16],engine=doc['engine'],title=doc['title'],time=path.stat().st_mtime))
            except (OSError,ValueError,TypeError,KeyError):
                continue
        return sorted(rows,key=lambda info:-info['time'])

    def materials(self, kind):
        """Local GLSL templates for this workspace."""
        need(kind in KINDS,'Неизвестный движок')
        root=self.workspace/'materials'
        folder=root/kind
        if root.is_symlink() or folder.is_symlink() or not folder.is_dir():
            return []
        exts=('.frag',)
        files=[]
        total=0
        for path in sorted(folder.iterdir()):
            if path.name.startswith('.') or path.is_symlink() or not path.is_file():
                continue
            suffix=next((x for x in exts if path.name.endswith(x)),None)
            if not suffix:
                continue
            name=path.name[:-len(suffix)]
            need(0<len(name)<=90 and name.isprintable(),'Имя материала должно содержать от 1 до 90 символов')
            size=path.stat().st_size
            total+=size
            need(size<=MAX_DOC and total<=4*MAX_DOC and len(files)<256,
                 'Материалы · до 256 файлов общим объёмом до 8 МБ, один файл до 2 МБ')
            files.append(dict(name=name,type=suffix.split('.')[1],text=path.read_text(encoding='utf-8-sig')))
        return files

    def project_path(self,key):
        need(isinstance(key,str) and re.fullmatch(r'[a-f0-9]{16}',key),'Неверный идентификатор проекта')
        p=self.workspace/(key+'.4k.json')
        need(not p.is_symlink() and p.is_file(),'Сохранённый проект не найден')
        return p

    def save(self,doc,key):
        with self.lock:
            self.workspace.mkdir(parents=True,exist_ok=True)
            if key:
                p=self.project_path(key)
            else:
                key=secrets.token_hex(8)
                p=self.workspace/(key+'.4k.json')
            with tempfile.NamedTemporaryFile(dir=self.workspace,delete=False) as f:
                f.write((json.dumps(doc,ensure_ascii=False,indent=2)+'\n').encode())
            os.replace(f.name,p)
            return dict(id=key,files=self.files())

    def prepare(self,doc,info):
        keydoc=dict(doc,title='')
        # Labels, headings and numeric ranges are never drawing instructions.
        keydoc.pop('panels',None)
        keydoc.pop('labels',None)
        keydoc.pop('windowTitle',None)
        from .mini import plan
        program=plan(doc)
        keydoc.pop('effects',None)
        if program.baked:
            keydoc['renderMini']=program.inline
        # Custom float and integer placeholders can render differently in GLSL.
        keydoc['types']=sorted((k,f['key'],f['type']) for k,f in custom_fields(doc))
        key=project_id(keydoc)
        with self.render:
            need(not self.shutdown,'Сеанс завершён')
            with self.lock:
                host=self.players.get(key)
            cached=host is not None
            if not cached:
                host=Player(doc,trusted=bool(info['native']))
            with self.lock:
                keep(self.players,key,host,3,lambda h:h.close())
                keep(self.projects,info['id'],(key,doc),50)
        return dict(id=info['id'],duration=host.duration,shader=host.shader,wave=host.wav_sha256,
                    compact=bool(program.baked and not program.post),baked=program.baked,
                    profile=program.profile,sceneReused=cached,audioReused=cached,
                    audioExact=host.wav_sha256==reference(host.kind)['wav_sha256'])

    def lookup(self,version):
        with self.lock:
            error='Сеанс кадра устарел. Обновите просмотр.'
            need(version in self.projects,error)
            key,doc=self.projects[version]
            need(key in self.players,error)
            self.players.move_to_end(key)
            return self.players[key],doc

    def audition(self,doc,info):
        # A draft must never evict a running monitor or change its mix cache.
        # Reuse the active renderer for the original A side. Other mixes use
        # the same native synth and substituted clock as a normal preview.
        with self.render:
            need(not self.shutdown,'Сеанс завершён')
            with self.lock:
                cached=self.projects.get(info['id'])
                if cached and cached[0] in self.players:
                    return self.players[cached[0]].wave
            with Player(doc,trusted=bool(info['native'])) as host:
                return host.wave

    def export(self,doc,info,optimize):
        with self.linker,tempfile.TemporaryDirectory(prefix='4kd-build-') as name:
            folder=Path(name)
            r=build(doc,folder,trusted=bool(info['native']),optimize=optimize)
            key=secrets.token_hex(12)
            r['key']=key
            items={r['file']:(folder/r['file']).read_bytes(),
                   'result.json':(folder/'result.json').read_bytes(),
                   'report.html':(folder/'report.html').read_bytes(),
                   'crinkler.log':(folder/'crinkler.log').read_bytes(),
                   'build.zip':zipped(folder)}
            with self.lock:
                keep(self.outputs,key,items,6)
            return r

    def start_job(self,doc,args,measure=False):
        with self.lock:
            need(not self.shutdown,'Сеанс завершён')
            need(not any(j.thread.is_alive() for j in self.jobs.values()),'Поиск уже выполняется. Дождитесь остановки.')
            key=secrets.token_hex(12)
            job=MeasureJob()
            job.thread=threading.Thread(target=job.run,args=(self.linker,doc,args,measure),daemon=True)
            keep(self.jobs,key,job,3)
            job.thread.start()
            return dict(key=key)

    def measurement(self,key):
        with self.lock:
            need(type(key) is str and key in self.jobs,'Поиск устарел. Запустите заново.')
            return self.jobs[key]

    def post(self,route,body):
        if route=='effects-stop' and type(body) is dict:
            job=self.measurement(body.get('key'))
            job.cancel.set()
            return dict(ok=True)
        need(type(body) is dict and 'doc' in body,'Нет проекта')
        doc=body['doc']
        info=inspect(doc)
        if route=='check':
            return info
        if route=='save':
            return self.save(doc,body.get('saveId'))
        # Consent covers only the exact, inspected native source, never the
        # whole project directory. Newly imported overrides start disarmed.
        if info['native']:
            need(info['native']==body.get('trust'),'Просмотрите исходный код и разрешите его запуск')
        if route=='title-measure':
            return self.start_job(doc,dict(custom=body.get('custom'),trusted=bool(info['native'])),measure='titles')
        if route=='effects-measure':
            return self.start_job(doc,dict(catalog=body.get('catalog') is True,mini=body.get('mini') is True,
                                           trusted=bool(info['native'])),measure=True)
        if route=='player':
            return self.prepare(doc,info)
        if route=='audition':
            return self.audition(doc,info)
        if route=='build':
            return self.export(doc,info,body.get('optimize') is True)
        raise Problem('Нет такого действия')


class Bridge(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*_):
        pass

    def send(self,data,mime='application/json; charset=utf-8',status=200,extra=None):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('Referrer-Policy','no-referrer')
        policy=("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                "img-src 'self' blob: data:; connect-src 'self'; worker-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; "
                "base-uri 'none'; form-action 'none'; object-src 'none'")
        self.send_header('Content-Security-Policy',policy)
        for k,v in (extra or {}).items():
            self.send_header(k,str(v))
        self.end_headers()
        self.wfile.write(data)

    def json(self,value,status=200):
        self.send(encode(value),status=status)

    def get(self,route):
        studio=self.server.studio
        if not route:
            route='index.html'
        if re.fullmatch(r'[-\w]+\.(html|js|css|svg)',route):
            file=ROOT/'ui'/route
            if file.is_file():
                mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}
                return self.send(file.read_bytes(),mime[file.suffix]+'; charset=utf-8')
        if route=='init':
            return self.json(dict(initial=studio.initial,schema=SCHEMA,riverKeys=RIVER_KEYS,
                fxVersion=2,measureVersion=1,optics={k:web_library(k) for k in KINDS},
                fxCosts=optical_meter.reference_costs(),
                starters={k:blank(k) for k in KINDS},
                examples={k:example(k) for k in KINDS},
                duration=KINDS,files=studio.files(),
                releases={k:reference(k) for k in KINDS}))
        if route=='tools':
            return self.json(check())
        if route=='files':
            return self.json(studio.files())
        pieces=route.split('/')
        if len(pieces)==2 and pieces[0]=='effects-meter':
            return self.json(studio.measurement(pieces[1]).state)
        if len(pieces)==2 and pieces[0]=='materials':
            return self.json(studio.materials(pieces[1]))
        if len(pieces)==2 and pieces[0]=='project':
            return self.json(read(studio.project_path(pieces[1])))
        if len(pieces)==2 and pieces[0]=='source':
            return self.json(templates(pieces[1]))
        if len(pieces)==2 and pieces[0]=='wav':
            host,_=studio.lookup(pieces[1])
            return self.send(host.wave,'audio/wav',extra={'Content-Disposition':f'attachment; filename="{host.kind}.wav"'})
        if len(pieces)==3 and pieces[0]=='get':
            _,key,name=pieces
            with studio.lock:
                data=studio.outputs.get(key,{}).get(name)
            need(data is not None,'Сборка устарела. Соберите проект снова.')
            return self.send(data,'application/octet-stream',extra={'Content-Disposition':f'attachment; filename="{name}"'})
        self.json({'error':'Не найдено'},404)

    def route(self):
        try:
            path=urlsplit(self.path).path
            if (self.headers.get('Host')!=self.server.host or not path.startswith(self.server.prefix)
                    or self.headers.get('Origin',self.server.origin)!=self.server.origin
                    or self.headers.get('Sec-Fetch-Site','none') not in ('same-origin','none')):
                self.close_connection=True
                return self.json({'error':'Доступ запрещён'},403)
            route=path[len(self.server.prefix):]
            if self.command=='GET':
                return self.get(route)
            need(self.headers.get('X-4K-Demo-Studio')=='local' and self.headers.get_content_type()=='application/json',
                 'Требуется локальная сессия редактора')
            n=int(self.headers.get('Content-Length','0'))
            need(0<n<=MAX_DOC,'Нет данных или проект больше 2 МБ')
            answer=self.server.studio.post(route,parse(self.rfile.read(n)))
            if route=='audition':
                return self.send(answer,'audio/wav')
            self.json(answer)
        except (BrokenPipeError,ConnectionResetError):
            self.close_connection=True
        except (ValueError,OSError,UnicodeError,TypeError,KeyError,RecursionError) as e:
            self.close_connection=True
            with contextlib.suppress(OSError):
                self.json(dict(error=str(e)[:2048]),422)
        except Exception as e:
            self.close_connection=True
            traceback.print_exc()
            with contextlib.suppress(OSError):
                self.json(dict(error='Ошибка сборки · '+str(e)[:1200]),500)

    do_GET=do_POST=route


def local_server(initial,port,workspace):
    inspect(initial)
    srv=ThreadingHTTPServer(('127.0.0.1',port),Bridge)
    srv.studio=Studio(initial,workspace)
    srv.host='127.0.0.1:'+str(srv.server_address[1])
    srv.origin='http://'+srv.host
    srv.prefix='/'+secrets.token_urlsafe(24)+'/'
    return srv


def serve(initial,port,workspace,launch):
    srv=local_server(initial,port,workspace)
    address=srv.origin+srv.prefix
    print('4K Demo Studio · локальный редактор')
    print(address,flush=True)
    if launch:
        webbrowser.open(address)
    print('Для выхода нажмите Ctrl+C',flush=True)
    def stop(*_):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM,stop)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
        srv.studio.close()
    return 0
