import {initOptics,stackList,inspectEffects,addEffectKey,removeEffectKey,duplicateEffect,resetEffect} from './optics.js';
import {$, S, el, button, on, emit, commit, toast, tracks, rangeFill, clamp, clock, seek, setTrack} from './common.js';
import {camera, putKey, scenes, riverChannels} from './model.js';
import {resetControls} from './author.js';

const root=$('inspector'), list=$('layers');
const row=(...children)=>{const a=el('div','row');a.append(...children);return a;};
const flex=()=>el('span','flex');
const plus=(name,fn)=>button(name,fn,'plus','','plain wide');
function section(title,tag,after) {
  const box=el('section','block');
  if(title)box.append(row(el('h4','',title),flex(),after||el('small','mono',tag||'')));
  root.append(box);return box;
}
function opts(values, value, fn, label){
  const n=el('select','menuInput');
  n.setAttribute('aria-label',label);
  for(const [key,text] of values)n.add(new Option(text,key));
  n.value=String(value);n.onchange=()=>fn(n.value);return n;
}
function number(v,lo,hi,step,label) {
  const input=el('input');input.type='number';input.min=lo;input.max=hi;
  input.step=step;input.value=v;input.setAttribute('aria-label',label);input.title=label;
  input.onkeydown=e=>{if(e.key==='Enter')input.blur();};
  return input;
}
function valueOf(input,prev){
  const v=input.valueAsNumber;
  const n=Number.isFinite(v)?clamp(v,+input.min,+input.max):prev;
  return +input.step>=1 ? Math.round(n) : n;
}
function action(fn) {
  return (...args)=>{try {fn(...args);} catch(e){toast(e.message,true);}};
}
function setting(key,obj,info,submit,category) {
  const {label,min,max,step,unit,choices}=info;
  const field=el('div','field');
  const caption=el('label','fieldLabel',label);caption.title=label+(unit?' · '+unit:'')+(category?'':' · '+S.track+'.'+key);
  const apply=v=>{if(submit)submit(v);else obj[key]=v;};
  if(choices){
    const select=opts(choices.filter(v=>v===obj[key]||v>=min&&v<=max).map(v=>[v,v+(unit?' '+unit:'')]),obj[key],v=>{apply(+v);commit('value');},label);
    field.classList.add('choice');field.append(caption,select);return field;
  }
  const input=number(obj[key],min,max,step,label);
  const slider=el('input');
  slider.type='range';slider.min=min;slider.max=max;slider.step=step;slider.value=obj[key];
  slider.setAttribute('aria-label',label+' · ползунок');
  rangeFill(slider);
  const id='param-'+(category||S.track)+'-'+key;
  caption.htmlFor=input.id=id;
  const line=row(caption,flex());
  if(unit)line.append(el('small','unit',unit));
  line.append(input);field.append(line,slider);
  slider.oninput=()=>{
    emit('stop');apply(+slider.value);input.value=obj[key];rangeFill(slider);emit('live');
  };
  slider.onchange=()=>commit('value');
  input.onchange=()=>{apply(info.integer===false&&Number.isFinite(input.valueAsNumber)?clamp(input.valueAsNumber,min,max):valueOf(input,obj[key]));input.value=obj[key];slider.value=obj[key];rangeFill(slider);commit('value');};
  if(!category && S.schema[S.track]?.[key])caption.ondblclick=()=>{
    apply(info.default);commit('value');
  };
  return field;
}
function fields(box,names,group=S.track){
  for(const name of names) {
    const data=S.doc[group], info=S.schema[group][name];
    if(!info)continue;
    if(info.count){
      const array=el('div','array');
      data[name].forEach((v,i)=>{
        const input=number(v,info.min,info.max,info.step,info.label+' '+(i+1));
        input.onchange=()=>{data[name][i]=valueOf(input,v);commit('value');};
        array.append(input);
      });
      box.append(el('small','',info.label+(info.unit?' · '+info.unit:'')),array);
    }else box.append(setting(name,data,info));
  }
}
function chooseKey(i){
  S.track='camera';S.key=i;
  seek(S.keys[i].ms);emit('select');
}
function newKey() {
  emit('stop');
  const i=putKey(S.doc,camera(S.doc,S.ms));
  S.track='camera';S.key=i;S.panel='';
  commit('keys');emit('select');
}
function sidebar(){
  $('panels').hidden=S.track==='effects';
  $('reset').title=S.track==='effects'?'Сбросить выбранный эффект':'Восстановить значения параметров проекта';
  $('key').title=S.track==='effects'?'Добавить ключ эффекта · K':'Добавить ключ камеры · K';
  const nav=$('tracks');
  nav.replaceChildren();
  const sections=Object.entries(tracks);
  sections.splice(3,0,['effects',['Эффекты','optics']]);
  for(const [name,[title,img]] of sections){
    const b=button(title,()=>setTrack(name),img,'',name===S.track?'on':'');
    if(name==='effects'&&S.doc.effects?.length)b.append(el('small','',S.doc.effects.length));
    if(name==='graphics')b.append(el('small','','GLSL'));
    if(name==='camera'&&S.keys.length)b.append(el('small','',S.keys.length));
    nav.append(b);
  }
  const scroll=list.scrollTop;
  list.replaceChildren();
  const add=$('add');add.hidden=true;add.removeAttribute('aria-label');
  if(S.track==='effects'){
    stackList(list,add);
  }else if(S.track==='camera'){
    $('listHeading').textContent=S.keys.length?'Ключи':'Планы';
    add.hidden=false;add.title='Добавить ключ камеры';add.onclick=action(newKey);
    for(const [i,[ms,text]] of scenes(S.doc,S.duration)[0].entries()){
      const b=button(text,()=>S.keys.length?chooseKey(i):seek(ms),'diamond',clock(ms),S.keys.length&&S.key===i?'on':'');
      b.append(flex(),el('small','',clock(ms,false)));list.append(b);
    }
  }else{
    $('listHeading').textContent='Файлы';
    const files=[['Проект','json','doc'],[tracks[S.track][0],'track','code']];
    files.push(['scene.frag','shader','shape'],['main.c','main.c','code'],['synth.h','synth.h','code']);
    for(const [text,kind,img] of files)list.append(button(text,()=>emit('code',kind),img));
  }
  list.scrollTop=scroll;
}
function graphics(){
  const b=section('Шейдер','GLSL 1.30');
  b.append(button('Изменить scene.frag',()=>emit('code','shader'),'code','','plain wide'));
  panels();
}

function inspectCamera(){
  const c=S.doc.camera;
  const rig=section(S.keys.length?'Ключи камеры':'Камера',S.keys.length?S.keys.length+' / 64':'Сценарий');
  const label=el('div','readout mono');label.id='framing';
  rig.append(label,plus('Ключ в текущем кадре',action(newKey)));
  if(!S.keys.length){
    rig.append(el('p','tip','Ключи меняют позицию, угол и фокус. Дрожание и падение остаются в сценарии.'));
    panels();
  }else{
    S.key=clamp(S.key,0,S.keys.length-1);
    const k=S.keys[S.key];
    const b=section('Ключ '+(S.key+1),null,button('',()=>{
      S.keys.splice(S.key,1);S.key=Math.min(S.key,S.keys.length-1);commit('keys');
    },'trash','Удалить ключ','danger'));
    const low=(S.keys[S.key-1]?.ms??-1)+1,high=(S.keys[S.key+1]?.ms??S.duration)-1;
    const time=number(k.ms,low,high,1,'Время ключа');time.id='key-ms';
    time.onchange=()=>{k.ms=valueOf(time,k.ms);seek(k.ms);commit('keys');};
    b.append(row(el('span','fieldLabel','Время, мс'),flex(),time,button('',()=>seek(k.ms),'diamond','Перейти к ключу')));
    const channels=riverChannels;
    for(const name of channels)b.append(setting(name,k,S.schema.camera[name],v=>{k[name]=v;},'key'));
    rig.append(button('Вернуть сценарий',()=>{
      c.keys=[];S.key=-1;commit('keys');
    },'reset','','wide'));
    panels(f=>f.type || !channels.includes(f.key));
  }
  updateTime();
}
function panels(filter=()=>true){
  const groups=S.doc.panels[S.track];
  if(!groups.length){
    section(null).append(plus('Создать группу',()=>emit('panels',-1)));
  }
  groups.forEach((g,index)=>{
    const entries=g.controls.filter(filter);
    if(!entries.length && g.controls.length)return;
    const tools=row();
    tools.classList.add('panelTools');
    if(g.tag)tools.append(el('small','mono clip',g.tag));
    tools.append(button('',()=>emit('panels',index),'pen','Изменить группу «'+g.title+'»'));
    const box=section(g.title,'',tools);
    if(!entries.length)box.append(plus('Добавить параметр',()=>emit('panels',index)));
    for(const entry of entries)fields(box,[entry.key]);
    if(g.hint)box.append(el('p','tip',g.hint));
  });
}
function inspectSynth(){
  section(null).append(button('Редактор синтезатора',()=>emit('synthEditor'),'synth','','plain wide'));
  panels();
  const name='synth.h';
  section(null).append(button('Исходник · '+name,()=>emit('code',name),'code','','plain wide'));
}
function updateTime() {
  const view=$('framing');
  if(view){
    const c=camera(S.doc,S.ms);
    view.textContent='X '+c.x.toFixed(2)+' · H '+c.height.toFixed(2)+' · F '+c.lens.toFixed(2);
  }
}
function live(){
  if(S.track==='camera'){
    updateTime();
    const k=S.keys[S.key];
    if(k){
      if($('key-ms'))$('key-ms').value=k.ms;
      for(const name in k){
        const x=$('param-key-'+name);
        if(x&&document.activeElement!==x)x.value=k[name];
      }
    }
  }
}
function inspect(top){
  const y=root.scrollTop;
  root.replaceChildren();
  ({graphics,camera:inspectCamera,effects:inspectEffects,music:panels,synth:inspectSynth,motion:panels})[S.track]();
  root.scrollTop=top?0:y;
}
export function initInspect(){
  initOptics();
  $('reset').onclick=()=>{
    if(S.track==='effects')return resetEffect();
    resetControls(S.doc,S.track);
    S.key=-1;
    commit('reset');emit('select');
  };
  const put=action(forceCamera=>S.track==='effects'&&forceCamera!==true?addEffectKey():newKey());
  $('key').onclick=()=>put();
  on('newKey',put);
  on('time',updateTime);on('live',live);
  on('select',()=>{sidebar();inspect(true);});
  on('changed',reason=>{sidebar();inspect(reason==='open'||reason==='reset');});
  on('duplicate',action(()=>{if(S.track==='effects')duplicateEffect();}));
  on('remove',()=>{
    if(S.track==='effects')return removeEffectKey();
    else if(S.track==='camera'&&S.key>=0){S.keys.splice(S.key,1);S.key=-1;commit('keys');}
  });
}
