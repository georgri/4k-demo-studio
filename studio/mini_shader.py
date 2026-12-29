"""Small composable fallback when an effect follows a full optical pass.

Only the strength channel is live. Each sampler reads the preceding layer,
including any effects that were already embedded in the base renderer.
"""
LOCALS={'shade','grain','dirt','leak','echo'}
K={
    'fringe':'C.r=sampleAt(vec2(.5+(P.x-.5)*(1.-a*.01),P.y)).r;',
    'shade':'vec2 d=(P-.5)*vec2(1.7,1.); C*=max(0.,1.-a*dot(d,d));',
    'grain':'C+=a*.044*(noiseAt(floor(P*D)+floor(T.x*.024))-.5);',
    'float':'C=sampleAt(P+vec2(.01*a*sin(T.x*.0018),0));',
    'weave':'C=sampleAt(P+vec2(.008*a*(noiseAt(vec2(floor(T.x*.024)))-.5),0));',
    'breathing':'C=sampleAt(.5+(P-.5)/(1.+a*.04*(1.-cos(.00196*T.x))));',
    'heat':'C=sampleAt(P+vec2(.015*a*sin(P.y*80.+T.x*.004)*max(P.y-.5,0.),0));',
    'pan':'vec2 d=vec2(a*.008,0); C=.5*C+.25*(sampleAt(P+d)+sampleAt(P-d));',
    'tilt':'C=mix(C,mip(P,4.),a*smoothstep(.04,.4,abs(P.y-.5)));',
    'ghost':'C+=a*.8*mip(1.-P,3.);',
    'leak':'C+=vec3(1.,.22,.04)*a*exp(-P.x*9.);',
    'bloom':'C+=mip(P,3.)*a*1.7;',
    'halo':'C+=mip(P,3.)*a*vec3(2.,.42,.09);',
    'rays':'for(int j=1;j<=4;j++) C+=mip(P+(.5-P)*(.04*float(j)),3.)*a*.4;',
    'dirt':'C+=step(.994,noiseAt(floor(P*D*.35)))*a*.11;',
    'echo':'C=max(C,OLDIMAGE*a);',
    'star':"""for(int j=1;j<=5;j++){
        vec2 d=vec2(1.6*float(j*j),0.);
        C+=.16*a*(mip(P+d/D,1.)+mip(P-d/D,1.)+mip(P+d.yx/D,1.)+mip(P-d.yx/D,1.));
    }""",
    'streak':"""for(int j=1;j<=10;j++){
        vec2 d=vec2(.00065*float(j*j),0.);
        C+=a*.24*(mip(P-d,2.)+mip(P+d,2.));
    }""",
}
MIPS={'iris','oval','rack','tilt','ghost','bloom','halo','streak','star','rays'}


def kernel(kind,key):
    if key in K:
        return K[key]
    edge='.435'
    if key=='dolly':
        return 'if(Q.y<'+edge+') C=sampleAt(projectPoint(Q+(vec2(.5,'+edge+'*.5)-Q)*a*.44));'
    mask='smoothstep('+edge+'-.01,'+edge+'+.01,Q.y)'
    if key=='rack':
        return 'C=mix(C,mip(P,3.5),mix(1.-a,a,'+mask+'));'
    if key not in ('iris','oval'):
        raise ValueError(key)
    scale='vec2(.003,.011)' if key=='oval' else 'vec2(.004,.007)'
    return ('vec2 d='+scale+'*a*(1.-'+mask+');'
            'if(d.y>.00001) C=.25*(mip(P+d,2.)+mip(P-d,2.)+mip(P+vec2(d.x,-d.y),2.)+mip(P+vec2(-d.x,d.y),2.));')
