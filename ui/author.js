// Document edits shared by the inspector, the source editor and track import.
// No DOM access, code evaluation or generated JavaScript.
import {copy} from './model.js';
export const trackKeys=['graphics','camera','motion','music','synth'];
export const binding=(track,key)=>'{{'+track+'.'+key+'}}';
export const fieldsFor=(doc,track)=>doc.panels[track].flatMap(g=>g.controls);

export function upgrade(doc,library){
  // /1 before panels. Do not copy any art or replace the author's numbers.
  if(!doc.panels&&!library[doc.engine])throw Error('Для старого проекта без панелей нужна библиотека примеров.');
  if(!doc.panels)doc.panels=copy(library[doc.engine].panels);
  if(!doc.labels && library[doc.engine]?.labels)doc.labels=copy(library[doc.engine].labels);
  return doc;
}

export function startProject(templates,kind,title,empty=false){
  if(!Object.hasOwn(templates,kind))throw Error('Выберите движок');
  const doc=copy(templates[kind]);
  doc.title=title.trim();
  if(!doc.title || doc.title.length>100)throw Error('Введите название проекта до 100 символов');
  if(empty)for(const track of trackKeys)doc.panels[track]=[];
  return doc;
}

export function schemaFor(doc,limits){
  return Object.fromEntries(trackKeys.map(track=>{
    const rules=Object.fromEntries(Object.entries(limits[track]).map(([k,v])=>[k,{...v,label:k,integer:v.step>=1}]));
    for(const spec of fieldsFor(doc,track)){
      const hard=limits[track][spec.key];
      rules[spec.key]={...hard,...spec,integer:hard?hard.step>=1:spec.type==='int'};
    }
    return [track,rules];
  }));
}

export function resetControls(doc,track){
  for(const f of fieldsFor(doc,track))doc[track][f.key]=copy(f.default);
}
export function captureDefaults(doc){
  for(const track of trackKeys)
    for(const f of fieldsFor(doc,track))f.default=copy(doc[track][f.key]);
}

export function newKey(doc,track){
  for(let n=1;;n++){
    const key='value'+n;
    if(!Object.hasOwn(doc[track],key))return key;
  }
}
function guardKey(doc,track,key){
  if(!/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(key)||key in Object.prototype||
     ['prototype','keys','shader'].includes(key))
    throw Error('Ключ должен начинаться с латинской буквы. Допустимы цифры и знак _');
  if(Object.hasOwn(doc[track],key))throw Error(track+'.'+key+' уже есть в этом проекте');
}
export function attachParam(doc,track,group,spec){
  guardKey(doc,track,spec.key);
  if(!group || !doc.panels[track].includes(group))throw Error('Выберите группу');
  doc[track][spec.key]=spec.default;
  group.controls.push(spec);
}
function sourceFiles(doc){
  return [...Object.values(doc.source||{}),doc.graphics.shader||''];
}
export function usage(doc,track,key){
  const token=binding(track,key);
  return sourceFiles(doc).reduce((sum,text)=>sum+text.split(token).length-1,0);
}
export function renameParam(doc,track,spec,key){
  if(key===spec.key)return;
  if(!spec.type)throw Error('Ключ штатного параметра задаёт движок');
  guardKey(doc,track,key);
  const a=binding(track,spec.key),b=binding(track,key);
  if(doc.graphics.shader)doc.graphics.shader=doc.graphics.shader.replaceAll(a,b);
  for(const k in doc.source)doc.source[k]=doc.source[k].replaceAll(a,b);
  doc[track][key]=doc[track][spec.key];
  delete doc[track][spec.key];spec.key=key;
}
export function removeParam(doc,track,group,spec){
  if(spec.type){
    if(usage(doc,track,spec.key))throw Error('Сначала замените '+binding(track,spec.key)+' в исходниках числом.');
    delete doc[track][spec.key];
  }
  group.controls.splice(group.controls.indexOf(spec),1);
}
export function addNative(doc,track,group,builtin){
  const old=doc.panels[track].find(g=>g.controls.some(c=>c.key===builtin.key));
  let spec;
  if(old)spec=old.controls.splice(old.controls.findIndex(c=>c.key===builtin.key),1)[0];
  else spec=copy(builtin);
  group.controls.push(spec);
  return spec;
}
export function promoteLiteral(doc,track,group,source,begin,end,key,label){
  const literal=source.slice(begin,end);
  if(!/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(literal) ||
    /[\w.]/.test(source[begin-1]||'') || /[\w.]/.test(source[end]||''))
    throw Error('Выделите одно число целиком, без пробелов и суффиксов');
  const v=Number(literal),int=/^-?\d+$/.test(literal);
  if(!Number.isFinite(v)||Math.abs(v)>2147483647)throw Error('Число вне допустимого диапазона');
  const delta=Math.min(2147483647,Math.max(1,Math.abs(v)*2));
  const spec={key,label,min:v<0?-delta:0,max:delta,default:v,
              step:int?1:Math.max(1e-12,10**(Math.floor(Math.log10(Math.abs(v)||1))-2)),type:int?'int':'float'};
  attachParam(doc,track,group,spec);
  return source.slice(0,begin)+binding(track,key)+source.slice(end);
}

export function trackFile(doc,track){
  if(track==='effects')return {format:'4k-demo-studio/track/1',engine:doc.engine,track,data:copy(doc.effects||[]),
  };
  const item={format:'4k-demo-studio/track/1',engine:doc.engine,track,data:copy(doc[track]),panels:copy(doc.panels[track])};
  const labelKey=track;
  if(doc.labels?.[labelKey])item.labels=copy(doc.labels[labelKey]);
  return item;
}
export function importPart(doc,track,part){
  if(part?.format==='4k-demo-studio/track/1'){
    if(part.engine!==doc.engine||part.track!==track)throw Error('Не совпадает дорожка или движок');
    if(track==='effects'){
      doc.effects=copy(part.data);
      return;
    }
    doc.panels[track]=copy(part.panels);
    doc[track]=copy(part.data);
    if(doc.labels && part.labels)doc.labels[track]=copy(part.labels);
  }else doc[track]=copy(part);
}
