import {$, S, button, el, emit, exportText, request, toast} from './common.js';

export function block(tag,cls,...contents){
  const node=el(tag,cls);node.append(...contents);return node;
}
export const row=(...items)=>block('div','row',...items);
export function dialog(title,kind){
  const dlg=el('dialog','fxDialog '+kind);
  const close=button('',()=>dlg.close(),'close','Закрыть');
  const top=row(el('h1','',title),el('span','flex'),close);
  top.classList.add('dialogTop');
  const body=el('div','dialogBody scroll');
  dlg.append(top,body);document.body.append(dlg);
  dlg.addEventListener('close',()=>dlg.remove(),{once:true});
  dlg.showModal();
  return {body,dlg};
}
const delta=value=>value==null?'—':(value>0?'+':'')+value;
const plural=new Intl.PluralRules('ru');
const builds=n=>n+' '+({one:'сборка',few:'сборки',many:'сборок'}[plural.select(n)]||'сборок');
function renderTable(node,state){
  const budget=state.size;
  const mode=p=>({mini:'GL сцены',mixed:'смешанный',gl:'GL',base:'база'})[p]||'…';
  if(!state.base)return;
  const summary=el('div','fxTotals');
  for(const [caption,value] of [
    ['Эффекты вместе',budget?delta(budget-state.base):null],['EXE без эффектов',state.base],['EXE с эффектами · '+mode(state.profile),budget],
    [budget>4096?'Сверх 4К':'Осталось',budget?Math.abs(4096-budget):null],
  ]){
    const valueNode=el('strong','',value==null?'—':value+' Б');
    if(caption==='Сверх 4К')valueNode.className='fxOver';
    summary.append(block('div','',el('small','',caption),valueNode));
  }
  const table=el('table','fxTable');
  const head=table.createTHead().insertRow();
  for(const name of ['Эффект','К базе, Б','К предыдущим, Б','EXE с одним, Б','EXE без слоя, Б'])head.append(el('th','',name));
  const body=table.createTBody();
  for(const r of state.rows){
    const tr=body.insertRow();
    const label=(r.index==null?'':(r.index+1)+'. ')+r.name;
    const prefix=r.index==null?'По умолчанию':r.without==null?'':('Без слоя '+r.without+' Б · до этого места '+r.prefix+' Б');
    tr.title=prefix;
    if(r.increment===0)tr.title+=' · после упаковки размер не изменился';
    tr.insertCell().textContent=label+(r.layer?.mini?' · Мини':'');
    for(const n of [delta(r.extra),delta(r.increment),r.alone,r.without??'—'])tr.insertCell().textContent=n;
    if(r.index==null)tr.className='fxDefault';
  }
  const formula=el('p','fxNote',budget?
    'Эффекты вместе добавляют '+delta(budget-state.base)+' Б ('+budget+' − '+state.base+').'+
    (state.rows.some(r=>r.increment===0)?' Ноль в столбце «К предыдущим» означает, что после добавления эффекта размер файла не изменился.':''):'Собираю проект с эффектами…');
  node.replaceChildren(summary,formula,table);
}
export function meter(){
  const {body,dlg}=dialog('Стоимость эффектов · Crinkler','fxMeter');
  const hint=el('p','fxNote','«К базе» показывает прирост EXE от одного эффекта. «К предыдущим» показывает стоимость добавления в текущем порядке. Сюда входят настройки и анимация.');
  const checkbox=el('input');checkbox.type='checkbox';
  checkbox.checked=!S.doc.effects?.length;
  const mini=el('input');mini.type='checkbox';
  mini.checked=!!(!S.doc.effects?.length||S.doc.effects.some(f=>f.mini));
  const opt=block('label','row fxInclude',mini,'Версия Мини для остальных');
  const option=row(block('label','row fxInclude',checkbox,'Добавить замеры остального каталога'),opt);
  option.classList.add('fxOptions');
  opt.hidden=!checkbox.checked;checkbox.onchange=()=>{opt.hidden=!checkbox.checked;};
  const text=el('span','clip flex','Для каждого замера собирается полный EXE.');
  const line=el('progress','fxProgress');line.hidden=true;
  const table=el('div','fxReadout');
  const start=button('Измерить',()=>run(),'bars','Сравнить размеры EXE','hot');
  const cancel=button('Остановить',abort,'close','Остановить после текущей сборки');
  const save=button('Отчёт',()=>exportText(JSON.stringify(S.fxReport.data,null,2)+'\n','effects-'+S.engine+'.json'),'save','Сохранить JSON с размерами и SHA-256','plain');
  const stack=S.current;
  const stored=S.fxReport?.snapshot===stack?S.fxReport.data:null;
  cancel.hidden=true;save.hidden=!stored;
  const stateBar=row(text,save,cancel,start);stateBar.classList.add('fxRun');
  body.append(hint,option,stateBar,line,table,el('p','fxNote','Эффекты делят код вывода. Складывать можно только столбец «К предыдущим». Серым отмечены эффекты вне стека.'));
  body.append(el('p','fxNote','«Мини» относится к одиночной сборке. Замер стека сохраняет порядок слоёв и заголовок окна.'));
  if(stored){
    renderTable(table,stored);
    text.textContent=(S.fxReport.published?'Замер примера':'Готово')+' · '+builds(stored.checked);
    start.textContent='Перемерить';
  }
  let key='',stopped=false,poll;
  function abort(){
    stopped=true;
    if(key)request('effects-stop',{key}).catch(()=>{});
    cancel.disabled=true;text.textContent='Останавливаю после текущей сборки…';
  }
  function finish(msg){
    text.textContent=msg;text.title=msg;
    key='';cancel.hidden=true;start.hidden=false;checkbox.disabled=mini.disabled=false;line.hidden=true;
  }
  dlg.addEventListener('close',()=>{clearTimeout(poll);if(key)abort();else stopped=true;});
  async function check(){
    try{
      const data=await request('effects-meter/'+key);
      if(!dlg.open)return;
      if(data.stage==='error')throw Error(data.message);
      if(data.stage==='cancelled')return finish('Замер остановлен');
      if(stack!==S.current){abort();return finish('Проект изменился. Запустите замер заново.');}
      if(!stopped){
        if(data.total){line.max=data.total;line.value=data.checked;}
        text.textContent=data.total?(data.checked+' / '+data.total+' · '+(data.name||'Готово')):data.name;
        renderTable(table,data);
      }
      if(data.stage==='done'){
        if(stopped)return finish('Замер остановлен');
        S.fxReport={snapshot:stack,data};save.hidden=false;start.textContent='Перемерить';emit('fxPrice');
        return finish('Готово · '+builds(data.checked));
      }
      poll=setTimeout(check,450);
    }catch(e){finish(e.message);toast(e.message,true);}
  }
  async function run(){
    if(!dlg.open||key)return;
    stopped=false;checkbox.disabled=mini.disabled=true;cancel.disabled=false;cancel.hidden=false;
    start.hidden=save.hidden=true;line.hidden=false;line.removeAttribute('value');
    text.textContent='Готовлю сравнение…';table.replaceChildren();
    try{
      const job=await request('effects-measure',{doc:JSON.parse(stack),trust:S.trust,catalog:checkbox.checked,mini:checkbox.checked&&mini.checked});
      key=job.key;
      if(stopped||!dlg.open)abort();
      if(dlg.open)check();
    }catch(e){finish(e.message);toast(e.message,true);}
  }
}
