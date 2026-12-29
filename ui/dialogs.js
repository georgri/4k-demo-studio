import {ask, guardClose, requestClose, $, S, el, icon, button, on, emit, copy, commit, toast, request, status, clock, download, exportText, downloadProject, allowReplace, openDoc, tracks} from './common.js';
import {panelEditor,entry,choice} from './panels.js';
import {titleDialog,windowTitle} from './window-title.js';
import {synthEditor} from './synth-editor.js';
import {startProject,trackFile,importPart,upgrade,promoteLiteral,newKey} from './author.js';
const modal=$('modal'), menu=$('menu');
const spacer=()=>el('span','flex');
function row(...children){const r=el('div','row');r.append(...children);return r;}
function close(){modal.close();}
function dialog(title, cls=''){
  emit('stop');menu.hidden=true;
  modal.className=cls;
  modal.oncancel=null;
  const closeButton=button('',()=>requestClose(modal),'close','Закрыть');
  const top=row(el('h1','',title),spacer(),closeButton);top.classList.add('dialogTop');
  const body=el('div','dialogBody scroll');
  modal.replaceChildren(top,body);
  if(!modal.open)modal.showModal();
  return body;
}
function error(title,message) {
  const box=dialog(title);
  box.append(el('pre','message',message));
}
function pop(b, items) {
  if(!menu.hidden){menu.hidden=true;return;}
  menu.replaceChildren();
  for(const item of items) {
    if(!item){menu.append(el('hr'));continue;}
    const [label,iconName,fn,enabled=true]=item;
    const entry=button(label,()=>{menu.hidden=true;fn();},iconName);entry.disabled=!enabled;menu.append(entry);
  }
  menu.hidden=false;
  const r=b.getBoundingClientRect();
  menu.style.top=r.bottom+5+'px';
  menu.style.left=Math.max(8,Math.min(window.innerWidth-menu.offsetWidth-12,r.right-menu.offsetWidth))+'px';
}
async function checkAndOpen(doc,id){
  await request('check',{doc});
  if(!await allowReplace())return;
  close();openDoc(doc,id);
}
function pick(accept,fn) {
  const file=$('inputFile');
  file.value='';file.accept=accept;
  file.onchange=async()=>{
    try{
      const data=file.files[0];if(!data)return;
      if(data.size>2000000)throw new Error('Файл больше 2 МБ');
      await fn((await data.text()).replace(/^\uFEFF/,'').replace(/\r\n/g,'\n'),data.name);
    }catch(e){error('Не удалось импортировать',e.message);}
  };
  file.click();
}
const importDoc=()=>pick('.json',text=>checkAndOpen(JSON.parse(text),null));
async function importTrack(text,name) {
  const doc=copy(S.doc);
  if(name.endsWith('.frag') && S.track==='graphics')doc.graphics.shader=text;
  else importPart(doc,S.track,JSON.parse(text));
  await request('check',{doc});
  S.doc=doc;S.key=-1;
  commit('track');toast('Дорожка импортирована');
}
function newProject(){
  const box=dialog('Новый проект','create');
  let title='Новый проект',kind=S.engine;
  const name=entry('Название проекта',title,v=>title=v,'text',100);
  box.append(name,el('h2','','Движок'));
  const engine=el('div','fileEntry');
  const desc=el('div','flex');
  desc.append(el('h3','clip','The Night River'),el('p','','GLSL 1.30, камера в пространстве и C-синтезатор'));
  engine.append(el('span','emblem river','GL'),desc,el('small','mono',clock(S.boot.duration[kind],false)));
  box.append(engine);
  const check=el('input');check.type='checkbox';
  const label=el('label','row');label.append(check,el('span','','Начать без групп и ползунков'));
  const msg=el('p','panelError');
  const create=button('Создать проект',async()=>{
    try{
      const doc=startProject(S.boot.starters,kind,title,check.checked);
      if(!await allowReplace())return;
      close();openDoc(doc);
    }catch(e){msg.textContent=e.message;}
  },'plus','','hot');
  box.append(label,el('p','tip','В начале холст пустой, звук выключен на уровне синтезатора. Длительность и формат задаёт выбранный движок.'),
    row(msg,spacer(),button('Отмена',close),create));
  name.lastElementChild.select();
}

function library(){
  const box=dialog('Проекты','library');
  const h=row(el('h2','','Примеры'),spacer(),button('Импорт .4k.json',importDoc,'upload','','plain'),button('Новый проект',newProject,'plus','','hot'));
  box.append(h);
  if(!Object.keys(S.boot.examples).length)box.append(el('p','tip','Библиотека примеров не установлена. Создайте проект с чистого листа.'));
  for(const [kind,d] of Object.entries(S.boot.examples)){
    const release=S.boot.releases[kind],desc='GLSL · моно';
    const b=button(null,async()=>{if(await allowReplace()){close();openDoc(d);}},null,null,'fileEntry');
    const div=el('div','flex');
    div.append(el('h3','clip',d.title),el('p','',desc+'  ·  '+clock(S.boot.duration[kind])+'  ·  '+release.size+' Б'));
    b.append(el('span','emblem '+kind,'NR'),div,icon('right'));box.append(b);
  }
  const saved=el('div','saved');
  const divider=row(el('h2','','Рабочая папка'),spacer(),button('Сохранить копию',()=>save(true),'copy'));
  divider.classList.add('line');box.append(divider,saved);
  function show(files){
    saved.replaceChildren();
    if(!files.length)saved.append(el('p','empty','Здесь появятся сохранённые проекты. Встроенные примеры всегда открываются в исходном виде.'));
    for(const f of files) {
      const b=button(null,async()=>{
        try{await checkAndOpen(await request('project/'+f.id),f.id);}
        catch(e){error('Не удалось открыть проект',e.message);}
      },null,null,'fileEntry');
      const d=el('div','flex');
      d.append(el('h4','clip',f.title),el('p','',new Date(f.time*1000).toLocaleString('ru')+' · '+f.id+'.4k.json'));
      b.append(icon('doc'),d,icon(f.id===S.saveId?'check':'right'));saved.append(b);
    }
  }
  show(S.boot.files);
  request('files').then(files=>{S.boot.files=files;show(files);}).catch(e=>toast(e.message,true));
}
function projectTitle(){
  $('projectName').textContent=S.doc.title;
  document.title=S.doc.title+' — 4K Demo Studio';
  S.dirty=S.current!==S.saved;
  $('dirty').textContent=S.dirty?'•':'';
  $('dirty').title=S.dirty?'Есть несохранённые изменения':'Нет изменений';
  $('undo').disabled=!S.past.length;
  $('redo').disabled=!S.future.length;
}
let saving=false;
async function save(as=false) {
  if(saving)return;
  if(as) {
    const name=await ask('Имя копии','Сохранить копию',S.doc.title+' · 02',100);
    if(!name?.trim())return;
    S.doc.title=name.trim().slice(0,100);commit('name');
  }
  const snapshot=S.current, history=S.past;
  saving=true;
  try {
    const r=await request('save',{doc:JSON.parse(snapshot),saveId:as?null:S.saveId});
    S.boot.files=r.files;
    if(history===S.past){
      S.saved=snapshot;S.saveId=r.id;projectTitle();
      if(modal.open && modal.classList.contains('library'))close();
    }
    toast('Сохранено · '+r.id+'.4k.json');
  }catch(e){error('Не удалось сохранить',e.message);}
  finally{saving=false;}
}
const json=value=>JSON.stringify(value,null,2)+'\n';
function files(){
  pop($('files'),[
    ['Сохранить копию','copy',()=>save(true)],
    ['Открыть файл проекта','folder',importDoc],
    ['Скачать проект .4k.json','build',downloadProject],
    null,
    ['Импорт дорожки','upload',()=>pick(S.track==='graphics'?'.json,.frag':'.json',importTrack)],
    [S.track==='effects'?'Стек эффектов':'Дорожка с панелями','layer',()=>exportText(json(trackFile(S.doc,S.track)),S.track+'.track.json')],
    ['Экспорт дорожки','doc',()=>exportText(json(S.doc[S.track]??[]),S.track+'.json')],
    null,
    ['Сохранить кадр PNG','camera',()=>emit('capture'),!!S.ready&&!S.pending&&!S.renderError],
    ['Скачать звук WAV','wave',()=>download('wav/'+S.ready.id,S.engine+'.wav'),!!S.ready&&!S.pending]
  ]);
}
async function codeEditor(initial) {
  emit('stop');
  const kind=S.engine,track=S.track;
  const template=await request('source/'+kind);
  if(kind!==S.engine)return;
  let draft=copy(S.doc),active='',before='',baseline=JSON.stringify(draft);
  const items={json:'Проект · JSON',track:(track==='effects'?'Эффекты':tracks[track][0])+' · JSON',panels:'Панели'};
  items.shader='scene.frag';
  for(const k in template)items[k]=k;
  const box=dialog('Редактор исходников','editor');
  const pane=el('nav','codeList scroll'),editor=el('div','editorMain');
  const names={};
  pane.append(el('h2','','Данные'));
  for(const [name,label] of Object.entries(items)){
    if(name===Object.keys(template)[0])pane.append(el('h2','','Шаблоны'));
    const b=button(label,()=>{if(flush())load(name);},name in template || name==='shader'?'code':'doc');
    names[name]=b;pane.append(b);
  }
  const text=el('textarea','sourceText');text.spellcheck=false;text.wrap='off';
  text.autocapitalize='off';text.autocomplete='off';text.setAttribute('aria-label','Текст исходника');
  const lines=el('pre','numbers');lines.setAttribute('aria-hidden','true');
  const area=el('div','sourceArea');area.append(lines,text);
  const where=el('small','mono'),summary=el('span','tip flex');
  const reset=button('Исходный',async()=>{
    if(!await ask('Отменить правки файла? Для нативного исходника будет восстановлен встроенный шаблон.','Восстановить'))return;
    if(active==='json')draft=copy(S.doc);
    else if(active==='track')draft[track]=copy(S.doc[track]);
    else if(active==='panels')draft[active]=copy(S.doc[active]);
    else if(active==='shader')draft.graphics.shader=S.doc.graphics.shader;
    else if(draft.source){delete draft.source[active];trim();}
    load(active);
  },'reset');
  const loadFile=button('',()=>pick('.json,.frag,.c,.h',t=>{text.value=t;update();}),'upload','Открыть текст из файла');
  const downloadFile=button('',()=>exportText(text.value,active==='json'?kind+'.4k.json':active==='track'?track+'.json':active==='panels'?active+'.json':items[active]),'build','Скачать файл');
  const promote=button('Ползунок',expose,'plus','Вынести выделенное число на ползунок','plain');
  const material=choice('Вставить из материалов',[],'',async v=>{
    if(!v)return;
    const item=S.materials[Number(v)];
    material.value='';
    if(text.value!==before&&!await ask('Заменить текущий текст файла? Несохранённые правки этого файла пропадут.','Заменить'))return;
    text.value=item.text;text.focus();text.setSelectionRange(0,0);text.scrollTop=0;update();
  });
  const tools=row(summary,where,material,promote,loadFile,downloadFile,reset);tools.classList.add('codeTop');
  const message=el('pre','diagnostic');message.hidden=true;
  const trust=button('Разрешить код и запустить',()=>apply(true),'play','','plain');
  const applyButton=button('Применить',()=>apply(false),'check','','hot');
  const footer=row(el('span','tip flex','Tab · отступ     ⌘/Ctrl Enter · применить'),trust,applyButton);
  footer.classList.add('codeBottom');
  const warn=el('p','trustNotice');
  warn.textContent='Шаблоны C выполняются с вашими правами. Проверьте все отмеченные файлы перед запуском. Без разрешения код сохранится, но не запустится.';
  editor.append(tools,area,message,warn,footer);
  box.append(pane,editor);
  function expose(){
    const from=text.selectionStart,to=text.selectionEnd;
    if(from===to)return report('Выделите число в исходнике, затем нажмите «Ползунок».');
    const sub=el('dialog','expose'),body=el('div','dialogBody');
    let dest=active==='shader'||track==='effects'?'graphics':track,key=newKey(draft,dest),caption='Мой параметр',title='Мои настройки';
    const code=entry('Ключ',key,v=>key=v,'text',48);
    const label=entry('Название параметра',caption,v=>caption=v);
    const groupName=entry('Новая группа',title,v=>title=v);
    const names=choice('Группа',[],'',v=>groupName.hidden=v!=='new');
    function list(){
      names.replaceChildren(...draft.panels[dest].map((g,i)=>new Option(g.title,i)),new Option('Новая группа','new'));
      groupName.hidden=names.value!=='new';
    }
    const destination=choice('Дорожка параметра',Object.entries(tracks).map(([k,[v]])=>[k,v]),dest,v=>{
      dest=v;key=newKey(draft,dest);code.lastElementChild.value=key;list();
    });
    const note=el('p','panelError');
    const ok=button('Создать ползунок',()=>{
      try{
        if(!caption.trim()||!key.trim()||(!groupName.hidden&&!title.trim()))throw Error('Заполните названия и ключ.');
        const doc=copy(draft),groups=doc.panels[dest];
        if(names.value==='new')groups.push({title:title.trim(),controls:[]});
        const g=names.value==='new'?groups.at(-1):groups[+names.value];
        const source=promoteLiteral(doc,dest,g,text.value,from,to,key.trim(),caption.trim());
        draft=doc;
        const end=source.length-(text.value.length-to);
        text.value=source;text.setSelectionRange(from,end);
        sub.close();update();text.focus();
        report('Новый параметр «'+caption.trim()+'» добавлен в «'+tracks[dest][0]+'». Проверьте код и примените изменения.');
      }catch(e){note.textContent=e.message;}
    },'check','','hot');
    list();
    body.append(el('h3','','Число → ползунок'),el('p','tip','Значение · '+text.value.slice(from,Math.min(from+45,to))),
      row(destination,names),groupName,label,code,note,row(spacer(),button('Отмена',()=>sub.close()),ok));
    sub.append(body);document.body.append(sub);sub.onclose=()=>sub.remove();sub.showModal();label.lastElementChild.select();
  }
  function trim(){if(draft.source&&!Object.keys(draft.source).length)delete draft.source;}
  function changes(){return text.value!==before || JSON.stringify(draft)!==baseline;}
  function report(msg){
    message.textContent=msg;message.hidden=!msg;
  }
  function mark(){
    const dirty=text.value!==before;
    const native=Object.keys(draft.source||{}).length>0 || (Object.hasOwn(template,active)&&dirty);
    for(const key in names){
      const changed=!!draft.source?.[key] || (key===active && dirty);
      names[key].classList.toggle('changed',changed);
      names[key].classList.toggle('on',key===active);
    }
    warn.hidden=trust.hidden=!native;
    applyButton.textContent=native?'Применить без запуска':'Применить';
  }
  function cursor(){
    const head=text.value.slice(0,text.selectionStart).split('\n');
    where.textContent=head.length+' : '+(head[head.length-1].length+1);
  }
  function update(){
    const n=text.value.split('\n').length;
    if(lines.dataset.count!==String(n)){
      lines.textContent=Array.from({length:n},(_,i)=>i+1).join('\n');lines.dataset.count=n;
    }
    lines.scrollTop=text.scrollTop;cursor();mark();report('');
  }
  function load(name){
    active=Object.hasOwn(items,name)?name:'json';
    const type=active==='shader'?'frag':'';
    material.replaceChildren(new Option('Из материалов…',''));
    S.materials.forEach((f,i)=>{if(type && f.type===type)material.add(new Option(f.name,i));});
    material.hidden=material.options.length<=1;
    promote.hidden=active!=='shader' && !Object.hasOwn(template,active);
    summary.textContent=items[active];
    if(active==='json')before=json(draft);
    else if(active==='track')before=json(draft[track]??[]);
    else if(active==='panels')before=json(draft[active]);
    else if(active==='shader')before=draft.graphics.shader;
    else before=draft.source?.[active]??template[active];
    text.value=before;text.setSelectionRange(0,0);
    text.focus({preventScroll:true});text.scrollTop=text.scrollLeft=0;update();
    if(S.renderError)report(S.renderError);
  }
  function flush() {
    if(text.value===before)return true;
    try{
      if(active==='json'){
        const doc=JSON.parse(text.value);
        if(doc?.engine!==kind || !doc.graphics || typeof doc.graphics!=='object' ||
          (doc.source && typeof doc.source!=='object'))throw new Error('Используйте «Открыть» для проекта другого движка.');
        draft=upgrade(doc,S.boot.examples);
      }else if(active==='track')draft[track]=JSON.parse(text.value);
      else if(active==='panels')draft[active]=JSON.parse(text.value);
      else if(active==='shader')draft.graphics.shader=text.value;
      else {
        draft.source ||= {};
        if(text.value===template[active])delete draft.source[active];
        else draft.source[active]=text.value;
        trim();
      }
      before=text.value;mark();return true;
    }catch(e){report(e.message);return false;}
  }
  async function apply(permit){
    if(!flush())return;
    applyButton.disabled=trust.disabled=true;
    try{
      const snapshot=JSON.stringify(draft);
      const info=await request('check',{doc:draft});
      if(!modal.open || !text.isConnected || snapshot!==JSON.stringify(draft) || text.value!==before)return;
      if(permit && info.native && !await ask('Запустить изменённые файлы '+Object.keys(draft.source).join(', ')+'? Код будет собран и выполнен на этом компьютере.','Разрешить и запустить'))return;
      S.trust=permit?info.native:'';
      S.doc=draft;S.key=-1;
      close();
      if(S.current!==JSON.stringify(S.doc))commit('code');
      else {S.gen++;emit('changed','trust');}
      if(info.native&&!permit)toast('Код сохранён в проекте. Запуск отключён.');
    }catch(e){report(e.message);}
    finally{applyButton.disabled=trust.disabled=false;}
  }
  guardClose(modal,changes,'Закрыть редактор и отбросить неприменённые правки?');
  text.oninput=update;text.onscroll=()=>lines.scrollTop=text.scrollTop;
  text.onclick=text.onkeyup=cursor;
  text.onkeydown=e=>{
    if(e.key==='Tab'){e.preventDefault();text.setRangeText('    ',text.selectionStart,text.selectionEnd,'end');update();}
    if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();apply(false);}
  };
  load(initial||Object.keys(draft.source||{})[0]||'shader');
}

let building=false, lastError='';
const colors=['#ff895d','#efb373','#8ab6fb','#ac97e8','#5cb6a6','#e495ad','#99a8bd','#b59877','#79bada','#9fc38c','#b9a2c9','#958a86','#c3c4cc'];
function meter(){
  const fresh=S.built?.snapshot===S.current;
  const measured=!fresh&&S.fxReport?.snapshot===S.current?S.fxReport.data:null;
  const size=measured?.size??S.built?.result.size??S.ref.size;
  $('meterName').textContent=measured?(S.fxReport.published?'Замер примера':'Замер эффектов'):
    S.built?(fresh?'Последняя сборка':'Сборка до правок'):'Эталонный EXE';
  $('meterText').replaceChildren(el('b',size>4096?'bad':'',size),el('span','',' / 4096 Б'));
  $('meterFill').style.width=Math.min(100,100*size/4096)+'%';
  $('meterFill').style.background=size>4096?'var(--err)':'var(--accent)';
}
function resultView(){
  const {result:r,snapshot}=S.built;
  const b=dialog('Сборка Windows · x86','report');
  if(snapshot!==S.current)b.append(el('p','warn','Проект изменился после сборки. Файлы ниже относятся к предыдущей версии.'));
  const stat=el('div','sizeResult');
  stat.append(el('b',r.within?'':'bad',r.size),el('span','mono faint','/ 4096 Б'),spacer(),
    el('span',r.within?'ok':'bad',r.free<0?'Перебор '+(-r.free)+' Б':r.free?'Свободно '+r.free+' Б':'Ровно 4 КиБ'));
  b.append(stat);
  if(r.optics)b.append(el('p','tip','Эффектов в EXE · '+r.optics.count+' · '+
    [r.optics.baked?'в шейдере сцены'+' · '+r.optics.baked:'',
      r.optics.passes?'проходов OpenGL · '+r.optics.passes:''].filter(Boolean).join(' + ')));
  const stack=el('div','stack');
  for(const [i,x] of r.budget.entries()){
    const s=el('span');
    s.style.background=colors[i%colors.length];s.style.width=100*x.packed/r.size+'%';
    s.title=x.name+' · '+x.packed.toFixed(2)+' Б';stack.append(s);
  }
  b.append(stack);
  const line=row(icon(r.exact?'check':'doc'),el('span',r.exact?'ok':'',r.exact?'SHA-256 совпадает с релизом':'Собственная версия'),
    spacer(),el('small','mono','Crinkler · '+r.mode+' · '+r.seconds.toFixed(2)+' с'));
  b.append(line,el('div','digest mono',r.sha256));
  function link(label,file,cls=''){
    const a=el('a',cls,label);
    a.href='get/'+r.key+'/'+file;
    a.download=['report.html','build.zip','result.json','crinkler.log'].includes(file)?r.engine+'-'+file:file;
    return a;
  }
  b.append(row(link('Скачать '+r.file,r.file,'primaryLink'),link('Вся сборка ZIP','build.zip','plainLink'),spacer(),
    button('Пересобрать',()=>build(false),'refresh','','plain')));
  const table=el('div','reportRows');
  table.append(el('small','','Раздел'),el('small','','До, Б'),el('small','','После, Б'));
  for(const [i,x] of r.budget.entries()){
    const dot=el('i','dot');dot.style.background=colors[i%colors.length];
    table.append(row(dot,el('span','',x.name)),el('span','mono faint',x.raw||'—'),el('span','mono',x.packed.toFixed(2)));
  }
  b.append(table,el('p','tip','После сжатия вклад частей оценён по битам отчёта. Итог измерен по длине EXE.'),
    row(link('Отчёт HTML','report.html'),link('Журнал','crinkler.log'),link('JSON','result.json'),spacer(),
    button('План Crinkler',()=>build(true),'bars','Новый план самого линкера. Поиск может занять несколько минут','plain')));
  if(snapshot===S.current)b.append(button('Окно EXE · '+(windowTitle(S.doc)||'без заголовка'),()=>{close();titleDialog();},'pen','Сравнить размеры EXE с разными заголовками','plain wide'));
}
async function build(optimize=false,expectedHash=''){
  if(building)return toast('Crinkler уже работает');
  const snapshot=S.current;
  if(S.native && !S.trust){
    toast('Проверьте нативные исходники и разрешите запуск');emit('code');return;
  }
  const doc=JSON.parse(snapshot);
  const b=dialog('Сборка Windows · x86','waitBuild');
  const elapsed=el('span','mono','0 с');
  b.append(row(el('i','spinner'),el('h3','clip',doc.title),spacer(),elapsed),
    el('p','',optimize?'Crinkler ищет новый план сжатия. Это может занять несколько минут.':
       'Shader Minifier  →  Clang  →  llvm-dlltool  →  Crinkler 3.0b'));
  building=true;$('build').disabled=true;
  const start=performance.now();
  const id=setInterval(()=>elapsed.textContent=((performance.now()-start)/1000).toFixed(1)+' с',120);
  try{
    const r=await request('build',{doc,trust:S.trust,optimize});
    if(expectedHash && expectedHash!==r.sha256)
      throw Error('Повторная сборка отличается от замера. Проверьте конфигурацию инструментов. Вернуть прежний план можно через «Отменить».');
    if(doc.engine===S.engine){S.built={snapshot,result:r};meter();}
    if(b.isConnected && modal.open)resultView();
    else toast('Готово · '+r.file+' · '+r.size+' Б');
  }catch(e){
    lastError=e.message;
    if(b.isConnected && modal.open)error('Ошибка сборки',lastError);else toast('Сборка завершилась ошибкой',true);
  }finally{clearInterval(id);building=false;$('build').disabled=false;}
}
async function tools() {
  const box=dialog('Инструменты сборки','toolList');
  const list=await request('tools');
  for(const item of list) {
    const entry=el('div');
    entry.append(row(icon(item.ok?'check':'close'),el('h4',item.ok?'ok':'bad',item.name),spacer(),
      el('small','clip',item.ok?item.version:'Не найден')),el('p','mono',item.path||'Задайте путь в tools/local.json'));
    box.append(entry);
  }
  box.append(el('p','tip','Эталонные сборки проверены с LLVM 23.1.6. На macOS и Linux для Crinkler нужен Wine, для Shader Minifier нужен Mono. Окно редактора работает локально.'));
}
function help() {
  const box=dialog('4K Demo Studio · '+S.boot.version,'help');
  box.append(el('p','','Откройте The Night River или создайте пустой проект. В разделе «Графика» можно править шейдер scene.frag и параметры сцены.'));
  box.append(el('p','','Колесо меняет масштаб кадра. Перетащите его, чтобы рассмотреть детали. Двойной щелчок сбрасывает масштаб.'));
  box.append(el('p','','В «Камере» добавьте ключ и задайте позицию, угол и фокус. Ключи можно двигать на верхней дорожке. В «Эффектах» включите анимацию параметра и добавьте ключи на второй дорожке.'));
  box.append(el('p','','В редакторе синтезатора выделите фрагмент на волне и сравните исходный звук с правками. Частота монтажа и громкость монитора не меняют EXE.'));
  const shortcuts=[
    ['Игра / пауза','Пробел'],['Кадр назад / вперёд','←   →'],['На 10 кадров','Shift + ← / →'],['Начало / последний кадр','Home / End'],
    ['Перейти к маркеру','[   ]'],['С точностью до 1 мс','Alt + шкала'],['Ключ камеры или эффекта','K'],
    ['Развернуть монитор','F'],['Повтор / без звука','L  /  M'],['Удалить ключ','Delete'],['Дублировать эффект','⌘ / Ctrl D'],
    ['Открыть / сохранить','⌘ / Ctrl O / S'],['Отмена / повтор','⌘ / Ctrl Z / ⇧ Z'],['Исходники','⌘ / Ctrl E'],
    ['Пересчитать сцену','⌘ / Ctrl Enter'],['Собрать Windows EXE','⌘ / Ctrl B']
  ];
  for(const [label,key] of shortcuts)box.append(row(el('span','',label),spacer(),el('kbd','',key)));
}
export function initDialogs(){
  let generation=0;
  on('opened',async()=>{
    const current=++generation;
    try{
      const files=await request('materials/'+S.engine);
      if(current!==generation)return;
      S.materials=files;
      if(files.length)emit('materials');
    }catch(e){if(current===generation)toast('Материалы · '+e.message,true);}
  });
  $('newProject').onclick=newProject;
  $('panels').onclick=()=>panelEditor(dialog);
  on('panels',index=>panelEditor(dialog,index));
  on('synthEditor',()=>synthEditor(dialog));
  on('changed',()=>{projectTitle();meter();});
  on('fxPrice',meter);
  on('code',key=>codeEditor(key).catch(e=>error('Исходники',e.message)));
  on('diagnostics',msg=>lastError=msg);
  $('title').onclick=$('open').onclick=library;
  $('save').onclick=()=>save();
  $('files').onclick=files;
  $('editName').onclick=async()=>{
    const name=await ask('Название проекта','Переименовать',S.doc.title,100);
    if(!name?.trim())return;
    S.doc.title=name.trim().slice(0,100);commit('name');
  };
  $('help').onclick=help;
  $('tools').onclick=()=>tools().catch(e=>error('Инструменты',e.message));
  $('build').onclick=()=>build(false);
  $('budget').onclick=()=>S.built?resultView():build(false);
  $('code').onclick=()=>emit('code');
  $('sectionCode').onclick=()=>emit('code','track');
  $('status').onclick=()=>error('Диагностика',S.renderError||lastError||$('status').textContent);
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target) && !$('files').contains(e.target))menu.hidden=true;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.hidden=true;});
  window.addEventListener('beforeunload',event=>{if(S.dirty){event.preventDefault();event.returnValue=true;}});
}
