"""CLI for headless builds, track exchange, and reproducibility checks."""
import argparse
import json
import sys
from pathlib import Path
from .compiler import build
from .emitter import emit, write, check_source, shader
from .player import Player
from .project import KINDS, ROOT, TRACKS, Problem, need, read, parse, reference, split, validate, blank
from .toolchain import check



def inputs(args):
    doc=read(args.project)
    for name in TRACKS:
        path=getattr(args,name,None)
        if path:
            if name=='graphics' and doc.get('engine')=='river' and path.suffix=='.frag':
                doc['graphics']['shader']=path.read_text(encoding='ascii')
            else:
                doc[name]=parse(path.read_bytes())
    validate(doc)
    shader(doc)
    return doc


def verdict(r):
    print(f"{r['file']}  {r['size']} / 4096 B  Δ {r['size']-4096:+}  "
          f"{'совпадает с релизом' if r['exact'] else 'изменён'}  ({r['seconds']:.2f} с)")
    print('SHA-256',r['sha256'])


def verify(projects,base,against=None,trusted=False):
    results=[]
    for project in projects:
        doc=read(project)
        validate(doc)
        kind=doc['engine']
        out=base/kind
        ref=reference(kind)
        result=build(doc,out,trusted=trusted)
        verdict(result)
        if against:
            original=against if against.is_file() else against/result['file']
            same=original.read_bytes()==(out/result['file']).read_bytes()
            result['byte_compare']=same
            print('Сравнение с файлом',original,'OK' if same else 'DIFF')
        with Player(doc,trusted=trusted) as player:
            media=player.verify()
            (out/(kind+'.wav')).write_bytes(player.wave)
        result['media']=media
        media['shader']=result['shader_sha256']==ref['shader_sha256']
        print('Минифицированный GLSL',media['shader'])
        print('PCM   ',media['wav_sha256'],'OK' if media['wav'] else 'DIFF',flush=True)
        result['verified']=all([result['exact'],result.get('byte_compare',True),media['wav'],media['shader']])
        results.append(result)
    path=base/'verification.json'
    write(path,json.dumps(results,ensure_ascii=False,indent=2)+'\n')
    print(path)
    return 0 if all(r['verified'] for r in results) else 1


def parser():
    p=argparse.ArgumentParser(description='4K Demo Studio · редактор Win32-интро и сборщик проектов')
    cmd=p.add_subparsers(dest='command')
    edit=cmd.add_parser('edit',help='открыть локальную IDE')
    edit.add_argument('project',nargs='?',default='river')
    edit.add_argument('--port',type=int,default=0)
    edit.add_argument('--no-open',action='store_true',help='напечатать адрес без открытия браузера')
    edit.add_argument('--workspace',type=Path,default=ROOT/'workspace')
    cmd.add_parser('doctor',help='проверить зависимости сборки')
    new=cmd.add_parser('new',help='создать пустой проект')
    new.add_argument('engine',choices=KINDS)
    new.add_argument('--title')
    new.add_argument('-o','--out',type=Path,required=True)
    for name,helptext in (('build','собрать EXE и сохранить отчёт Crinkler'),('emit','подготовить исходники без линковки'),
                          ('split','разделить проект на файлы дорожек'),('join','собрать дорожки в единый проект'),
                          ('check','проверить данные и шаблон GLSL')):
        c=cmd.add_parser(name,help=helptext)
        c.add_argument('project',help='river, файл .4k.json или каталог дорожек')
        for track in TRACKS:
            c.add_argument('--'+track,type=Path,metavar='FILE',help='заменить дорожку '+track)
        if name!='check':
            c.add_argument('-o','--out',type=Path,required=name in ('join','split'))
        if name=='build':
            c.add_argument('--optimize',action='store_true',help='искать новый план сжатия, бывает долго')
            c.add_argument('--require-4k',action='store_true',help='код возврата 3 при превышении лимита')
            c.add_argument('--against',type=Path,help='напрямую сравнить байты с указанным EXE')
        if name in ('build','emit'):
            c.add_argument('--trust-source',action='store_true',help='разрешить собственный код C в файле проекта')
    title=cmd.add_parser('titles',help='измерить заголовки окна EXE реальными сборками')
    title.add_argument('project',help='проект')
    title.add_argument('--custom',help='дополнительный вариант, до 63 печатных символов ASCII')
    title.add_argument('--trust-source',action='store_true',help='разрешить собственный код C')
    title.add_argument('-o','--out',type=Path,help='новый каталог сборок и отчёт titles.json')
    meter=cmd.add_parser('effects',help='измерить стек и каждый эффект реальными сборками Crinkler')
    meter.add_argument('project',help='проект с эффектами или движок с --catalog')
    meter.add_argument('--mini',action='store_true',help='измерить остальные эффекты в версии Мини')
    meter.add_argument('--catalog',action='store_true',help='добавить остальные эффекты с настройками по умолчанию')
    meter.add_argument('--trust-source',action='store_true',help='разрешить собственный код C')
    meter.add_argument('-o','--out',type=Path,help='новый каталог сборок и отчёт effects.json')
    v=cmd.add_parser('verify',help='проверить сборку, звук и шейдер')
    v.add_argument('projects',nargs='*',metavar='PROJECT')
    v.add_argument('-o','--out',type=Path,default=ROOT/'build/verify')
    v.add_argument('--against',type=Path,help='путь к каталогу релиза или одному EXE')
    v.add_argument('--trust-source',action='store_true')
    return p


def main():
    args=parser().parse_args(sys.argv[1:] or ['edit'])
    try:
        if args.command=='new':
            doc=blank(args.engine,args.title)
            with args.out.open('x',encoding='utf8') as file:
                file.write(json.dumps(doc,ensure_ascii=False,indent=2)+'\n')
            print(args.out)
            return 0
        if args.command=='doctor':
            rows=check()
            for row in rows:
                print(f"{'OK' if row['ok'] else '!!'}  {row['name']}  {row['version']}  {row['path']}")
            return int(not all(row['ok'] for row in rows))
        if args.command=='edit':
            from .server import serve
            return serve(inputs(args),args.port,args.workspace,not args.no_open)
        if args.command=='verify':
            need(not args.against or not args.against.is_file() or len(args.projects)<=1,
                 'Для сравнения с одним EXE укажите ровно один проект')
            return verify(args.projects or list(KINDS),args.out.resolve(),args.against,args.trust_source)
        doc=inputs(args)
        if args.command=='titles':
            from .titles import measure
            if args.out:
                need(not args.out.exists(),'Выберите новый каталог для замеров')
                args.out.mkdir(parents=True)
            report=measure(doc,custom=args.custom,trusted=args.trust_source,keep=args.out)
            for row in report['rows']:
                print(f"{row['title'] or 'Без заголовка'} · {row['size']} Б · к текущему {row['delta']:+} Б")
            if args.out:
                write(args.out/'titles.json',json.dumps(report,ensure_ascii=False,indent=2)+'\n')
            return 0
        if args.command=='effects':
            from .optical_meter import measure
            if args.out:
                need(not args.out.exists(),'Выберите новый каталог для замеров')
                args.out.mkdir(parents=True)
            def step(**s):
                print(f"{1+s['checked']}/{s['total']}  {s['name']}",flush=True)
            report=measure(doc,catalog=args.catalog or args.mini,mini=args.mini,trusted=args.trust_source,keep=args.out,progress=step)
            print(f"Без эффектов {report['base']} Б · со стеком {report['size']} Б · эффекты вместе {report['size']-report['base']:+} Б")
            for row in report['rows']:
                tail=(f" · добавка по порядку {row['increment']:+} Б · EXE без слоя {row['without']} Б"
                      if 'increment' in row and 'without' in row else '')
                print(f"{row['name']} · к базе {row['extra']:+} Б · EXE с одним эффектом {row['alone']} Б{tail}")
            if args.out:
                write(args.out/'effects.json',json.dumps(report,ensure_ascii=False,indent=2)+'\n')
            return 0
        elif args.command=='check':
            check_source(doc,trusted=True)
            print('OK',doc['title'],'·',doc['engine'])
            if doc.get('source'):
                print('Содержит нативный код. Для сборки требуется --trust-source.')
        elif args.command=='split':
            split(doc,args.out)
        elif args.command=='join':
            write(args.out,json.dumps(doc,ensure_ascii=False,indent=2)+'\n')
        else:
            folder=(args.out or ROOT/'build'/doc['engine']).resolve()
            if args.command=='emit':
                emit(doc,folder,trusted=args.trust_source)
            else:
                result=build(doc,folder,trusted=args.trust_source,optimize=args.optimize)
                verdict(result)
                print(folder/result['file'])
                for row in result['budget']:
                    print(f"{row['packed']:8.2f} B  {row['name']}")
                if args.against:
                    need((folder/result['file']).read_bytes()==args.against.read_bytes(),'Байты различаются')
                    print('Побайтовое сравнение OK')
                if args.require_4k and not result['within']:
                    return 3
    except (Problem,OSError,UnicodeError,ValueError) as e:
        print(str(e),file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 130
    return 0
