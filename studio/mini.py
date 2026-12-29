"""Partition an ordered effect stack without introducing an implicit GL pass.

Cheap layers are baked into the stock engine up to the first full layer.
After that layer sampling must use its output, so the remaining operations
stay in the optical shader. No layer can move across that boundary.
"""
from dataclasses import dataclass
from .optics import active, catalog

LOOK={
    'fringe':'Красный канал смещён по горизонтали. Сдвиг растёт к краям.',
    'shade':'Радиальное затемнение от центра холста.',
    'grain':'Мелкий меняющийся шум без отдельной настройки размера.',
    'float':'Горизонтальный ход камеры по синусоиде, без крена.',
    'weave':'Короткий горизонтальный сдвиг на каждом такте плёнки.',
    'breathing':'Периодическое изменение масштаба вокруг центра.',
    'heat':'Волна по строкам в нижней части кадра.',
    'dolly':'Увеличение дальнего плана за набережной.',
    'ghost':'Одно отражение ярких деталей через центр кадра.',
    'streak':'Горизонтальный след от ярких пикселей.',
    'star':'Крест света вдоль двух осей вместо восьми лучей.',
    'bloom':'Один мягкий ореол от светлых участков.',
    'halo':'Тёплый красный ореол вокруг светлых участков.',
    'pan':'Смаз вдоль горизонтальной оси.',
    'iris':'Мягкое пятно на дальнем плане. Апертура приближена сглаживанием по двум осям.',
    'oval':'Вытянутые по вертикали пятна дальнего плана.',
    'rack':'Переключение между двумя планами с разной резкостью.',
    'tilt':'Резкая горизонтальная полоса посередине кадра.',
    'rays':'Лучи из нескольких масштабированных копий света.',
    'dirt':'Редкие неподвижные пылинки по поверхности кадра.',
    'leak':'Тёплая засветка у левой границы.',
    'echo':'Одна дополнительная экспозиция с фиксированной задержкой 160 мс.',
}
RIVER_LOOK={
    'grain':'Используется шум, уже встроенный в сцену.',
    'shade':'Усиление встроенного затемнения по краям.',
    'ghost':'Усиление цепочки бликов от поезда.',
    'star':'Усиление лучей вокруг фар поезда.',
    'streak':'Усиление горизонтальной полосы от фар.',
    'float':'Усиление движения камеры в самой сцене.',
    'weave':'Микросдвиг луча камеры с частотой 24 Гц.',
    'bloom':'Увеличение свечения ламп в исходном шейдере.',
    'halo':'Красный ореол в функции источников света.',
    'iris':'Увеличение дисков точечных источников света.',
    'oval':'Вытянутые отражения и овальные пятна фонарей.',
    'fringe':'Лёгкое расхождение красного по горизонтальному перепаду яркости.',
    'dolly':'Одновременный сдвиг камеры и изменение фокусного расстояния.',
    'echo':'Повторная выборка огней движущегося поезда со смещением во времени.',
    'pan':'Разнос двух лучей по горизонтали в исходном шейдере.',
    'rack':'Изменение размера дальних и ближних огней.',
    'tilt':'Узкая резкая полоса между двумя областями расфокусировки.',
    'rays':'Расходящееся сияние вокруг фар поезда.',
    'dirt':'Разреженные пылинки с фиксированным положением.',
}
GL_LOOK={
    'iris':'Четыре выборки на дальнем плане.',
    'oval':'Четыре выборки с вертикальным растяжением.',
    'rack':'Два плана, один уровень размытия.',
    'star':'Четыре луча из ярких пикселей.',
    'dolly':'Зум верхнего плана с горизонтальной границей.',
    'rays':'Четыре выборки в направлении центра.',
    'dirt':'Редкие светлые точки в пространстве экрана.',
}


def amount(layer):
    return layer.get('params',{}).get('amount',catalog[layer['type']]['params']['amount']['default'])


def animated(layer):
    return any(layer.get(mode,{}).get('amount') for mode in ('keys','osc'))


@dataclass
class Plan:
    inline: list
    post: list

    @property
    def baked(self):
        return len(self.inline)

    @property
    def profile(self):
        if self.post:
            return 'mixed' if self.baked else 'gl'
        if self.inline:
            return 'mini'
        return 'base'


def plan(doc):
    live=active(doc)
    count=0
    if not doc.get('source'):
        for f in live:
            if not f.get('mini'):
                break
            count+=1
    from .mini_river import compatible
    if not compatible(doc['graphics']['shader']):
        count=0
    return Plan(live[:count],live[count:])


def select(doc,stack):
    """The mini shader always sees just the active strength track."""
    chosen=[]
    for f in stack:
        if not f.get('mini'):
            chosen.append(f)
            continue
        copy=dict(type=f['type'],mini=True)
        for group in ('params','osc','keys'):
            if 'amount' in f.get(group,{}):
                copy[group]=dict(amount=f[group]['amount'])
        if 'ease' in f:
            copy['ease']=f['ease']
        chosen.append(copy)
    return dict(doc,effects=chosen)
