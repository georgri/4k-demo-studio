"""One source of optical kernels for the browser and the Win32 compiler.

Coordinates are top-left, in 1080p design pixels or normalized viewport UV.
Q maps from the camera crop back to the full design. Source data for light
anchors comes from the same clock as the renderer, never from wall time.
"""
import re
from .project import need
from .optics import active, definitions
from . import mini_shader

# These operate on the current colour. All others must resample the previous
# layer. Packing consecutive colour operators avoids extra screen copies.
LOCAL={'shade','grain','ghost','streak','star','echo','leak'}
MIPPED={'iris','oval','rack','tilt','bloom','halo','rays','dirt'}


def num(value):
    # Fixed decimal output prevents expression injection and avoids negative
    # zero, E notation and accidentally generating adjacent unary minus signs.
    value=float(value)
    s=f'{abs(value):.10f}'.rstrip('0')
    if s.startswith('0.'):
        s=s[1:] if s!='0.' else '0.'
    return '(-'+s+')' if value<0 and s!='0.' else s


def expression(doc,f,key):
    v=f.get('osc',{}).get(key)
    if v:
        period=v['period']
        angle=f'6.2831853*(T.x/{num(period)}+{num(v["phase"]/100)})'
        return f'mix({num(v["from"])},{num(v["to"])},.5-.5*cos({angle}))'
    frames=f.get('keys',{}).get(key)
    if not frames:
        return num(f.get('params',{}).get(key,definitions(doc['engine'])[f['type']]['params'][key]['default']))
    # Avoid a deeply nested mix(...) on long tracks. Disjoint intervals make
    # the sum telescope, with constant extension on either side.
    parts=[num(frames[0]['value'])]
    for p,q in zip(frames,frames[1:]):
        if q['value']==p['value']:
            continue
        if f.get('ease')=='step':
            u=f'step({num(q["ms"])},T.x)'
        elif f.get('ease')=='linear':
            u=f'clamp((T.x-{num(p["ms"])})/{num(q["ms"]-p["ms"])},0.,1.)'
        else:
            u=f'smoothstep({num(p["ms"])},{num(q["ms"])},T.x)'
        parts.append(f'{num(q["value"]-p["value"])}*{u}')
    return '('+'+'.join(parts)+')' if len(parts)>1 else parts[0]


def history(doc):
    return next((expression(doc,f,'delay') for f in active(doc) if f['type']=='echo'),None)


LIB="""
const vec2 D=vec2(1920.,1080.);
float sat(float v){return clamp(v,0.,1.);}
float peak(vec3 v){return max(max(v.x,v.y),v.z);}
mat2 rot(float a){float x=cos(a),y=sin(a);return mat2(x,y,-y,x);}
float noiseAt(vec2 z){
    vec3 n=fract(z.xyx*vec3(.1031,.103,.0973));
    n+=dot(n,n.yzx+33.33);
    return fract((n.x+n.y)*n.z);
}
float field(vec2 z){
    vec2 i=floor(z),u=fract(z);
    u*=u*(3.-2.*u);
    return mix(mix(noiseAt(i),noiseAt(i+vec2(1,0)),u.x),
               mix(noiseAt(i+vec2(0,1)),noiseAt(i+1.),u.x),u.y);
}
float soft(vec2 z){return 1./(1.+dot(z,z)*31.);}
vec3 screen(vec3 c,vec3 add){return c+(1.-c)*min(add,vec3(1.));}
float visibility(vec2 z){
    vec2 d=min(z,1.-z);
    return smoothstep(-.012,.012,min(d.x,d.y));
}
vec2 projectPoint(vec2 q){return (q-R.xy)/R.zw;}
float disk(vec2 z,float r){
    float d=length(z)/r;
    return (1.-smoothstep(.88,1.,d))*(.25+.75*smoothstep(.55,.93,d))+.15*soft(z/(r*4.));
}
vec3 sparkle(vec2 z,float strength,vec3 tint,float a,float l,float angle){
    vec2 w=rot(angle)*z;
    float b=12.+210.*a;
    vec2 extent=vec2(b*strength*l,2.6);
    float h=soft(w/extent)+soft(w.yx/extent);
    w=rot(.785398)*w;
    extent.x*=.72;
    return tint*(h+soft(w/extent)+soft(w.yx/extent)+soft(z/21.));
}
vec3 stripe(vec2 z,float strength,vec3 tint,float a,float l){
    float w=(250.+640.*a)*strength*l;
    return tint*(soft(z/vec2(w,3.8))+soft(z/vec2(w*.5,16.)))+
           vec3(1.,.92,.8)*soft(z/vec2(140.*strength,2.4));
}
"""
# Parameters use @id tokens only here. They are replaced by known expressions
# or uniforms on the server. No project strings are interpolated as shader code.
KERNELS={
'fringe':"""
    vec2 c=vec2(@x,@y)*.01;
    vec2 q=P-c;
    C.r=sampleAt(c+q/(1.+a*.0125)).r;
    C.g=sampleAt(c+q/(1.+a*.00625)).g;
""",
'shade':"""
    float r=length((P-vec2(@x,@y)*.01)*D);
    float d=sat((r*100./@radius-140.)/993.);
    C*=1.-a*d*d;
""",
'grain':"""
    float n=floor(T.x*.001*@fps);
    vec2 q=floor(P*D/@scale)+mod(n*vec2(53.,79.),997.);
    float g=noiseAt(q)+noiseAt(q+37.)-1.;
    C+=g*a*(.051+.095*sqrt(dot(C,vec3(.25,.5,.25))));
""",
'float':"""
    float s=T.x*.00001*@speed;
    vec2 shift=vec2(23.,14.)*(sin(vec2(.88,1.43)*s+vec2(0,.4))+
                         vec2(.23,.17)*sin(vec2(2.1,3.21)*s+vec2(0,.4)));
    float roll=.00018*sin(s+.73)*@roll;
    C=sampleAt(.5+(rot(-a*roll)*((P-.5)*D-a*shift))/(D*(1.+.085*a)));
""",
'weave':"""
    float f=floor(T.x*.001*@fps);
    vec2 shift=(vec2(noiseAt(vec2(f,0)),noiseAt(vec2(f,1)))-.5)*vec2(6,8);
    float roll=(noiseAt(vec2(f,2))-.5)*.00007*@roll;
    C=sampleAt(.5+(rot(-a*roll)*((P-.5)*D-a*shift))/(D*(1.+.024*a)));
""",
'breathing':"""
    vec2 c=vec2(@x,@y)*.01;
    C=sampleAt(c+(P-c)/(1.+a*.032*(1.-cos(6.2831853*T.x/@period))));
""",
'pan':"""
    vec2 v=rot(radians(@angle))*vec2(a*@length,0.)/D;
    vec3 sum=vec3(0.);
    for(int i=0;i<24;i++)sum+=sampleAt(P+(float(i)/23.-.5)*v);
    C=sum/24.;
""",
'ghost':"""
    vec2 pt=vec2(@x,@y)*.01;
    vec2 src=projectPoint(pt);
    vec2 z=(P-src)*D*100./@radius;
    vec2 d=(.5-src)*D*100./@radius;
    vec3 warm=vec3(1.,.66,.35),cool=vec3(.47,.72,1.);
    vec3 shine=warm*soft(z/212.)+vec3(1.,.92,.8)*soft(z/38.);
    shine+=warm*(.14*disk(z+.27*d,55.)+.2*disk(z-.65*d,33.)+.62*disk(z-1.62*d,13.)+.1*disk(z-2.12*d,234.));
    shine+=cool*(.27*disk(z-.42*d,16.)+.33*disk(z-1.55*d,27.)+.19*disk(z-1.94*d,125.));
    shine+=vec3(.49,.75,.63)*.13*disk(z-1.13*d,52.);
    C=screen(C,shine*a*visibility(src)*SOURCEGATE);
""",
'leak':"""
    vec2 q=rot(radians(@angle))*((P-.5)*vec2(1.,.5625));
    float t=.00001*T.x*@speed;
    float g=.48+q.x-.06*sin(2.*t+7.*q.y)+.07*sin(8.*q.y-t*.8);
    g=exp(-abs(g)*6.)*(.65+.35*sin(t+q.y*2.));
    C=screen(C,vec3(g,g*g*.55,g*g*g*.22)*a);
""",
'heat':"""
    vec2 q=P*vec2(16.,9.)*100./@scale+vec2(0.,T.x*.000012*@speed);
    vec2 shift=vec2(field(q),field(q*1.72+3.))-.5;
    C=sampleAt(P+shift*a*vec2(17.,8.)/D*smoothstep(@height*.01-.2,@height*.01+.2,P.y));
""",
'dirt':"""
    vec2 q=P*D*100./(51.*@scale);
    float seed=noiseAt(floor(q));
    vec2 z=fract(q)-.21-vec2(noiseAt(floor(q)+71.),noiseAt(floor(q)+1.))*.58;
    float m=step(seed,@density*.01)*disk(z,.04+.21*seed);
    C=screen(C,a*m*(vec3(.046,.04,.034)+mip(P,6.)*3.));
""",
'rays':"""
    vec2 v=(vec2(@x,@y)*.01-P)*@length*.01;
    vec3 sum=vec3(0.);
    for(int i=1;i<=26;i++){
        float f=float(i)/27.;
        sum+=mip(P+v*f,2.+f*2.)*(1.-f);
    }
    C=screen(C,a*sum*.24);
""",
'echo':"""
    C=max(C,a*OLDIMAGE);
""",
}


def aperture(kind,name):
    if name=='tilt':
        radius='20.*a*smoothstep(@width*.005,@width*.005+.285,abs((rot(radians(@angle))*((P-vec2(.5,.01*@center))*vec2(1.77778,1.))).y))'
    else:
        mask='smoothstep(-.03,.03,Q.y-max(.425,.736-.38*Q.x))'
        if name=='rack':
            radius=f'@radius*mix(1.-a,a,{mask})'
        else:
            radius=f'{"24." if name=="oval" else "34."}*a*@radius*.01*mix(1.,.01*@near,{mask})'
    scale='vec2(1.,@ratio*.01)' if name=='oval' else 'vec2(1.)'
    # Equal-area Vogel disk. Prefilter small samples, accumulate in approximate
    # linear light so tiny lamps remain visible instead of turning grey.
    return """
    float r="""+radius+""";
    if(r>.025){
        vec2 stepv=vec2(1.,0.);
        vec3 sum=vec3(0.);
        float level=max(0.,log2(r*.18));
        for(int i=0;i<64;i++){
            stepv=mat2(-.737369,.67549,-.67549,-.737369)*stepv;
            vec3 c=mip(P+"""+scale+"""*r*stepv*sqrt((float(i)+.5)/64.)/D,level);
            sum+=c*c;
        }
        C=sqrt(sum/64.)*(1.+.36*smoothstep(1.,15.,r));
    }
"""


def glow(name):
    tint='vec3(2.3,.49,.11)' if name=='halo' else 'vec3(1.)'
    return """
    vec3 g=vec3(0.);
    float k=log2(@radius*.01);
    for(int i=0;i<7;i++){
        float l=float(i);
        vec3 c=mip(P,l+1.+k);
        g+=c*smoothstep(0.,.003+@threshold*.01*exp2(-l),peak(c))*(.34+l*.185);
    }
    C=screen(C,g*a*"""+tint+""");
"""

def dolly(kind):
    return """
vec2 h=.01*vec2(@x,@y);
float mask=smoothstep(-.004,.004,Q.y-max(.425,.736-.38*Q.x));
C=mix(sampleAt(h+(P-h)/(1.+.42*a)),C,mask);
"""


def lamps(kind):
    return [('lamp',1696,253,1),('bridge',1369,284,.84),('bridge',1133,307,.73),
            ('bridge',954,325,.66),('bridge',699,351,.39),('bridge',605,361,.29),
            ('bridge',526,370,.25),('signal',813,389,.78),('signal',745,417,.32)]


def glints(kind,key):
    star=key=='star'
    code=[]
    for name,x,y,k in lamps(kind):
        tint='vec3(1.,.667,.35)' if star else 'vec3(.46,.72,1.)'
        gate='1.'
        shift=''
        compute=('sparkle((P-src)*D,k,'+tint+',a,.01*@length,radians(@angle))' if star
                 else 'stripe((P-src)*D,k,'+tint+',a,.01*@length)')
        code.append("""
    {
        vec2 pt=vec2("""+num(x/1920)+','+num(y/1080)+')'+shift+""";
        vec2 src=projectPoint(pt);
        float k="""+num(k*.01)+'*@'+name+""";
        if(k>0.) C=screen(C,"""+compute+'*k*visibility(src)*smoothstep(0.,.28,a)*'+gate+""");
    }""")
    return ''.join(code)


def kernel(kind,key):
    if key=='dolly':
        return dolly(kind)
    if key in ('star','streak'):
        return glints(kind,key)
    if key in ('iris','oval','rack','tilt'):
        return aperture(kind,key)
    if key in ('bloom','halo'):
        return glow(key)
    if key=='ghost':
        gate='1.'
        return KERNELS[key].replace('SOURCEGATE',gate)
    return KERNELS[key]


def needs_mips(f):
    return f['type'] in (mini_shader.MIPS if f.get('mini') else MIPPED)


def groups(stack):
    passes=[]
    for f in stack:
        if not passes or f['type'] not in (mini_shader.LOCALS if f.get('mini') else LOCAL):
            passes.append([])
        passes[-1].append(f)
    return passes


def source(doc,web=False):
    """Web uses unbaked parameter arrays for live edits. Native has no tables
    of defaults, no uniform parameters and no inactive passes."""
    kind=doc['engine']
    stack=doc['effects'] if web else active(doc)
    need(stack,'Пустой стек эффектов')
    passes=groups(stack)
    spec=definitions(kind)
    # The first WebGL canvas upload is top-down. Native captures are bottom-up.
    flip='1.-q.y' if not web and kind=='river' else '(T.y<.5?q.y:1.-q.y)'
    header="""
uniform sampler2D S;
uniform vec4 T,R,V;
"""
    has_echo=any(f['type']=='echo' for f in stack)
    if has_echo:
        header+='uniform sampler2D H;\n'
    if web:
        header+="""
uniform float U[8];
out vec4 finalColour;
"""
    header+="""
vec2 uv(vec2 q){return vec2(q.x,"""+flip+""");}
vec3 sampleAt(vec2 q){return texture2D(S,uv(q)).rgb;}
vec3 mip(vec2 q,float l){
    return texture2D(S,uv(q),max(l+log2(V.w/1080.),0.)).rgb;
}
"""+LIB
    lines=[header,"""
void main(){
    vec2 P=(gl_FragCoord.xy-V.xy)/V.zw;
    P.y=1.-P.y;
    vec2 Q=R.xy+P*R.zw;
    vec3 C=sampleAt(P);
"""]
    for i,group in enumerate(passes):
        if i:
            lines.append('else ')
        lines.append(('if(T.y<'+num(i+.5)+')' if i<len(passes)-1 else '')+'{')
        for f in group:
            code=(mini_shader.kernel if f.get('mini') else kernel)(kind,f['type'])
            if f['type']=='echo':
                uv='vec2(P.x,1.-P.y)' if not web and kind=='river' else 'P'
                code=code.replace('OLDIMAGE','texture2D(H,'+uv+').rgb')
            code='{float a=.01*@amount;'+code+'}'
            names=list(spec[f['type']]['params'])
            def resolve(m):
                n=m[1]
                return f'U[{names.index(n)}]' if web else expression(doc,f,n)
            lines.append(re.sub(r'@(\w+)',resolve,code))
        lines.append('}')
    lines.append(('finalColour' if web else 'gl_FragColor')+'=vec4(C,1.);\n}')
    text='\n'.join(lines)
    if web:
        return '#version 300 es\nprecision highp float;\n'+text.replace('texture2D(','texture(')
    return '#version 120\n'+text


def web_library(kind):
    need(kind=='river','Движок не поддерживается')
    data=definitions(kind)
    for key,entry in data.items():
        doc=dict(engine=kind,effects=[dict(type=key)])
        entry['shader']=source(doc,web=True)
        entry['mips']=key in MIPPED
        from .mini import LOOK, RIVER_LOOK, GL_LOOK
        local=RIVER_LOOK
        description=local.get(key,LOOK[key])
        doc['effects'][0]['mini']=True
        entry['mini']=dict(name=entry['name']+' · Мини',params=dict(amount=entry['params']['amount']),
                           description=description,post=GL_LOOK.get(key,LOOK[key]),
                           shader=source(doc,web=True),mips=key in mini_shader.MIPS)
    return data
