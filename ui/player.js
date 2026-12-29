import {composite,oldTime,resetMonitor,hasEffects,monitorOn} from './fx-web.js';
import {parsePCM} from './mix.js';
import {$, S, clamp, clock, request, on, emit, setTime, gotoFrame, setIcon, status, toast, rangeFill, download,downloadProject} from './common.js';
import {frameAt, frameMs} from './model.js';
import {fitView} from './surface.js';

const screen = $('screen'), display = screen.getContext('2d',{alpha:false});
let ctx, gain, source, startClock=0, startMs=0, sound, buffer, waveId, animation;
let warming=false, timer, loaded=0;
let gl, program, timeSlot, shaderCode='', shaderWidth=0;
const width = () => +$('quality').value;
const inputCanvas = () => screen.hidden ? $('gl') : screen;
const canvas = () => $('fxCanvas').hidden ? inputCanvas() : $('fxCanvas');
const prior=document.createElement('canvas');
const priorImage=prior.getContext('2d',{alpha:false});
let priorStamp;
function effects(ms){
  composite(inputCanvas(),ms,null,priorStamp===oldTime(ms)?prior:null);
}
function refreshFx(){
  if(!S.ready||S.pending)return;
  if(S.renderError||S.drawn==null||oldTime(S.drawn)!==priorStamp){paint();return;}
  try{effects(S.drawn);}catch(e){fail(e);}
}

function mixer(){
  rangeFill($('volume'));
  if(gain)gain.gain.setTargetAtTime(S.mute ? 0 : +$('volume').value/100,ctx.currentTime,.01);
  $('mute').classList.toggle('on',S.mute);
  setIcon($('mute'),S.mute?'muted':'volume');
}
function clockNow(){return ctx?.state==='running' ? ctx.currentTime*1000 : performance.now();}
let hardwareClock=false;
function stop(){
  if(!S.playing && !source)return;
  S.playing=false;
  if(source){try{source.stop();}catch{} source.disconnect();source=null;}
  cancelAnimationFrame(animation);setIcon($('play'),'play');
  emit('playstate');
}
function tick(){
  if(!S.playing)return;
  const t = Math.round(startMs+(hardwareClock?ctx.currentTime*1000:performance.now())-startClock);
  if(t>=S.duration) {
    stop();
    if(S.loop){setTime(0);play();}
    else gotoFrame(S.frames-1);
    return;
  }
  const i=frameAt(t,S.fps);
  if(i!==S.frame)setTime(frameMs(i,S.fps));
  animation=requestAnimationFrame(tick);
}
async function play(){
  if(S.playing){stop();return;}
  if(!S.ready || !sound || S.pending){toast(S.renderError || 'Плеер ещё готовит сцену',!!S.renderError);return;}
  if(S.frame===S.frames-1)setTime(0);
  const gen=S.gen;
  try {
    if(!ctx){
      ctx=new AudioContext();
      gain=ctx.createGain();gain.connect(ctx.destination);
      gain.gain.value=S.mute?0:+$('volume').value/100;
    }
    await ctx.resume();
    if(gen!==S.gen || S.playing || !S.ready)return;
    if(!buffer) {
      buffer=ctx.createBuffer(sound.channels.length,sound.channels[0].length,sound.rate);
      sound.channels.forEach((v,i)=>buffer.copyToChannel(v,i));
    }
    source=ctx.createBufferSource();source.buffer=buffer;
    source.connect(gain);source.start(0,S.ms/1000);
  }catch(e){toast('Звук недоступен · '+e.message,true);}
  startMs=S.ms; hardwareClock=ctx?.state==='running';startClock=clockNow();
  S.playing=true;setIcon($('play'),'pause');emit('playstate');
  tick();
}
function resize(node,w){
  if(node.width!==w){node.width=w;node.height=w*9/16;}
}
function river(shader,ms,w) {
  const node=$('gl');
  resize(node,w);
  gl ||= node.getContext('webgl2',{preserveDrawingBuffer:true,alpha:false,antialias:false,depth:false});
  if(!gl || gl.isContextLost())throw new Error('Для просмотра The Night River нужен WebGL 2. Проверьте аппаратное ускорение браузера.');
  if(shaderCode!==shader || shaderWidth!==w) {
    const next=gl.createProgram();
    function attach(type,code) {
      const s=gl.createShader(type);
      gl.shaderSource(s,code);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){
        const error=gl.getShaderInfoLog(s);gl.deleteShader(s);gl.deleteProgram(next);
        throw new Error('GLSL · '+error);
      }
      gl.attachShader(next,s); gl.deleteShader(s);
    }
    attach(gl.VERTEX_SHADER,'#version 300 es\nvoid main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.); }');
    const frag=shader.replace(/^#version 130\n/,'#version 300 es\nprecision highp float; precision highp int;\n#line 2\n')
      .replace(/gl_FragCoord\.xy/g,'(gl_FragCoord.xy*'+(1920/w).toFixed(9)+')');
    attach(gl.FRAGMENT_SHADER,frag);
    gl.linkProgram(next);
    if(!gl.getProgramParameter(next,gl.LINK_STATUS)){
      const message=gl.getProgramInfoLog(next);gl.deleteProgram(next);throw new Error(message);
    }
    if(program)gl.deleteProgram(program);
    program=next;gl.useProgram(program);
    timeSlot=gl.getUniformLocation(program,'t');
    shaderCode=shader;shaderWidth=w;
  }
  gl.viewport(0,0,w,w*9/16);
  gl.uniform1i(timeSlot,ms);
  gl.drawArrays(gl.TRIANGLES,0,3);
  screen.hidden=true;node.hidden=false;
}
function busy(text) {
  $('previewError').hidden=true;
  $('loading').hidden=!text;
  if(text)$('loading').lastElementChild.textContent=text;
}
export function showPreviewError(details){
  const problem=String(details).trim().split('\n')[0]||'Просмотр недоступен';
  let advice='Откройте подробности, исправьте причину и повторите загрузку.';
  if(/Нет связи с локальным редактором|Сессия редактора недоступна/.test(problem)){
    advice=(S.doc?'Скачайте проект, чтобы сохранить правки. ':'')+
      'Если сервер был закрыт, запустите 4K Demo Studio снова и откройте новый адрес из терминала.';
  }else if(/Не найден|Проверьте tools|ENOENT|No such file/i.test(problem)){
    advice='Проверьте пути в «Инструментах». После установки или настройки программы нажмите «Повторить».';
  }else if(/GLSL|WebGL/.test(problem)){
    advice='Проверьте поддержку WebGL 2 и сообщения компилятора шейдера в подробностях.';
  }else if(/рендер остановлен|крайний срок|превышено время/i.test(problem)){
    advice='Нажмите «Повторить», чтобы запустить плеер заново. Полный текст ошибки доступен в подробностях.';
  }
  $('loading').hidden=true;
  $('previewReason').textContent=problem.length>240 ? problem.slice(0,239)+'…' : problem;
  $('previewAdvice').textContent=advice;
  $('retryPreview').onclick=()=>S.doc?$('refresh').click():location.reload();
  $('rescueProject').hidden=!S.doc;
  $('rescueProject').onclick=downloadProject;
  $('previewDetails').hidden=!S.doc;
  $('previewDetails').onclick=()=>$('status').click();
  $('previewError').hidden=false;
}
function fail(err) {
  stop();S.pending=false;
  S.renderError=err.message || String(err);
  showPreviewError(S.renderError);
  status(S.renderError,'error');controls();
  emit('diagnostics',S.renderError);
}
function ok() {
  S.renderError='';busy('');
  const label=S.ready.audioExact?'PCM совпадает с релизом':'Синтез проекта';
  status('Готово  ·  '+label,'ok');
  controls();
}
function controls(){
  $('play').disabled=!S.ready || S.pending || !!S.renderError;
  $('capture').disabled=!S.ready || S.pending || !!S.renderError;
  $('driver').textContent='WebGL 2 · GLSL';
  $('soundInfo').textContent=sound? (sound.rate/1000)+' кГц · '+(sound.channels.length===1?'моно':'стерео'):'PCM';
}
function timecode(){
  $('clock').textContent=clock(S.ms);
  $('total').textContent='/ '+clock(S.duration);
  $('last').textContent='/ '+(S.frames-1);
  if(document.activeElement!==$('frame'))$('frame').value=S.frame;
  $('frame').max=S.frames-1;
  $('prev').disabled=$('begin').disabled=S.frame===0;
  $('next').disabled=$('end').disabled=S.frame===S.frames-1;
}

function paint(){
  timecode();
  if(!S.ready || S.pending)return;
  const w=width();
  try{
    priorStamp=oldTime(S.ms);
    if(priorStamp!=null){
      river(S.ready.shader,priorStamp,w);resize(prior,w);priorImage.drawImage($('gl'),0,0);
    }
    river(S.ready.shader,S.ms,w);S.drawn=S.ms;effects(S.ms);
    if(loaded!==S.gen || S.renderError){loaded=S.gen;ok();}
    emit('paint');
  }catch(e){fail(e);}
}
// Run at most one expensive initialization at once. A change superseding
// that job is compiled next, even when the previous tool exited with an error.
let nextJob=null;
async function prepare() {
  if(warming || !nextJob)return;
  warming=true;
  try{
    while(nextJob){
      const job=nextJob; nextJob=null;
      const {doc,gen}=job;
      try{
        if(doc.source && Object.keys(doc.source).length){
          const check=await request('check',{doc});
          if(gen!==S.gen) continue;
          if(S.trust!==check.native){
            S.ready=null;S.pending=false;
            busy('Изменён нативный код · откройте «Код» для проверки');
            status('Код проекта требует разрешения','busy');controls();continue;
          }
        }
        const player=await request('player',{doc,trust:S.trust});
        if(gen!==S.gen)continue;
        if(!sound || waveId!==player.wave){
          const wav=await request('wav/'+player.id,null,true);
          const data=await wav.arrayBuffer();
          if(gen!==S.gen)continue;
          sound=parsePCM(data);buffer=null;waveId=player.wave;emit('waveform',sound);
        }
        S.ready=player;S.pending=false;loaded=0;
        paint();
      }catch(e){if(gen===S.gen){S.ready=null;fail(e);}}
    }
  }finally{warming=false;}
}
let compactBypass=false;
const nativeEffects=()=>S.doc?.effects?.some(f=>f.mini);
const hideCompact=()=>!!(nativeEffects()&&S.fxBypass);
function syncFx(){
  if(compactBypass!==hideCompact()){S.gen++;queue('profile');}
  else refreshFx();
}
function queue(reason) {
  compactBypass=hideCompact();
  if(reason==='effects' && !nativeEffects() && !S.ready?.baked && S.ready && !S.pending && !S.renderError){
    loaded=S.gen;controls();
    if(S.drawn!==S.ms)paint();else refreshFx();
    return;
  }
  resetMonitor();priorStamp=null;
  stop();
  clearTimeout(timer);
  S.pending=true;S.renderError='';nextJob=null;
  if(reason==='open'){
    sound=null;buffer=null;waveId='';loaded=0;
    screen.hidden=false;$('gl').hidden=true;display.clearRect(0,0,screen.width,screen.height);
  }
  timecode();controls();
  const text='Готовлю GLSL и звук';
  busy(text);status(text,'busy');
  timer=setTimeout(()=>{
    const doc=JSON.parse(S.current);
    if(compactBypass)delete doc.effects;
    nextJob={doc,gen:S.gen};
    prepare();
  },['open','refresh','keys','trust'].includes(reason)?0:260);
}
function capture(){
  if(S.pending || !S.ready || S.renderError)return toast('Дождитесь готового кадра');
  stop();
  function save() {
    canvas().toBlob(b=>{if(b)download(b,S.engine+'-'+String(S.drawn).padStart(6,'0')+'.png');},'image/png');
  }
  save();
}
export function initPlayer(){
  on('changed',queue);
  on('time',paint);on('play',play);on('stop',stop);on('render',paint);
  on('select',()=>{controls();if(hasEffects()||!$('fxCanvas').hidden)syncFx();});
  on('fxLive',refreshFx);
  $('monitorFx').onclick=()=>{S.fxBypass=!S.fxBypass;syncFx();controls();emit('fxToggle');};
  on('mode',()=>{controls();paint();});
  on('capture',capture);
  $('begin').onclick=()=>gotoFrame(0);
  $('end').onclick=()=>gotoFrame(S.frames-1);
  $('next').onclick=()=>gotoFrame(S.frame+1);
  $('prev').onclick=()=>gotoFrame(S.frame-1);
  $('frame').onchange=e=>{gotoFrame(+e.target.value);e.target.value=S.frame;};
  $('frame').onkeydown=e=>{if(e.key==='Enter')e.target.blur();};
  $('loop').onclick=()=>{$('loop').classList.toggle('on',S.loop=!S.loop);};
  $('mute').onclick=()=>{S.mute=!S.mute;mixer();};
  $('volume').oninput=()=>{S.mute=false;mixer();};
  $('play').onclick=play;
  $('quality').onchange=paint;
  $('capture').onclick=capture;
  $('refresh').onclick=()=>{S.gen++;queue('refresh');};
  $('expand').onclick=()=>{document.body.classList.toggle('cinema');fitView();};
  $('gl').addEventListener('webglcontextlost',e=>{e.preventDefault();stop();});
  $('gl').addEventListener('webglcontextrestored',()=>{shaderWidth=0;paint();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  mixer();
}
