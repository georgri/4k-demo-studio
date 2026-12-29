"""Tiny operators for the bundled Night River scene.

Reuse the scene's existing light kernel, two camera rays, train projection,
wind and grain. No additional framebuffer, GL entry points or texture.
Non-stock shaders fall back to the portable mini kernels.
"""
from .mini import amount, animated
from .optical_shader import expression, num

RAY='vec3 rd = normalize(u.x * r + u.y * v + {{camera.lens}} * f);'
LIGHT='float d = dot(q, q);'
SUN='c += i * (vec3(.5, .6, 1)'
FINAL='o = vec4(pow(c, vec3({{graphics.gamma}}))'
ANCHORS=(RAY,LIGHT,SUN,FINAL,'vec3 a = shade(ro, rd, 1.);','ro = vec3({{camera.x}}',
         'q.y *= s;','.006 * exp(-sqrt(d)','k *= k;',' + .006 * exp(',
         'i * .03 * mix(', '8. * exp(-abs(d.y)', '6. * exp(-abs(d.y)',
         ' * exp(-length(d) * 15.)', '(1. - q.y), .25)', 'c += a;',
         'vec2 u, q = gl_FragCoord.xy / vec2(1920, 1080);',
         ' * {{camera.sway}}', ' * {{graphics.grain}}','A = {{music.speed}}',
         'Z = float(t) * .001;', 'vec3 N, G;')


def compatible(shader):
    return all(shader.count(marker)==1 for marker in ANCHORS)


def apply(text,doc,stack):
    if not stack:
        return text
    # Merge repeated operations on a single physical quantity. Static
    # coefficients become literals before minification, even after key edits.
    def gain(kind,scale,base=0):
        k=base
        curves=[]
        for layer in stack:
            if layer['type']!=kind:
                continue
            if animated(layer):
                # Inside lt() the local t is a ray distance. Read animation
                # time from the global seconds instead, also in lamp kernels.
                term=expression(doc,layer,'amount').replace('T.x','(1000.*Z)')
                curves.append(num(scale*.01)+'*'+term)
            else:
                k+=scale*.01*amount(layer)
        return '('+'+'.join([num(round(k,7))]+curves)+')' if curves else num(round(k,7))

    tags={x['type'] for x in stack}
    before=[]
    lamp=[]
    after=[]
    if 'grain' in tags:
        text=text.replace(' * {{graphics.grain}}',' * '+gain('grain',.115,doc['graphics']['grain']))
    if 'float' in tags:
        text=text.replace(' * {{camera.sway}}',' * '+gain('float',.037,doc['camera']['sway']))
    if 'shade' in tags:
        text=text.replace('(1. - q.y), .25)','(1. - q.y), '+gain('shade',1.125,.25)+')')
    if 'bloom' in tags:
        text=text.replace('.006 * exp(-sqrt(d)',gain('bloom',.058,.006)+' * exp(-sqrt(d)')
    if 'ghost' in tags:
        text=text.replace('i * .03 * mix(','i * '+gain('ghost',.15,.03)+' * mix(')
    if 'streak' in tags:
        text=text.replace('(8. * exp(-abs(d.y)','('+gain('streak',42,8)+' * exp(-abs(d.y)')
        text=text.replace('+ 6. * exp(-abs(d.y)','+ '+gain('streak',18,6)+' * exp(-abs(d.y)')
    if 'star' in tags:
        text=text.replace(' * exp(-length(d) * 15.)',' * '+gain('star',9,1)+' * exp(-length(d) * 15.)')
    if 'iris' in tags:
        lamp.append('r*='+gain('iris',2,1)+';')
    if 'oval' in tags:
        lamp.append('q.y/='+gain('oval',3.4,1)+';')
    if 'rack' in tags:
        lamp.append('r+=.003*t*abs(smoothstep(48.,250.,t)-'+gain('rack',1.)+');')
    if 'tilt' in tags:
        before.append('u+=float(2*k-1)*abs(u.y)*'+gain('tilt',.009)+';')
    if 'pan' in tags:
        before.append('u.x+=float(2*k-1)*'+gain('pan',.016)+';')
    if 'breathing' in tags:
        before.append('u/=1.+'+gain('breathing',.045)+'*(1.-cos(1.9635*Z));')
    if 'weave' in tags:
        before.append('u.x+=(hs(vec2(floor(Z*24.)))-.5)*'+gain('weave',.025)+';')
    if 'heat' in tags:
        before.append('u.x+=sin(u.y*130.+Z*5.)*max(-u.y,0.)*'+gain('heat',.017)+';')
    if 'dolly' in tags:
        a=gain('dolly',.5)
        # Both subpixel rays must use the same camera. Move it only once.
        before.append('u/=1.+'+a+';')
        text=text.replace('vec2 u, q =','ro-='+a+'*f*24.; L+='+a+'*f*24.;\n\tvec2 u, q =')
    if 'halo' in tags:
        text=text.replace('float d = dot(q, q);','float d = dot(q, q);\n\t\tG.r+='+
                          gain('halo',.07)+'*length(c)*exp(-sqrt(d)/t*34.);')
    if 'rays' in tags:
        text=text.replace(SUN,'c+=i*'+gain('rays',1.4)+'*exp(-length(d)*4.)*pow(abs(cos(atan(d.y,d.x)*15.)),8.);\n\t'+SUN)
    if 'echo' in tags:
        # Draw one earlier set of train lamps. No second scene draw.
        tail=('vec3 oldLamp=L-vec3(.16*{{music.speed}},0.,0.);'
              'vec2 trail=u-vec2(dot(oldLamp,r),dot(oldLamp,v))/max(dot(oldLamp,f),.01)*{{camera.lens}};'
              'c+=i*'+gain('echo',.006)+'*vec3(1.,.78,.53)/(dot(trail,trail)+.003);')
        text=text.replace(SUN,tail+'\n\t'+SUN)
    if 'leak' in tags:
        after.append('c+=vec3(1.,.21,.04)*exp(-q.x*8.)*'+gain('leak',.4)+';')
    if 'dirt' in tags:
        after.append('c+=step(.993,hs(floor(q*vec2(640.,360.))))*'+gain('dirt',.07)+';')
    if 'fringe' in tags:
        after.append('c.r=clamp(c.r-dFdx(c.r)*u.x*'+gain('fringe',1.4)+',0.,1.);')
    if lamp:
        text=text.replace('q.y *= s;','q.y *= s;\n\t\t'+' '.join(lamp))
    return text.replace(RAY,' '.join(before+[RAY])).replace(FINAL,' '.join(after+[FINAL]))
