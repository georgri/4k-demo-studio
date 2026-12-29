import {copy, clamp, clock, frameAt, frameMs, countFrames} from './model.js';
import {schemaFor,upgrade} from './author.js';
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => {
  const x = document.createElement(tag);
  if (cls) x.className = cls;
  if (text != null) x.textContent = text;
  return x;
};
const paths = {
  select:'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M3 11v2m18-2v2M11 3h2m-2 18h2M8 8l9 5-4 1-1 4z',
  chev:'m6 9 6 6 6-6', pen:'m4 16 12-12 4 4L8 20H4z M14 6l4 4',
  undo:'M9 5 3 11l6 6M4 11h10q6 0 6 7', redo:'m15 5 6 6-6 6m5-6H10q-6 0-6 7',
  folder:'M3 8V5h7l2 2h9v12H3z M3 10h18', save:'M4 4h13l3 3v13H4zM8 4v5h8V4M8 20v-7h8v7',
  code:'m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  build:'M12 2v13m-5-5 5 5 5-5M4 14v6h16v-6',
  plus:'M5 12h14M12 5v14', minus:'M5 12h14', bars:'M4 19V9m5 10V4m6 15v-7m5 7V6',
  curve:'M3 18c8 0 6-12 18-12M3 16v4H1v-4h2M21 4v4h2V4zM5 7l4 3m6 4 4 3M5 7a1 1 0 1 0 .1 0m14 10a1 1 0 1 0 .1 0',
  refresh:'M20 6v5h-5m5 0a8 8 0 1 0-2 7', reset:'M4 6v5h5m-5 0a8 8 0 1 1 2 7',
  camera:'M3 7h5l2-3h4l2 3h5v12H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0z',
  expand:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5', fit:'M4 5v14M20 5v14M7 12h10M9 9l-3 3 3 3m6-6 3 3-3 3',
  loop:'M3 12V9q0-3 3-3h13l-3-3m0 6 3-3m2 6v3q0 3-3 3H5l3 3m0-6-3 3',
  prev:'M5 5v14M18 5 9 12l9 7z', next:'M19 5v14M6 5l9 7-9 7z',
  begin:'M4 5v14M20 5l-8 7 8 7zM12 5l-8 7 8 7z', end:'M20 5v14M4 5l8 7-8 7zM12 5l8 7-8 7z',
  play:'M7 4v16l13-8z', pause:'M6 5h4v14H6zM14 5h4v14h-4z',
  volume:'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 5q6 7 0 14',
  muted:'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
  prevcue:'M4 5v14M14 5l-6 7 6 7 6-7z', nextcue:'M20 5v14M10 5l-6 7 6 7 6-7z',
  key:'M12 3 3 12l9 9 9-9zM9 12h6m-3-3v6',
  video:'M3 6h12v12H3zM15 10l6-3v10l-6-3z',
  motion:'M2 14h4l6 6 8-8-8-8-6 6H2M7 6H4M7 18H4',
  wave:'M2 10v4m4-8v12m4-15v18m4-14v10m4-12v14m4-10v6',
  synth:'M3 7h3m4 0h11M3 17h11m4 0h3M8 4a3 3 0 1 0 .001 0M16 14a3 3 0 1 0 .001 0',
  settings:'M9 5 10 2h4l1 3 3 1 3 2-1 4 1 4-3 2-3 1-1 3h-4l-1-3-3-1-3-2 1-4-1-4 3-2zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3l-1 1v1m0 3v.1',
  layer:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  shape:'M4 4h16v16H4zM4 16l4-4 3 3 4-5 5 5M10 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  eye:'M2 12Q12-2 22 12 12 26 2 12zM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  off:'M3 3l18 18M4 9l-2 3q7 9 14 6M8 6q7-3 14 6l-2 3',
  trash:'M3 6h18M10 3h4M6 6l1 15h10l1-15M10 10v7m4-7v7',
  close:'M6 6l12 12m0-12L6 18', check:'m4 12 5 5L20 6',
  copy:'M9 9h12v12H9zM5 16H3V3h13v2', left:'m15 6-6 6 6 6', right:'m9 6 6 6-6 6',
  upload:'M4 15v5h16v-5M12 15V3m-5 5 5-5 5 5',
  doc:'M5 3h10l4 4v14H5zM9 12h6M9 16h6M14 3v5h5',
  optics:'M18 5v6M15 8h6M8 5a8 8 0 1 0 11 10M12 9l1.5 3.5L17 14l-3.5 1.5L12 19l-1.5-3.5L7 14l3.5-1.5z',
  color:'M12 3A9 9 0 1 0 9 20q3 1 2-2t4-3q7 0 6-6T12 3M7 11h.2M11 7h.2M16 9h.2',
  diamond:'M12 4 4 12l8 8 8-8z', note:'M8 18V6l12-3v12M8 18a3 2 0 1 1-6 0 3 2 0 1 1 6 0M20 15a3 2 0 1 1-6 0 3 2 0 1 1 6 0'
};
export function icon(name){
  const node = el('i');
  node.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(['play','pause'].includes(name)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[name]||'')+'"/></svg>';
  return node;
}
export function setIcon(b, name) {
  b.replaceChildren(icon(name));
  if (b.title) b.setAttribute('aria-label',b.title.split(' · ')[0]);
}
export function button(text, on, image, title, cls='') {
  const b = el('button',cls);
  if (image) {b.append(icon(image)); if (!text) b.dataset.icon=image;}
  if (text) b.append(el('span','clip',text));
  if (title) {b.title=title; if (!text) b.setAttribute('aria-label',title);}
  b.onclick = on;
  return b;
}
export function rangeFill(input) {
  input.style.setProperty('--v',(100*(+input.value - +input.min) / Math.max(1e-12,+input.max - +input.min))+'%');
}
export function download(url, name) {
  const anchor = el('a');
  const native = typeof url === 'string';
  anchor.href = native ? url : URL.createObjectURL(url);
  anchor.download = name;
  document.body.append(anchor);
  anchor.click(); anchor.remove();
  if (!native) setTimeout(()=>URL.revokeObjectURL(anchor.href),30000);
}
export const exportText = (text,name) => download(new Blob([text],{type:'text/plain;charset=utf-8'}),name);
export const downloadProject = () => exportText(JSON.stringify(S.doc,null,2)+'\n',S.engine+'.4k.json');
export async function request(url, body, raw=false) {
  const options=body ? {method:'POST',headers:{'Content-Type':'application/json','X-4K-Demo-Studio':'local'},body:JSON.stringify(body)} : {};
  let r;
  try {r=await fetch(url,options);}
  catch(e) {
    throw new Error('Нет связи с локальным редактором\n'+e.message);
  }
  if (!r.ok) {
    const data = await r.json().catch(()=>({}));
    if(r.status===403 || data.error==='Требуется локальная сессия редактора')
      throw new Error('Сессия редактора недоступна\n'+(data.error||'HTTP '+r.status));
    throw new Error(data.error||'Ошибка сервера · '+r.status);
  }
  return raw ? r : r.json();
}

const bus = new EventTarget();
export const on = (name,fn) => bus.addEventListener(name,e=>fn(e.detail));
export const emit = (name,detail) => bus.dispatchEvent(new CustomEvent(name,{detail}));
let toastTimer;
export function toast(text, error=false) {
  clearTimeout(toastTimer);
  const x = $('toast');
  x.textContent = text;
  x.classList.toggle('error',error);
  x.hidden = false;
  toastTimer = setTimeout(()=>x.hidden = true,error ? 6300 : 2800);
}
export function status(text, mode='') {
  $('status').textContent = text;
  $('status').title = text;
  $('lamp').className = mode;
}
export const tracks = {graphics:['Графика','shape'],camera:['Камера','video'],motion:['Анимация','motion'],music:['Музыка и звук','wave'],synth:['Синтезатор','synth']};
export const S = {
  fxIndex:0,fxParam:'amount',fxBypass:false,fxReport:null,
  boot:null, doc:null, saveId:null, saved:'', current:'', past:[], future:[], trust:'',
  track:'graphics', key:-1, panel:'', ms:0, fps:60,
  playing:false, loop:false, mute:false, zoom:1,
  ready:null, built:null, pending:false, dirty:false, gen:0, renderError:'', muted:new Map(),
  get engine(){return this.doc.engine;},
  get duration(){return this.boot.duration[this.engine];},
  get schema(){return schemaFor(this.doc,this.boot.schema[this.engine]);},
  get ref(){return this.boot.releases[this.engine];},
  get keys(){return this.doc.camera.keys;},
  get frames(){return countFrames(this.duration,this.fps);},
  get frame(){return frameAt(this.ms,this.fps);},
  get native(){return !!Object.keys(this.doc.source||{}).length;},
};
export function setTime(ms) {
  S.ms = clamp(Math.round(ms), 0, S.duration-1);
  emit('time');
}
export function seek(ms) {
  emit('stop');
  setTime(ms);
}
export const gotoFrame = frame => seek(frameMs(clamp(Math.round(frame),0,S.frames-1),S.fps));
export function setTrack(name) {
  if (S.track !== name) {
    S.track = name;
    S.panel = '';
    S.key = -1;
  }
  emit('select');
}
export function openDoc(doc, saveId=null) {
  emit('stop');
  S.doc = upgrade(copy(doc),S.boot.examples);
  S.saveId = saveId;
  S.current = S.saved = JSON.stringify(S.doc);
  S.past = []; S.future = []; S.trust = '';
  S.fxIndex=0;S.fxParam='amount';S.fxBypass=false;S.fxReport=null;
  S.track = S.doc.effects?.length?'effects':'graphics'; S.key=-1; S.panel='';
  S.materials=[]; S.asset=0; S.built=null; S.muted.clear();
  const start = 41000;
  S.ms = frameMs(Math.round(start * S.fps / 1000),S.fps);
  S.renderError = ''; S.ready = null; S.gen++;
  emit('opened'); emit('changed','open');
}
// The snapshot is taken before the first live input of a gesture. A drag
// commits once on release, so it only ever adds one action to undo.
export function commit(reason='edit') {
  const now = JSON.stringify(S.doc);
  if (now === S.current) {emit('live');return;}
  S.past.push(S.current);
  if (S.past.length>80) S.past.shift();
  S.current=now; S.future=[]; S.gen++;
  emit('changed',reason);
}
export function history(redo=false){
  const [from,to] = redo ? [S.future,S.past] : [S.past,S.future];
  if (!from.length) return;
  to.push(S.current); S.current=from.pop();
  S.doc=JSON.parse(S.current); S.gen++;
  S.muted.clear();
  S.key = clamp(S.key,-1,S.keys.length-1);
  emit('changed','history');
}
// Embedded browsers can disable prompt/confirm. Keep the parent dialog and
// its unsaved draft alive while asking a second, explicitly scoped question.
export function ask(label, accept, initial, limit=80) {
  if(document.querySelector('dialog.question[open]'))return Promise.resolve(null);
  return new Promise(resolve=>{
    const sub=el('dialog','question'),form=el('form','dialogBody');
    const title=el('h2','',label),controls=el('div','row');
    sub.setAttribute('aria-label',label);
    const cancel=button('Отмена',()=>sub.close()),ok=button(accept,null,null,null,'hot');
    cancel.type='button';ok.type='submit';
    const field=initial===undefined?null:el('input');
    form.append(title);
    if(field){
      field.type='text';field.value=String(initial).slice(0,limit);field.maxLength=limit;
      field.setAttribute('aria-label',label);field.autocomplete='off';
      field.oninput=()=>ok.disabled=!field.value.trim();
      field.oninput();form.append(field);
    }
    controls.append(el('span','flex'),cancel,ok);form.append(controls);sub.append(form);
    let result=null;
    form.onsubmit=e=>{
      e.preventDefault();
      if(field&&!field.value.trim())return;
      result=field?field.value.trim():true;sub.close();
    };
    sub.onclose=()=>{sub.remove();resolve(result);};
    document.body.append(sub);sub.showModal();
    if(field){field.focus();field.select();}else cancel.focus();
  });
}
export function guardClose(modal,dirty,label) {
  modal.oncancel=e=>{
    if(!dirty())return;
    e.preventDefault();
    ask(label,'Отбросить').then(ok=>{if(ok&&modal.open)modal.close();});
  };
}
export function requestClose(modal){
  if(modal.requestClose)modal.requestClose();
  else if(modal.dispatchEvent(new Event('cancel',{cancelable:true})))modal.close();
}
export function allowReplace() {
  return S.saved===S.current || ask('Открыть другой проект и потерять несохранённые правки?','Открыть');
}
export {copy,clamp,clock};
