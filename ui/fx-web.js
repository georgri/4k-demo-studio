import {$,S} from './common.js';
import {valueAt,shown,delayTime,postLayers} from './fx-model.js';

const target=$('fxCanvas');
let gl,source,history,buffers;
let cache=new Map();
const vertex='#version 300 es\nvoid main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}';
function prepare(){
  if(gl&&!gl.isContextLost())return;
  gl=target.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,depth:false});
  if(!gl||gl.isContextLost())throw new Error('Для просмотра оптики нужен WebGL 2. Проверьте аппаратное ускорение или отключите FX в мониторе.');
  cache.clear();
  function texture(){
    const tex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return tex;
  }
  source=texture();history=texture();
  buffers=Array.from({length:2},()=>({tex:texture(),fb:gl.createFramebuffer(),w:0,h:0}));
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
  gl.disable(gl.DITHER);
}
target.addEventListener('webglcontextlost',event=>{event.preventDefault();gl=null;});
function program(spec){
  if(cache.has(spec))return cache.get(spec);
  const p=gl.createProgram();
  function add(type,code){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,code);
    gl.compileShader(shader);
    gl.attachShader(p,shader);
    gl.deleteShader(shader);
    return shader;
  }
  add(gl.VERTEX_SHADER,vertex);
  const frag=add(gl.FRAGMENT_SHADER,spec.shader);
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)){
    const msg=gl.getShaderInfoLog(frag)||gl.getProgramInfoLog(p);
    gl.deleteProgram(p);throw new Error('Оптика · '+spec.name+' · '+msg);
  }
  const get=key=>gl.getUniformLocation(p,key);
  const entry={p,T:get('T'),V:get('V'),R:get('R'),H:get('H'),
    params:Object.keys(spec.params).map((name,i)=>[name,get('U['+i+']')])};
  cache.set(spec,entry);
  return entry;
}

export const hasEffects=()=>S.doc?.effects?.some(shown);
export const monitorOn=()=>hasEffects()&&!S.fxBypass;
export const oldTime=ms=>monitorOn()?delayTime(S.doc,S.boot.optics[S.engine],ms,S.ready?.baked):null;

export function resetMonitor(){
  target.hidden=true;
  const button=$('monitorFx');
  button.hidden=!hasEffects();
  button.classList.toggle('on',!!monitorOn());
  button.title=S.fxBypass?'Показать эффекты в мониторе':'Сравнить с исходным кадром · сборка не меняется';
  button.setAttribute('aria-pressed',String(!!monitorOn()));
}
export function composite(input,ms,rect,previous){
  resetMonitor();
  if(!monitorOn()||S.ready?.compact)return;
  const lib=S.boot.optics[S.engine];
  const layers=postLayers(S.doc,S.ready?.baked).filter(f=>f.type==='rack'||valueAt(S.doc,f,'amount',lib[f.type],ms)!==0);
  if(!layers.length)return;
  const {width:w,height:h}=input;
  if(target.width!==w||target.height!==h){target.width=w;target.height=h;}
  prepare();
  gl.viewport(0,0,w,h);
  function upload(tex,img){
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
  }
  gl.activeTexture(gl.TEXTURE1);
  if(previous)upload(history,previous);
  gl.activeTexture(gl.TEXTURE0);
  upload(source,input);
  const [x,y,rw,rh]=rect||[0,0,3840,2160];
  for(let i=0;i<layers.length;i++){
    const layer=layers[i],base=lib[layer.type],spec=layer.mini?base.mini:base,loc=program(spec);
    // Never copy the implicit RGB browser backbuffer into an RGBA texture.
    // Some WebGL drivers reject that format pair. Alternate two attachments.
    if(i===layers.length-1)gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    else{
      const b=buffers[i%2];
      gl.bindFramebuffer(gl.FRAMEBUFFER,b.fb);
      if(b.w!==w||b.h!==h){
        gl.bindTexture(gl.TEXTURE_2D,b.tex);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,b.tex,0);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Недоступен промежуточный буфер эффектов');
        b.w=w;b.h=h;
      }
    }
    gl.bindTexture(gl.TEXTURE_2D,i?buffers[(i-1)%2].tex:source);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,spec.mips?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
    if(spec.mips)gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(loc.p);gl.uniform4f(loc.T,ms,i,0,0);gl.uniform4f(loc.V,0,0,w,h);
    gl.uniform4f(loc.R,x/3840,y/2160,rw/3840,rh/2160);
    gl.uniform1i(loc.H,1);
    for(const [name,slot] of loc.params)if(slot!==null)gl.uniform1f(slot,valueAt(S.doc,layer,name,spec,ms));
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  if(gl.getError()!==gl.NO_ERROR)throw new Error('WebGL не применил эффекты. Проверьте драйвер или уменьшите размер просмотра.');
  target.hidden=false;
}
