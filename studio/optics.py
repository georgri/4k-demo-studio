"""Shared optical track definitions. The document contains data only, never GLSL."""
from .project import duration, need, number, exact_keys


def field(title, value, low=0, high=100, unit='%', step=1):
    return dict(title=title, default=value, min=low, max=high, unit=unit, step=step)


def effect(group, name, description, amount, **params):
    return dict(group=group, name=name, description=description,
                params=dict(amount=field('Сила',amount), **params))


LENS='Объектив'
LIGHT='Свет'
COLOR='Цвет и плёнка'
MOVE='Движение'
AIR='Среда'
angle=field('Угол',13,-180,180,'°')
speed=field('Скорость',100,0,300)
size=field('Масштаб',100,5,250)
center=dict(x=field('Центр X',50), y=field('Центр Y',50))
source=dict(x=field('Свет X',88.33,0,100,'%',.01),y=field('Свет Y',23.43,0,100,'%',.01))
lights=dict(lamp=field('Ближний фонарь',100),bridge=field('Фонари моста',100),signal=field('Сигналы',100))
catalog={
    'iris':effect(LENS,'Круглое боке','Диски света в нерезкой части кадра. Фокус можно оставить на переднем плане.',48,
                  radius=size, near=field('Размытие ближнего плана',0)),
    'oval':effect(LENS,'Овальное боке','Вертикальные блики расфокусированного фона.',52,
                  radius=size, near=field('Размытие ближнего плана',0),ratio=field('Вытянутость',177,100,300)),
    'rack':effect(LENS,'Перевод фокуса','На нуле резкость на переднем плане, на 100% на дальнем. Анимируйте силу для перехода.',40,
                  radius=field('Радиус',16,0,40,' px',.5)),
    'tilt':effect(LENS,'Наклон плоскости резкости','Узкая резкая полоса с постепенно размытыми краями.',55,
                  center=field('Высота',50),width=field('Ширина',12),angle=field('Наклон',-8,-90,90,'°')),
    'dolly':effect(LENS,'Компенсированный наезд','Меняет масштаб дальнего плана на общем плане. Положение переднего сохраняется.',55,
                   x=field('Точка схода X',50),y=field('Точка схода Y',16.4,0,100,'%',.1)),
    'breathing':effect(LENS,'Дыхание фокуса','Небольшое изменение угла обзора при перефокусировке.',38,
                       period=field('Период',3200,100,30000,' мс',10),**center),
    'ghost':effect(LIGHT,'Внутренние блики · Lens flare','Цветные отражения источника относительно центра объектива. Координаты в полном кадре.',25,
                   radius=size,**source),
    'streak':effect(LIGHT,'Анаморфная полоса','Узкие полосы света. Регуляторы источников независимы, ноль отключает блик.',36,
                    length=field('Длина',100,5,250),**lights),
    'star':effect(LIGHT,'Дифракционные лучи','Восьмилучевые звёзды с изменяемым поворотом.',68,
                  angle=angle,length=field('Длина',100,5,250),**lights),
    'bloom':effect(LIGHT,'Мягкое свечение · Bloom','Мягкая засветка вокруг светлых контуров.',35,
                   radius=size,threshold=field('Порог',18)),
    'halo':effect(LIGHT,'Ореол плёнки · Halation','Красноватый ореол по внешней границе ярких деталей.',33,
                  radius=size,threshold=field('Порог',25)),
    'rays':effect(LIGHT,'Объёмные лучи','Радиальные лучи из светлых участков вокруг выбранного центра.',48,
                  length=field('Длина',60),**center),
    'fringe':effect(COLOR,'Хроматическая аберрация','Каналы расходятся сильнее к краям кадра.',75,**center),
    'shade':effect(COLOR,'Виньетка','Плавное затемнение краёв с настраиваемым центром.',66,
                   radius=field('Радиус',100,20,180),**center),
    'grain':effect(COLOR,'Плёночное зерно','Шум меняется с яркостью, частотой кадров и размером зерна.',66,
                   scale=field('Размер',1,.5,5,' px',.1),fps=field('Частота',24,1,60,' к/с')),
    'leak':effect(COLOR,'Засветка плёнки · Light leak','Тёплый блик от края кадра, медленно меняющий форму.',28,
                  angle=field('Угол',0,-180,180,'°'),speed=speed),
    'pan':effect(MOVE,'Смаз движения','Направленная выдержка вдоль заданной оси.',52,
                 angle=field('Угол',0,-180,180,'°'),length=field('Длина',54,1,160,' px')),
    'float':effect(MOVE,'Покачивание камеры','Плавное смещение и небольшой крен камеры с запасом по краям.',10,
                   speed=speed,roll=field('Крен',100,0,200)),
    'weave':effect(MOVE,'Дрожание плёнки','Микросдвиг кадра и угла на каждом шаге киноплёнки.',5,
                   fps=field('Частота',24,1,60,' к/с'),roll=field('Крен',100,0,200)),
    'echo':effect(MOVE,'Послесвечение · Afterimage','Вторая экспозиция из более раннего кадра. При перемотке берётся то же время.',44,
                  delay=field('Задержка',160,10,2500,' мс',1)),
    'dirt':effect(AIR,'Пыль на объективе','Неподвижная пыль на стекле проявляется в свете.',36,
                  scale=size,density=field('Плотность',50)),
    'heat':effect(AIR,'Тепловая дымка','Дрожание воздуха ниже выбранной высоты.',40,
                  height=field('Граница',50),speed=speed,scale=size),
}
MAX_STACK=32
MAX_KEYS=128


def definitions(kind):
    result={k:{**spec,'params':spec['params'].copy()} for k,spec in catalog.items()}
    result['dolly']['params'].update(x=field('Точка схода X',66.7,0,100,'%',.1),
                                     y=field('Точка схода Y',42.4,0,100,'%',.1))
    return result


def validate_effects(doc):
    stack=doc.get('effects',[])
    need(type(stack) is list and len(stack)<=MAX_STACK, f'Эффекты · максимум {MAX_STACK} слоёв')
    spec=definitions(doc['engine'])
    echo=0
    count=0
    for i,layer in enumerate(stack):
        label=f'Эффект {i+1}'
        need(type(layer) is dict and type(layer.get('type')) is str and layer['type'] in spec,
             label+' · неизвестный тип')
        need(not set(layer)-{'type','enabled','params','keys','osc','ease','mini'},label+' · неизвестное поле')
        need(type(layer.get('enabled',True)) is bool,label+' · включение должно быть логическим')
        need(type(layer.get('mini',False)) is bool,label+' · мини должен быть логическим')
        if layer['type']=='echo' and layer.get('enabled',True):
            echo+=1
        params=spec[layer['type']]['params']
        for field_name in ('params','keys','osc'):
            values=layer.get(field_name,{})
            need(type(values) is dict and set(values)<=set(params),label+' · неизвестный параметр в '+field_name)
            for name,v in values.items():
                p=params[name]
                tag=label+' · '+p['title']
                def amount(x):
                    number(x,p['min'],p['max'],tag)
                if field_name=='keys':
                    need(type(v) is list and 0<len(v)<=MAX_KEYS,tag+f' · от 1 до {MAX_KEYS} ключей')
                    count+=len(v)
                    last=-1
                    for frame in v:
                        exact_keys(frame,('ms','value'),tag)
                        last=number(frame['ms'],last+1,duration(doc)-1,tag,True)
                        amount(frame['value'])
                elif field_name=='osc':
                    need(name not in layer.get('keys',{}),tag+' · выберите ключи или пульсацию')
                    exact_keys(v,('from','to','period','phase'),tag)
                    amount(v['from'])
                    amount(v['to'])
                    number(v['period'],0,120000,tag,True)
                    need(v['period']>=40,tag+' · проверьте период')
                    number(v['phase'],0,100,tag)
                else:
                    amount(v)
        need(layer.get('ease','smooth') in ('linear','smooth','step'),label+' · неизвестная интерполяция')
    need(echo<=1,'Послесвечение использует один дополнительный кадр. Отключите второй слой послесвечения.')
    need(count<=512,'Эффекты · не более 512 ключей на проект')


def active(doc):
    """Elide disabled layers and exact no-ops before any toolchain changes."""
    def visible(f):
        if not f.get('enabled',True):
            return False
        if f['type']=='rack':
            return True
        if 'amount' in f.get('osc',{}):
            wave=f['osc']['amount']
            return wave['from'] or wave['to']
        if 'amount' in f.get('keys',{}):
            return any(k['value'] for k in f['keys']['amount'])
        return f.get('params',{}).get('amount',catalog[f['type']]['params']['amount']['default'])
    return [f for f in doc.get('effects',[]) if visible(f)]
