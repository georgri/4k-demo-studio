import {S, el, button, commit, emit, request, toast} from './common.js';
import {block, dialog, row} from './fx-meter.js';

const shortNames={river:'River'};
export const stockTitle=()=>'';
export const windowTitle=doc=>doc.windowTitle??stockTitle();
const valid=value=>/^[ -~]{0,63}$/.test(value);

export function assignTitle(doc,value){
  if(!valid(value))throw new Error('Для заголовка EXE нужны печатные символы ASCII, максимум 63.');
  delete doc.windowTitle;
  if(value===stockTitle(doc))return;
  doc.windowTitle=value;
}
export function titleDialog(){
  emit('stop');
  const snapshot=S.current;
  const {body,dlg}=dialog('Окно EXE','titleDialog');
  const caption=value=>value?'«'+value+'»':'Без заголовка';
  const original=stockTitle(S.doc),current=windowTitle(S.doc),short=shortNames[S.engine];
  const tip=text=>el('p','fxNote',text);
  if(S.doc.source?.['main.c']){
    body.append(tip('В проекте изменён шаблон окна. Задайте текст в разделе «Код» или верните штатный шаблон.'));
    return;
  }
  const input=el('input','flex');
  input.value=current;input.maxLength=63;input.placeholder='Без заголовка';
  input.setAttribute('aria-label','Заголовок EXE');
  const apply=button('Применить',()=>choose(input.value),'check',null,'hot');
  const check=button('Сравнить размеры',run,'bars','Собрать по одному EXE на вариант','plain');
  const best=button('Выбрать самый маленький',()=>choose(report.best),'check',null,'hot');
  const stop=button('Остановить',cancel,'close','Остановить после текущей сборки');
  const text=el('span','flex clip','');
  const table=el('div','fxReadout');
  const pres=el('div','row titlePresets');
  let key='',timer,pending=false,closed=false,cancelled=false,report=null;
  const buttons=[];
  function choose(name){
    if(pending||!dlg.open||S.current!==snapshot)return;
    assignTitle(S.doc,name);
    dlg.close();commit('title');emit('select');
    toast('Окно EXE · '+caption(name));
  }
  for(const name of new Set([original,short,short[0],''])){
    const item=button(name||'Без заголовка',()=>{input.value=name;sync();},null,name===original?'Исходный заголовок':caption(name),'plain');
    pres.append(item);buttons.push([item,name]);
  }
  function sync(){
    input.disabled=pending;
    for(const [b,name] of buttons){
      b.disabled=pending;b.setAttribute('aria-pressed',String(name===input.value));
    }
    const ok=valid(input.value);
    apply.disabled=pending||!ok;
    check.hidden=pending;
    stop.hidden=!pending;stop.disabled=cancelled;
    check.disabled=!ok;
    best.hidden=!report||pending||!report.rows.some(r=>r.title===input.value);
    if(!pending){
      text.textContent=!ok?'До 63 печатных символов ASCII':report&&best.hidden?'Новый вариант нужно измерить':
        report?'Минимум '+Math.min(...report.rows.map(r=>r.size))+' Б':'Сейчас · '+caption(current);
    }
  }
  function paint(data){
    const t=el('table','fxTable');
    const head=t.createTHead().insertRow();
    for(const s of ['Заголовок','EXE, Б','К текущему, Б',''])head.append(el('th','',s));
    const b=t.createTBody();
    for(const r of data.rows){
      const tr=b.insertRow();
      const label=tr.insertCell();label.className='titleCell';
      label.textContent=caption(r.title);
      tr.insertCell().textContent=r.size;
      tr.insertCell().textContent=(r.delta>0?'+':'')+r.delta;
      if(r.title===current)tr.insertCell().textContent='Текущий';
      else if(data.stage==='done')tr.insertCell().append(button('Применить',()=>choose(r.title),null,'Применить '+caption(r.title),'plain'));
      if(data.stage==='done'&&r.title===data.best)tr.className='titleBest';
    }
    table.replaceChildren(t);
  }
  function cancel(){
    cancelled=true;stop.disabled=true;
    if(key)request('effects-stop',{key}).catch(()=>{});
    text.textContent='Останавливаю после текущей сборки…';
  }
  function finish(msg){
    pending=false;key='';sync();
    if(msg){text.textContent=msg;text.title=msg;}
  }
  async function poll(){
    try{
      const data=await request('effects-meter/'+key);
      if(closed)return;
      if(data.stage==='error')throw new Error(data.message);
      if(data.stage==='cancelled')return finish('Замер остановлен');
      if(S.current!==snapshot){cancel();return finish('Проект изменился. Откройте настройки заново.');}
      if(data.stage==='done'){
        if(cancelled)return finish('Замер остановлен');
        report=data;paint(data);return finish('');
      }
      if(!cancelled&&data.total){
        text.textContent=(data.checked+1)+' / '+data.total+' · '+data.name;
        if(data.rows.length)paint(data);
      }
      timer=setTimeout(poll,400);
    }catch(e){finish(e.message);toast(e.message,true);}
  }
  async function run(){
    if(pending||closed||!valid(input.value))return;
    report=null;table.replaceChildren();pending=true;cancelled=false;sync();
    text.textContent='Собираю варианты…';
    try{
      const job=await request('title-measure',{doc:JSON.parse(snapshot),custom:input.value,trust:S.trust});
      key=job.key;
      if(closed||cancelled)cancel();
      if(!closed)poll();
    }catch(e){finish(e.message);toast(e.message,true);}
  }
  dlg.addEventListener('close',()=>{closed=true;clearTimeout(timer);if(pending)cancel();},{once:true});
  input.oninput=sync;
  body.append(tip('Заголовок Windows хранится отдельно от имени проекта и файла.'),pres,
    row(input,apply),tip('Можно задать своё название латиницей. Пустая строка убирает текст из EXE.'),
    block('div','row fxRun',text,check,stop),table,best,
    tip('Каждый вариант заголовка проверяется отдельной сборкой. Выбор можно отменить.'));
  sync();
}
