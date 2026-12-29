// Optical clips are ordinary JSON. Playback depends only on project time,
// including the first frame after seeking and reverse single-frame steps.
export function valueAt(doc,layer,name,schema,ms){
  const wave=layer.osc?.[name];
  if(wave){
    const period=wave.period;
    const t=.5-.5*Math.cos(2*Math.PI*(ms/period+wave.phase*.01));
    return wave.from+(wave.to-wave.from)*t;
  }
  const keys=layer.keys?.[name];
  if(!keys?.length)return layer.params?.[name]??schema.params[name].default;
  if(ms<=keys[0].ms)return keys[0].value;
  for(let i=1;i<keys.length;i++){
    const p=keys[i-1],q=keys[i];
    if(ms>=q.ms)continue;
    if(layer.ease==='step')return p.value;
    let u=(ms-p.ms)/(q.ms-p.ms);
    if(!layer.ease||layer.ease==='smooth')u*=u*(3-2*u);
    return p.value+(q.value-p.value)*u;
  }
  return keys.at(-1).value;
}

export function shown(layer){
  if(layer.enabled===false)return false;
  if(layer.type==='rack')return true;
  const wave=layer.osc?.amount;
  if(wave)return !!(wave.from||wave.to);
  if(layer.keys?.amount)return layer.keys.amount.some(p=>p.value);
  return layer.params?.amount!==0;
}
export const postLayers=(doc,baked=0)=>(doc.effects||[]).filter(shown).slice(baked);
export function delayTime(doc,lib,ms,baked=0){
  const echo=postLayers(doc,baked).find(layer=>layer.type==='echo');
  if(!echo)return null;
  const delay=echo.mini?160:Math.round(valueAt(doc,echo,'delay',lib.echo,ms));
  return Math.max(0,ms-delay);
}
export function setValue(layer,name,ms,value){
  if(layer.osc?.[name]){
    layer.osc[name].to=value;
    return;
  }
  if(!layer.keys?.[name]){
    (layer.params??={})[name]=value;
    return;
  }
  putKey(layer,name,ms,value);
}
export function putKey(layer,name,ms,value){
  const keys=((layer.keys??={})[name]??=[]);
  const old=keys.find(p=>p.ms===ms);
  if(old){old.value=value;return true;}
  if(keys.length>=128)return false;
  keys.push({ms,value});keys.sort((a,b)=>a.ms-b.ms);
  return true;
}
export function dropChannel(layer,mode,name){
  if(!layer[mode])return;
  delete layer[mode][name];
  if(!Object.keys(layer[mode]).length)delete layer[mode];
}
export function snapValue(value,schema){
  const n=Math.round(Math.max(schema.min,Math.min(schema.max,value))/schema.step)*schema.step;
  return +n.toFixed(5);
}
export function shiftKey(keys,i,ms,duration){
  const target=keys[i];if(!target)return;
  const lo=i?keys[i-1].ms+1:0,hi=i<keys.length-1?keys[i+1].ms-1:duration-1;
  target.ms=Math.max(lo,Math.min(hi,Math.round(ms)));
  return target.ms;
}

export function isMini(doc,layer,lib){return !!layer?.mini;}
export function changeMode(doc,lib,mini,layer=null){
  for(const item of layer?[layer]:doc.effects||[]){
    if(mini)item.mini=true;else delete item.mini;
  }
}
export function needsPost(doc,lib){
  if(!doc.effects?.some(shown))return false;
  if(Object.keys(doc.source||{}).length)return true;
  return doc.effects.some(f=>shown(f)&&!isMini(doc,f,lib));
}
export function variant(doc,layer,lib){
  const entry=lib[layer.type];
  return isMini(doc,layer,lib)?{...entry,...entry.mini,name:entry.name}:entry;
}
