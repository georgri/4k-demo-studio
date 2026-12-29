// Pure native-synth editing and metering functions, usable without Web Audio.
import {clamp,copy} from './model.js';

export function parsePCM(raw){
  if(!(raw instanceof ArrayBuffer)||raw.byteLength<46||raw.byteLength%2)
    throw new Error('В заголовке WAV ожидался PCM 16 бит');
  const view=new DataView(raw),samples=new Int16Array(raw,44);
  const rate=view.getUint32(24,true), n=view.getUint16(22,true);
  if(view.getUint32(0)!==0x52494646 || view.getUint32(8)!==0x57415645 ||
     view.getUint32(12)!==0x666d7420 || view.getUint32(36)!==0x64617461 ||
     ![1,2].includes(n) || !rate || samples.length%n || !samples.length ||
     view.getUint16(20,true)!==1 || view.getUint16(34,true)!==16 ||
     view.getUint32(40,true)!==samples.byteLength)throw new Error('В заголовке WAV ожидался PCM 16 бит');
  const channels=Array.from({length:n},()=>new Float32Array(samples.length/n));
  for(let i=0,k=0; i<channels[0].length;i++)for(let c=0;c<n;c++)channels[c][i]=samples[k++]/32768;
  return {channels,rate};
}

export function voices(doc){
  const panels=doc.panels.synth;
  const name=(key,otherwise)=>panels.flatMap(g=>g.controls).find(x=>x.key===key)?.label||otherwise;
  return ['traffic','train','impact'].map(key=>({label:name(key,key),gains:[[key]]}));
}

// M/S changes affect only a preview copy unless explicitly printed to the mix.
export function listen(synth,tracks,mutes,solo){
  const mix=copy(synth);
  tracks.forEach(({gains},i)=>{
    if(solo.size?solo.has(i):!mutes.has(i))return;
    for(const [key,index] of gains){
      if(index===undefined)mix[key]=0;
      else mix[key][index]=0;
    }
  });
  return mix;
}

export function setPatch(doc,preset){
  if(preset?.engine!==doc.engine || !preset.synth || preset.synth.constructor!==Object)
    throw Error('Нужны настройки синтезатора того же движка');
  const mix=copy(doc.synth);
  for(const [key,v] of Object.entries(preset.synth)){
    if(!Object.hasOwn(mix,key))throw Error('Неизвестный параметр · '+key);
    const prev=mix[key];
    if(Array.isArray(prev)?(!Array.isArray(v)||v.length!==prev.length||!v.every(Number.isFinite)):!Number.isFinite(v))
      throw Error('Проверьте значение · '+key);
    mix[key]=copy(v);
  }
  return mix;
}

export function region(start,stop,duration){
  const min=Math.min(duration,80);
  const a=clamp(Math.round(Math.min(start,stop)),0,duration-min);
  return [a,clamp(Math.round(Math.max(start,stop)),a+min,duration)];
}
export function fragment(ms,duration){
  const width=Math.min(duration,4000),left=clamp(ms,0,duration-width);
  return region(left,left+width,duration);
}

export function analysePCM(sound,columns=1600){
  const {channels,rate}=sound,n=channels[0].length;
  let peak=0,peakSample=0,clips=0,energy=0;
  columns=Math.max(1,Math.min(n,Math.floor(columns)));
  const series=channels.map(channel=>{
    const data=new Float32Array(2*columns);
    for(let i=0;i<columns;i++){
      const end=Math.floor((i+1)*n/columns);
      let lo=0,hi=0;
      for(let j=Math.floor(i*n/columns);j<end;j++){
        const s=channel[j];
        if(s<lo)lo=s;
        if(s>hi)hi=s;
        const a=Math.abs(s);
        if(peak<a){peak=a;peakSample=j;}
        if(a>=32767/32768)clips++;
        energy+=s*s;
      }
      data[i*2]=lo;data[i*2+1]=hi;
    }
    return data;
  });
  return {series,peak,clips,peakMs:Math.round(1000*peakSample/rate),rms:Math.sqrt(energy/n/channels.length)};
}
