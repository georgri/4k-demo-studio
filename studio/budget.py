"""Read the actual fixed-point bit accounting from the Crinkler HTML report."""
import json
import re
from collections import defaultdict


def budget(log,html,size,sections,kind,native=False):
    """Use symbol cuts only for stable segments. Always check full stream coverage."""
    try:
        precision=int(re.search(r'const BIT_PRECISION = (\d+)',html)[1])
        table=json.loads(re.search(r'const sizefill = (\[.*?\])',html)[1])
        stream=int(re.search(r'Real compressed total size: (\d+)',log)[1])
        end=len(table)-1
        pos={k:int(v) for k,v in re.findall(r'^      (\S+)\s+(\d+)\s+\d+\.\d+',log,re.M)}
        totals=defaultdict(lambda:[0,0])
        intervals=[]
        extra={'.lens':'Оптика · код OpenGL','.optics':'Оптика · GLSL'}
        cuts=[]
        for section in sections:
            lo=section['offset']
            if lo is None:
                continue
            label=extra.get(section['name'])
            if label:
                cuts.append((lo,lo+section['raw'],label))
        def segment(label,a,b):
            if a==b:
                return
            intervals.append((a,b))
            totals[label][0]+=b-a
            totals[label][1]+=table[b]-table[a]
        def part(label,a,b):
            if isinstance(a,str):
                a=pos[a]
            if isinstance(b,str):
                b=pos[b]
            # Linker reuse can put the optional sections inside the legacy
            # symbol ranges. Split their intersections without double-counting.
            for start,stop,description in sorted(cuts):
                if stop<=a or start>=b:
                    continue
                segment(label,a,max(a,start))
                segment(description,max(a,start),min(stop,b))
                a=min(stop,b)
            segment(label,a,b)

        def generic():
            for section in sections:
                if section['offset'] is not None:
                    start=section['offset']
                    part(section['name'],start,start+section['raw'])

        def group():
            imports='Импорт Win32'
            for s in sections:
                lo=s['offset']
                if lo is None:
                    continue
                name=s['name']
                hi=lo+s['raw']
                if lo in (pos['_Import'],pos['_DLLNames']):
                    name=imports
                elif name=='.rdata':
                    name='GLSL' if s['raw']>512 else 'Константы и имена'
                elif name=='.data':
                    name='Состояние Win32'
                elif name=='.text':
                    name='Программа и синтез'
                elif name=='exports':
                    name='Экспорт GPU'
                part(name,lo,hi)

        def covered():
            cursor=0
            for a,b in sorted(intervals):
                if cursor!=a or a>=b:
                    return False
                cursor=b
            return cursor==end
        if not native:
            try:
                group()
            except (KeyError,IndexError):
                intervals.clear()
        if not covered():
            intervals.clear()
            totals.clear()
            generic()
        if not covered():
            return sections
        rows=[dict(name=k,raw=v[0],packed=v[1]/(8*precision)) for k,v in totals.items()]
        rows.extend([dict(name='Округление и служебные биты',raw=0,packed=stream-(table[end]-table[0])/(8*precision)),
                     dict(name='PE и распаковщик',raw=0,packed=size-stream)])
        return sorted(rows,key=lambda x:-x['packed'])
    except (TypeError,KeyError,AttributeError,IndexError,ValueError):
        return sections
