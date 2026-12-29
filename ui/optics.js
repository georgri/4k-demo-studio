import {$, S, el, button, icon, commit, clock, rangeFill, seek, copy, toast, emit, on, clamp, setTrack} from './common.js';
import {valueAt, setValue, putKey, dropChannel, snapValue, shiftKey, shown, isMini, changeMode, variant} from './fx-model.js';
import {block, dialog, meter, row} from './fx-meter.js';

import {titleDialog,windowTitle} from './window-title.js';

const lib=()=>S.boot.optics[S.engine];
const stack=()=>S.doc?.effects||[];
const current=()=>stack()[S.fxIndex];
const mini=f=>isMini(S.doc,f,lib());
const schema=()=>variant(S.doc,current(),lib());
let catalogMini=true;
const spec=()=>schema().params[S.fxParam];
const now=(name=S.fxParam,ms=S.ms)=>valueAt(S.doc,current(),name,schema(),ms);
const commitFx=()=>commit('effects');
const spacer=()=>el('span','flex');
const count=()=>stack().filter(shown).length;
const note=value=>el('p','fxNote',value);
const activeKeys=()=>current()?.keys?.[S.fxParam];
const decimal=n=>String(+n.toFixed(3));
let controls=[];
function normalize(){
  S.fxIndex=clamp(S.fxIndex,0,Math.max(0,stack().length-1));
  if(!current()||!schema().params[S.fxParam])S.fxParam='amount';
}
export function fxLane(){
  if(!S.doc)return null;
  normalize();
  if(S.track!=='effects'||!current())return null;
  const p=spec(),keys=activeKeys();
  return {keys,title:p.title,unit:p.unit,value:t=>(now(S.fxParam,t)-p.min)/(p.max-p.min)};
}
function select(i){
  S.fxIndex=i;S.fxParam='amount';emit('select');
}
function move(from,to){
  if(to<0||to>=stack().length||from===to)return;

  const f=stack().splice(from,1)[0];stack().splice(to,0,f);
  S.fxIndex=to;commitFx();showRow();
}
function showRow(){
  $('layers').querySelector('.fxItem.active')?.scrollIntoView({block:'nearest'});
}
function insert(f,idx){
  if(stack().length>=32)return toast('Уже добавлено 32 слоя',true);
  if(f.type==='echo'&&stack().some(a=>a.type==='echo'&&a.enabled!==false))return toast('Уже есть активное послесвечение',true);

  (S.doc.effects??=[]).splice(idx,0,f);
  S.fxIndex=idx;S.fxParam='amount';S.fxBypass=false;
  commitFx();showRow();$('inspector').scrollTop=0;
}
export function duplicateEffect(){
  if(!current())return;
  const f=copy(current());
  if(mini(current()))f.mini=true;
  insert(f,S.fxIndex+1);
}
function remove(){

  stack().splice(S.fxIndex,1);
  // Removing a layer must not alter the Windows title used for the baseline.
  if(!stack().length)delete S.doc.effects;
  S.fxParam='amount';normalize();commitFx();
}
function toggle(f){
  if(f.enabled===false&&f.type==='echo'&&stack().some(a=>a.type==='echo'&&a.enabled!==false))return toast('Уже есть активное послесвечение',true);

  if(f.enabled===false)delete f.enabled;
  else f.enabled=false;
  commitFx();
}
function chooseVersion(enabled,fn){
  const pair=el('div','fxVersions');
  pair.setAttribute('role','group');pair.setAttribute('aria-label','Версия эффекта');
  for(const [label,on] of [['Мини',true],['Полная',false]]){
    const b=button(label,()=>{if(on!==enabled)fn(on);},null,
      on?'Только сила, ключи и пульсация':'Все параметры эффекта');
    b.setAttribute('aria-pressed',String(enabled===on));pair.append(b);
  }
  return pair;
}
function version(minimal,all=false){
  changeMode(S.doc,lib(),minimal,all?null:current());
  S.fxParam='amount';catalogMini=minimal;commitFx();emit('select');
}
function reportFor(minimal){
  const reports=S.boot.fxCosts?.[S.engine]?.[minimal?'mini':'full']||{};
  const selected=windowTitle(S.doc);
  const title=Object.hasOwn(reports,selected)?selected:Object.keys(reports)[0];
  return title===undefined?null:{...reports[title],title};
}
const bytes=n=>(n>0?'+':'')+n+' Б';
function library(){
  const {body,dlg}=dialog('Добавить эффект','fxLibrary');
  const search=el('input','fxSearch');search.type='search';search.placeholder='Название или действие…';
  search.setAttribute('aria-label','Поиск эффекта');
  const head=row(search);
  const all=el('div','fxShelf scroll');
  const options=el('div','row fxChoose'),hint=note('');
  body.append(head,options,all);
  function paint(){
    const report=reportFor(catalogMini);
    hint.textContent=report?'Один эффект на примере The Night River'+
      (report.title?' с заголовком «'+report.title+'»':' без заголовка')+' · база '+report.base+' Б. Свой проект проверьте через «Замерить».':
      'Выберите версию эффекта. Проверить размер проекта можно через «Замерить».';
    options.replaceChildren(chooseVersion(catalogMini,v=>{catalogMini=v;paint();}),hint);
    const boxes=new Map();all.replaceChildren();
    for(const [type,def] of Object.entries(lib())){
      const term=search.value.toLowerCase().trim();
      const description=catalogMini?def.mini.description:def.description;
      if(!(def.name+' '+def.group+' '+type+' '+def.description+' '+description).toLowerCase().includes(term))continue;
      if(!boxes.has(def.group)){
        const box=el('div','fxChoices');
        all.append(el('h2','',def.group),box);boxes.set(def.group,box);
      }
      const b=button(null,()=>{dlg.close();insert(catalogMini?{type,mini:true}:{type},stack().length);},null,def.name,'fxChoice');
      b.dataset.effect=type;
      const cost=report?.delta[type],top=row(el('strong','flex',def.name));
      if(cost!=null){
        const tag=el('span','fxCost'+(report.base+cost<=4096?' fits':''),bytes(cost));
        tag.title='Пример · '+(report.base+cost)+' Б с эффектом, '+report.base+' Б без него';
        top.append(tag);
      }
      top.append(icon('plus'));
      b.append(top,note(description));
      if(type==='echo'&&stack().some(a=>a.type==='echo'&&a.enabled!==false)){
        b.disabled=true;b.title='Уже есть активное послесвечение';
      }
      boxes.get(def.group).append(b);
    }
    if(!boxes.size)all.append(note('Совпадений нет. Попробуйте другое название.'));
  }
  search.oninput=paint;search.onkeydown=e=>{
    if(e.key==='Enter')all.querySelector('button:not(:disabled)')?.click();
  };
  paint();search.focus();
}
export function stackList(list,add){
  normalize();
  $('listHeading').textContent='Стек · '+count()+' / '+stack().length;
  add.hidden=false;add.title='Добавить эффект';add.setAttribute('aria-label',add.title);add.onclick=library;
  if(!stack().length){
    list.append(note('Здесь появятся эффекты в порядке обработки кадра.'));
    return;
  }
  for(const [i,f] of stack().entries()){
    const def=lib()[f.type],enabled=f.enabled!==false;
    const b=button(def.name.split(' · ')[0],()=>select(i),null,def.name);
    const item=el('div','fxItem'+(i===S.fxIndex?' active':'')+(enabled?'':' muted'));
    const number=el('small','',String(i+1).padStart(2,'0'));
    if(mini(f)?f.osc?.amount||f.keys?.amount:f.osc||f.keys)number.replaceChildren(icon('diamond'));
    b.prepend(number);
    if(mini(f)){
      b.append(el('span','fxTag','мини'));b.title+=' · Мини';
    }
    const eye=button('',()=>toggle(f),enabled?'eye':'off',(enabled?'Отключить ':'Включить ')+def.name);
    eye.setAttribute('aria-pressed',String(enabled));
    item.append(b,eye);
    item.draggable=true;
    item.ondragstart=e=>{
      e.dataTransfer.setData('application/x-studio-effect',String(i));
      e.dataTransfer.effectAllowed='move';
    };
    item.ondragover=e=>{
      if(!e.dataTransfer.types.includes('application/x-studio-effect'))return;
      e.preventDefault();item.classList.add('over');
    };
    item.ondragleave=()=>item.classList.remove('over');
    item.ondrop=e=>{
      item.classList.remove('over');
      const from=e.dataTransfer.getData('application/x-studio-effect');
      if(!/^\d+$/.test(from)||!stack()[+from])return;
      e.stopPropagation();e.preventDefault();move(+from,i);
    };
    list.append(item);
  }
}
function numberInput(label,value,range,change){
  const input=el('input','fxNum');input.type='number';input.setAttribute('aria-label',label);
  input.value=decimal(value);input.min=range.min;input.max=range.max;input.step=range.step??1;
  input.onchange=()=>{
    if(!Number.isFinite(input.valueAsNumber)){input.value=decimal(value);return;}
    const n=snapValue(input.valueAsNumber,{step:1,...range});
    input.value=decimal(n);change(n);
  };
  input.onkeydown=e=>{if(e.key==='Enter')input.blur();};
  return input;
}
function channel(name){
  S.fxParam=name;emit('fxChannel');
}
function clearAnimation(f,name){
  const value=snapValue(now(name),schema().params[name]);
  dropChannel(f,'keys',name);dropChannel(f,'osc',name);
  (f.params??={})[name]=value;
}
export function addEffectKey(){
  const f=current(),n=S.fxParam;
  if(!f)return library();
  if(f.osc?.[n])return toast('Отключите пульсацию или переключитесь на ключи');

  if(!putKey(f,n,S.ms,snapValue(now(),spec())))return toast('На одном параметре может быть до 128 ключей',true);
  commitFx();
}
export function removeEffectKey(){
  const f=current(),n=S.fxParam,keys=activeKeys(),idx=keys?.findIndex(k=>k.ms===S.ms)??-1;
  if(idx<0)return toast('Выберите ключ на шкале времени');
  if(keys.length===1)clearAnimation(f,n);else keys.splice(idx,1);
  commitFx();
}
export function resetEffect(){
  if(!current())return;

  const f=current();
  S.doc.effects[S.fxIndex]={type:f.type,...(f.mini?{mini:true}:{}),...(f.enabled===false?{enabled:false}:{})};
  S.fxParam='amount';commitFx();emit('select');
}
function mode(name,target){

  const f=current();
  if(target==='flat')clearAnimation(f,name);
  if(target==='keys'){
    if(f.osc?.[name])clearAnimation(f,name);
    putKey(f,name,S.ms,snapValue(now(name),spec()));
  }
  if(target==='osc'){
    if(f.keys?.[name])clearAnimation(f,name);
    (f.osc??={})[name]={from:spec().min,to:snapValue(now(name),spec()),period:2400,phase:50};
  }
  commitFx();
}

function param(box,name,p){
  const f=current();
  const line=el('div','fxParam');
  const slide=el('input');slide.type='range';slide.min=p.min;slide.max=p.max;slide.step=p.step;
  slide.setAttribute('aria-label',p.title);
  const title=button(p.title,()=>channel(name),null,'Показать анимацию · '+p.title,'fxLabel');
  const linked=f.osc?.[name];
  const val=()=>linked?linked.to:now(name);
  const number=numberInput(p.title+' — значение',val(),p,value=>{
    setValue(f,name,S.ms,value);S.fxParam=name;commitFx();
  });
  const diamond=button('',()=>{
    channel(name);
    if(linked)return;
    if(activeKeys()?.some(k=>k.ms===S.ms))removeEffectKey();else addEffectKey();
  },linked?'loop':'diamond','Ключ · '+p.title,'fxKey');
  const top=row(title,spacer(),number,el('small','',p.unit),diamond);
  line.append(top,slide);box.append(line);
  function focus(){if(S.fxParam!==name)channel(name);}
  slide.onpointerdown=()=>{focus();if(f.keys?.[name])emit('stop');};
  slide.oninput=()=>{
    focus();setValue(f,name,S.ms,+slide.value);
    number.value=slide.value;rangeFill(slide);emit('fxLive');emit('live');
  };
  slide.onchange=commitFx;
  controls.push(()=>{
    line.classList.toggle('selected',S.fxParam===name);
    const keyed=f.keys?.[name];
    const hit=keyed?.some(k=>k.ms===S.ms);
    diamond.title=(linked?'Пульсация':hit?'Удалить ключ':'Добавить ключ')+' · '+p.title;
    diamond.setAttribute('aria-label',diamond.title);
    diamond.classList.toggle('on',!!(hit||linked));
    diamond.classList.toggle('animated',!!keyed);
    if(document.activeElement!==number)number.value=decimal(val());
    if(!slide.matches(':active'))slide.value=val();
    rangeFill(slide);
  });
}
function field(name,input){
  const label=el('label','fxField');label.append(el('span','flex',name),input);return label;
}
function animation(box){
  const n=S.fxParam,f=current(),p=spec(),wave=f.osc?.[n],keys=activeKeys();
  const live=el('strong','fxReading');
  box.append(row(el('h2','flex','Анимация · '+p.title),live));
  controls.push(()=>{live.textContent=decimal(now())+p.unit;});
  const tabs=el('div','fxTabs');
  const selected=wave?'osc':keys?'keys':'flat';
  for(const [v,label] of [['flat','Постоянно'],['keys','Ключи'],['osc','Пульс']]){
    tabs.append(button(label,()=>{if(v!==selected)mode(n,v);},null,null,v===selected?'on':''));
  }
  box.append(tabs);
  if(wave){
    const range=row();
    for(const [k,label] of [['from','От'],['to','До']]){
      range.append(field(label,numberInput(label+' · '+p.title,wave[k],p,v=>{wave[k]=v;commitFx();})));
    }
    range.classList.add('fxLimits');
    box.append(range);
    const period=numberInput('Период, мс',wave.period,{min:40,max:120000},v=>{wave.period=v;commitFx();});
    period.disabled=!wave.period;
    box.append(field('Период, мс',period),
      field('Фаза, %',numberInput('Фаза, %',wave.phase,{min:0,max:100},v=>{wave.phase=v;commitFx();})));
    box.append(note('Ползунок задаёт конечное значение. В заголовке видно текущее.'));
  }else if(keys){
    const interpolation=el('select');interpolation.setAttribute('aria-label','Интерполяция слоя');
    for(const [k,label] of [['smooth','Плавно'],['linear','Линейно'],['step','Ступени']])interpolation.add(new Option(label,k));
    interpolation.value=f.ease||'smooth';
    interpolation.onchange=()=>{f.ease=interpolation.value;commitFx();};
    const add=button('Ключ',addEffectKey,'plus','Добавить ключ · K','plain');
    box.append(row(interpolation,spacer(),add));
    const list=el('div','fxPoints scroll');
    for(const [i,key] of keys.entries()){
      const point=row();
      const go=button('',()=>seek(key.ms),'diamond','Перейти к ключу');
      const ms=numberInput('Время ключа '+(i+1)+', мс',key.ms,{min:0,max:S.duration-1},value=>{
        seek(shiftKey(keys,i,value,S.duration));commitFx();
      });
      const value=numberInput('Значение ключа '+(i+1),key.value,p,v=>{key.value=v;commitFx();});
      const del=button('',()=>{seek(key.ms);removeEffectKey();},'close','Удалить ключ '+(i+1));
      point.append(go,ms,value,del);list.append(point);
      controls.push(()=>{
        if(document.activeElement!==ms)ms.value=key.ms;
        go.classList.toggle('on',S.ms===key.ms);
        go.title=clock(key.ms);
      });
    }
    box.append(list,note('Время в мс. Перетащите ромб на шкале или измените значение в нужном кадре.'));
  }else box.append(note('Выберите параметр и добавьте ключ клавишей K. Для повтора включите пульс.'));
}

function refresh(){if(S.track==='effects'&&current())controls.forEach(fn=>fn());}

function animatePanel(){
  if(!$('fxAnimation')||!current())return;
  // Retain the live slider DOM during a drag, replace just its channel editor.
  controls=controls.slice(0,Object.keys(schema().params).length);
  $('fxAnimation').replaceChildren();animation($('fxAnimation'));refresh();emit('live');
}

function price(){
  const target=$('fxPrice');
  if(!target)return;
  const report=S.fxReport?.snapshot===S.current&&S.fxReport.data;
  target.hidden=!report||S.current!==JSON.stringify(S.doc);
  if(target.hidden)return;
  const diff=report.size-report.base;
  target.replaceChildren(el('span','flex','Эффекты вместе'),el('strong','',(diff>0?'+':'')+diff+' Б'));
  target.title='EXE без эффектов '+report.base+' Б · с эффектами '+report.size+' Б';
}
function updatePath(){
  const target=$('fxPath');
  if(!target||!S.doc)return;
  const n=stack().filter(f=>shown(f)&&mini(f)).length;
  const native='GL сцены';
  let name='Без эффектов';
  if(count()){
    if(S.pending||!S.ready)name='Подготовка';
    else if(S.fxBypass)name='Скрыто в мониторе';
    else name=S.ready.baked>=count()?native:S.ready.baked?native+' + GL':'OpenGL';
  }
  const value='Мини '+n+' из '+count()+' · '+name;
  if(target.textContent!==value)target.textContent=value;
  const label=$('fxHow');
  if(!label||!current()||!mini(current())||S.pending||!S.ready||S.fxBypass)return;
  const entry=lib()[current().type].mini,idx=stack().filter(shown).indexOf(current());
  const description=idx>=S.ready.baked?entry.post:entry.description;
  if(label.textContent!==description)label.textContent=description;
}
export function inspectEffects(){
  normalize();controls=[];
  const root=$('inspector');
  const tools=block('div','fxTools',button('Добавить',library,'plus','Открыть каталог','plain'),
    button('Замерить',meter,'bars','Сколько байт занимает каждый эффект после Crinkler','plain'));
  const priceLine=el('div','row fxPrice');priceLine.id='fxPrice';
  const title=button('Окно EXE · '+(windowTitle(S.doc)||'без заголовка'),titleDialog,'pen','Изменить заголовок и сравнить размеры EXE','plain fxTitleButton');
  root.append(tools,priceLine,title);
  price();
  if(stack().length){
    const summary=el('summary','');summary.id='fxPath';
    const profile=el('details','fxProfile');
    const allMini=button('Все мини',()=>version(true,true),null,'Включить мини-версии для всего стека');
    const allFull=button('Все полные',()=>version(false,true),null,'Вернуть все параметры');
    allMini.disabled=stack().every(mini);allFull.disabled=!stack().some(mini);
    profile.append(summary,row(allMini,allFull),
      note('В Мини регулируется только сила, в том числе по ключам и пульсу. Другие настройки сохраняются для полной версии.'),
      note('Самая компактная сборка получается, когда Мини стоят в начале. После полной версии нужно читать её кадр через OpenGL.'));
    root.append(profile);updatePath();
  }
  if(!current()){
    const intro=block('div','fxBox fxBlank',el('h3','','Эффекты кадра'),
      note('Добавляйте слои из каталога. Порядок в списке слева определяет, что попадёт в следующий слой.'));
    root.append(intro);return;
  }
  const i=S.fxIndex,f=current(),def=schema();
  const header=el('div','fxBox fxHead');
  const up=button('↑',()=>move(i,i-1),null,'Выше в стеке');up.disabled=i===0;
  const down=button('↓',()=>move(i,i+1),null,'Ниже в стеке');down.disabled=i===stack().length-1;
  const toggleButton=button('',()=>toggle(f),f.enabled===false?'off':'eye',f.enabled===false?'Включить слой':'Отключить слой');
  const del=button('',remove,'close','Удалить эффект');
  header.append(row(el('h2','flex',def.group+' · '+(i+1)),toggleButton,up,down,del),
    el('h3','',def.name),chooseVersion(mini(f),v=>version(v)));
  const how=note(def.description);how.id='fxHow';
  header.append(how);
  if(mini(f)&&shown(f)){
    const cost=reportFor(true)?.delta[f.type];
    const description=el('div','fxRoute');
    if(cost!=null)description.append(el('span','fxTag','Один слой на примере · '+bytes(cost)));
    if(description.childNodes.length)header.append(description);
  }
  const fields=el('div','fxBox fxFields');
  for(const [key,p] of Object.entries(def.params))param(fields,key,p);
  const anim=el('div','fxBox');anim.id='fxAnimation';
  root.append(header,fields,anim);
  animation(anim);refresh();updatePath();
}
export function initOptics(){
  on('paint',updatePath);on('fxToggle',updatePath);
  on('time',refresh);on('live',refresh);on('fxPrice',price);
  on('fxLive',()=>{const line=$('fxPrice');if(line)line.hidden=true;});
  on('fxChannel',animatePanel);
  on('openEffects',()=>setTrack('effects'));
}
