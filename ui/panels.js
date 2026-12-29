import {ask, guardClose, requestClose, $, S, el, button, copy, request, commit, toast, tracks, emit} from './common.js';
import {addNative, attachParam, binding, fieldsFor, newKey, removeParam, renameParam, usage, captureDefaults} from './author.js';

function block(cls,...nodes){
  const node=el('div',cls);node.append(...nodes);return node;
}
const row=(...nodes)=>block('row',...nodes);
const space=()=>el('span','flex');
export function entry(label,value,change,type='text',limit=80){
  const field=el('label','paramEntry',label);
  const input=el('input');input.type=type;
  if(type==='text')input.maxLength=limit;
  else if(type==='number')input.step='any';
  input.value=value??'';
  input.setAttribute('aria-label',label);
  input.oninput=()=>change(type==='number'?(Number.isFinite(input.valueAsNumber)?input.valueAsNumber:null):input.value);
  field.append(input);return field;
}
export function choice(label,items,value,change){
  const select=el('select','menuInput');select.setAttribute('aria-label',label);
  for(const [id,title] of items)select.add(new Option(title,id));
  select.value=value;
  select.onchange=()=>change(select.value);
  return select;
}
const move=(list,i,d)=>{list.splice(i+d,0,...list.splice(i,1));};

export function panelEditor(dialog,start){
  const modal=$('modal'),box=dialog('Панели инспектора','panelEditor');
  const draft=copy(S.doc),original=JSON.stringify(draft);
  let track=S.track==='effects'?'graphics':S.track,group=draft.panels[track][start??0],spec=null,editingKey=null;
  const left=block('panelTree scroll'),right=block('panelForm scroll'),notice=el('div','panelError');
  notice.setAttribute('role','alert');
  const close=()=>requestClose(modal);
  const changed=()=>original!==JSON.stringify(draft) || (editingKey && editingKey.value!==spec.key);
  guardClose(modal,changed,'Закрыть без применения изменений панелей?');
  const add=button('Группа',()=>operate(addGroup),'plus','Создать группу','plain');
  const nav=choice('Дорожка панелей',Object.entries(tracks).map(([k,[v]])=>[k,v]),track,v=>{
    if(!operate(()=>{track=v;pick(draft.panels[track][0]);}))nav.value=track;
  });
  const apply=button('Применить',async()=>{
    if(!checkKey())return;
    if(!changed())return modal.close();
    apply.disabled=true;
    try{
      const payload=JSON.stringify(draft);
      const data=await request('check',{doc:draft});
      if(!apply.isConnected || !modal.open || JSON.stringify(draft)!==payload)return;
      if(data.native!==S.trust)S.trust='';
      S.doc=draft;S.track=track;
      modal.close();commit('panels');emit('select');
      toast('Панели изменены. Сохраните проект, чтобы оставить настройки.');
    }catch(e){issue(e.message);}
    finally{apply.disabled=false;}
  },'check','','hot');
  const markers=button('Подписи маркеров',()=>operate(showLabels),'track','Маркеры монтажа','subtle');
  const defaults=button('Запомнить значения',()=>operate(()=>{
    captureDefaults(draft);
    if(group)form();
    issue('Сброс на всех дорожках вернёт текущие значения.');
  }),'reset','Принять текущие значения всех ползунков за исходные','plain');
  box.append(block('panelRail',block('row panelNav',nav,add),left,markers),right,
    block('row panelBottom',defaults,notice,space(),button('Отмена',close),apply));
  function showLabels(){
    group=spec=editingKey=null;tree();
    right.replaceChildren(el('h3','','Подписи проекта'),
      el('p','tip','Метки на шкале времени следуют за событиями. Подписи хранятся только в проекте.'));
    for(const [key,items] of Object.entries(draft.labels)){
      const title=key==='voices'?'Голоса синтезатора':tracks[key][0];
      right.append(el('h4','',title),block('paramPair',...items.map((name,i)=>
        entry(title+' · '+(i+1),name,v=>items[i]=v,'text',48))));
    }
    right.scrollTop=0;
  }
  function issue(msg){notice.textContent=msg;}
  function checkKey(){
    if(!editingKey)return true;
    try{renameParam(draft,track,spec,editingKey.value.trim());editingKey.value=spec.key;return true;}
    catch(e){issue(e.message);editingKey.focus();return false;}
  }
  function operate(fn){
    if(!checkKey())return false;
    issue('');
    try{fn();return true;}catch(e){issue(e.message);return false;}
  }
  function pick(g,c=null,select=false){
    group=g;spec=c;editingKey=null;
    tree();form();
    left.querySelector('.on')?.scrollIntoView({block:'nearest'});
    right.scrollTop=0;
    if(select)right.querySelector('input')?.select();
  }
  function addGroup(){
    const next={title:'Новая группа',controls:[]};
    draft.panels[track].push(next);pick(next,null,true);
  }
  function tree(){
    const y=left.scrollTop;left.replaceChildren();
    for(const g of draft.panels[track]){
      const head=button(g.title||'Без названия',()=>operate(()=>pick(g)),'layer',g.title,'treeGroup'+(g===group&&!spec?' on':''));
      head.append(space(),el('small','mono',g.controls.length));left.append(head);
      for(const field of g.controls){
        const b=button(field.label||field.key,()=>operate(()=>pick(g,field)),null,field.key,'treeField'+(field===spec?' on':''));
        if(field.type)b.append(space(),el('small','mono','{{ }}'));
        left.append(b);
      }
    }
    left.scrollTop=y;
  }
  function tools(){
    const items=spec?group.controls:draft.panels[track],object=spec||group,i=items.indexOf(object);
    const head=row(el('h3','',spec?'Параметр':'Группа'),space());
    for(const d of [-1,1]){
      const b=button(d<0?'↑':'↓',()=>operate(()=>{move(items,i,d);pick(group,spec);}),null,d<0?'Поднять':'Опустить','plain reorder');
      b.disabled=!items[i+d];head.append(b);
    }
    const del=button('',async()=>{
      if(!spec&&group.controls.length&&!group.controls.some(f=>f.type)
          &&!await ask('Убрать группу из инспектора? Значения движка останутся в проекте.','Убрать'))return;
      operate(()=>{
      if(spec){removeParam(draft,track,group,spec);pick(group);}
      else{
        if(group.controls.some(f=>f.type))throw Error('Перенесите или удалите свои параметры этой группы.');
        items.splice(i,1);pick(items[i]||items[i-1]);
      }
      });
    },'trash',spec?'Убрать параметр':'Убрать группу','danger');
    head.append(del);right.append(head);
  }
  function field(obj,key,label,limit=80){
    const type=['min','max','step','default'].includes(key)?'number':'text';
    return entry(label,obj[key],v=>{
      if(v==='' && ['hint','tag','unit'].includes(key))delete obj[key];else obj[key]=v;
      if(key==='title'||key==='label')tree();
      issue('');
    },type,limit);
  }
  function groupForm(){
    right.append(field(group,'title','Название группы'),
      block('paramPair',field(group,'tag','Метка',40),field(group,'hint','Подсказка',500)));
    const all=fieldsFor(S.boot.starters[draft.engine],track);
    const others=all.filter(f=>!group.controls.some(c=>c.key===f.key));
    const list=others.map(f=>{
      const from=draft.panels[track].find(g=>g.controls.some(c=>c.key===f.key));
      return [f.key,f.label+' · '+(from?'из «'+from.title+'»':f.key)];
    });
    const target=choice('Источник параметра',[['','Своё число'],...list],'',v=>{
      const from=draft.panels[track].find(g=>g.controls.some(c=>c.key===v));
      msg.textContent=v?(from?'Параметр перейдёт сюда из группы «'+from.title+'».':'Параметр уже подключён к движку.') :
         'Новое число доступно в шаблонах кода и GLSL. В редакторе кода можно сразу вынести выделенное число на ползунок.';
      insert.lastElementChild.textContent=from?'Перенести':'Добавить';
    });
    const insert=button('Добавить',()=>operate(()=>{
      if(target.value)pick(group,addNative(draft,track,group,all.find(f=>f.key===target.value)));
      else{
        const f={key:newKey(draft,track),label:'Новый параметр',type:'float',min:0,max:1,step:.01,default:.5};
        attachParam(draft,track,group,f);pick(group,f,true);
      }
    }),'plus','Добавить параметр','plain');
    const msg=el('p','tip');
    const sub=block('paramAdd',el('h4','','Добавить параметр'),row(target,insert),msg);
    right.append(sub);target.onchange();
  }
  function fieldForm(){
    const f=spec,hard=S.boot.schema[draft.engine][track][f.key];
    right.append(field(f,'label','Название параметра'));
    const groups=draft.panels[track];
    const dest=choice('Группа параметра',groups.map((g,i)=>[i,g.title]),groups.indexOf(group),v=>{
      if(!operate(()=>{
        group.controls.splice(group.controls.indexOf(f),1);
        groups[v].controls.push(f);pick(groups[v],f);
      }))dest.value=groups.indexOf(group);
    });
    const groupLabel=el('label','paramEntry','Группа');groupLabel.append(dest);
    right.append(block('paramPair',groupLabel,field(f,'unit','Единица',24)));
    if(f.type){
      const code=entry('Ключ',f.key,()=>{token.textContent=binding(track,editingKey.value);},'text',48);
      editingKey=code.lastElementChild;
      const type=choice('Тип параметра',[['float','Дробное'],['int','Целое']],f.type,v=>{f.type=v;});
      const kind=el('label','paramEntry','Тип');kind.append(type);
      right.append(block('paramPair',code,kind));
    }
    const token=el('code','binding',binding(track,f.key));
    const val=draft[track][f.key], n=usage(draft,track,f.key);
    let status='Значение движка · '+track+'.'+f.key;
    if(f.type)status=n?'Вхождений в коде · '+n:'Не подключён. Вставьте этот ключ вместо числа в «Коде».';
    right.append(block('row bindRow',token,el('small','',status)));
    const ticks=block('paramTicks',field(f,'min','Минимум'),field(f,'max','Максимум'),field(f,'step','Шаг'));
    if(!hard?.choices)right.append(ticks);
    if(Array.isArray(val)){
      right.append(el('p','tip','Значения по умолчанию для всех '+val.length+' ячеек можно задать в «Код → Панели».'));
    }else{
      const current=entry('Значение',val,v=>{draft[track][f.key]=v;},'number');
      right.append(block('paramPair',current,field(f,'default','При сбросе')));
    }
    if(hard)right.append(el('p','tip',hard.choices?'Допустимые значения · '+hard.choices.join(', '):
      'Пределы движка · '+hard.min+' … '+hard.max+(hard.step>=1?' · целые':'')+'.'));
    if(!f.type)right.append(el('p','tip','Если убрать параметр из группы, его значение сохранится. Его можно добавить снова.'));
  }
  function form(){
    right.replaceChildren();
    if(!group){
      right.append(el('h3','','Группы параметров'),el('p','tip','Объедините настройки в группу, затем добавьте в неё параметры движка или свои значения.'),
        button('Создать группу',()=>operate(addGroup),'plus','','plain'));return;
    }
    tools();if(spec)fieldForm();else groupForm();
  }
  if(start===-1)addGroup();else pick(group);
}
