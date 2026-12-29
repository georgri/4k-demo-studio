import {$,S,el,button,copy,commit,emit,toast,request,clock,rangeFill,clamp,guardClose,requestClose,exportText,download,setIcon} from './common.js';
import {parsePCM,analysePCM,voices,listen,setPatch,region,fragment} from './mix.js';

const row=(...children)=>{const a=el('div','row');a.append(...children);return a;};
const flex=()=>el('span','flex');
const dB=v=>v?(20*Math.log10(v)).toFixed(1)+' дБ':'−∞ дБ';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function synthEditor(dialog){
  const box=dialog('Редактор синтезатора','studioSynth'),modal=$('modal');
  const doc=S.doc,engine=S.engine,original=copy(doc.synth),rules=S.schema.synth;
  const duration=S.duration,tracks=voices(doc),mutes=new Set(),solo=new Set();
  const live=()=>box.isConnected&&modal.open;
  const trusted=!S.native||!!S.trust;
  let draft=copy(original),side='B',record=null,repeat=true,timer,changed=0,inFlight=false;
  let focus=fragment(S.ms,duration);
  let ctx,bus,player,cursor,started=0,dead=false,resumeAt=null;
  const cache=new Map();
  const applied=()=>!eq(original,draft);
  const audition=()=>side==='A'?original:listen(draft,tracks,mutes,solo);
  guardClose(modal,applied,'Закрыть синтезатор и отбросить изменения тембра?');
  const note=el('div','mixStatus tip'),meter=el('div','mono mixMeter');
  note.setAttribute('role','status');
  const report=(message,bad=false)=>{note.textContent=message;note.title=message;note.classList.toggle('bad',bad);};
  const warn=e=>report(e.message||String(e),true);
  const wave=el('canvas','mixWave'),waveLine=el('div','mixNeedle');
  const view=el('div','mixView');view.append(wave,waveLine);
  wave.setAttribute('aria-label','Осциллограмма синтезатора');
  wave.title='Потяните рамку, чтобы выбрать фрагмент. Двойной щелчок выделит весь трек.';
  const info=el('span','mono',''),sample=el('span','tip');
  const a=button('А · Исходный',()=>compare('A'),null,'Послушать звук при открытии редактора'),
        b=button('Б · Правки',()=>compare('B'),null,'Послушать новые параметры');
  const both=row(a,b);both.classList.add('mixTabs');
  const recall=button('Тембр примера',()=>load(S.boot.examples[engine]),'synth','Загрузить настройки синтезатора из примера без изменения дорожки звука');
  recall.hidden=!S.boot.examples[engine];
  const revert=button('Сбросить',()=>load(doc),'reset','Вернуть все значения при открытии редактора');
  const picker=el('input');picker.type='file';picker.hidden=true;picker.accept='.json';
  picker.onchange=async()=>{
    const file=picker.files[0];picker.value='';if(!file)return;
    try{
      if(file.size>2*1024*1024)throw Error('Файл больше 2 МБ');
      const data=JSON.parse(await file.text());
      const synth=setPatch(doc,data);
      await request('check',{doc:{...doc,synth}});
      if(live())load({synth,engine});
    }catch(e){warn(e);}
  };
  const top=row(both,flex(),sample,recall,revert,picker,
    button('',()=>picker.click(),'upload','Импорт настроек синтезатора'),
    button('',()=>exportText(JSON.stringify({engine,synth:draft},null,2),engine+'.synth.json'),'save','Скачать настройки синтезатора'));
  top.classList.add('mixTop');
  const play=button('Слушать',toggle,'play','Воспроизвести выбранный фрагмент','plain mixPlay');
  const loop=button('',()=>{
    const at=player?head():null;
    repeat=!repeat;loop.classList.toggle('on',repeat);loop.setAttribute('aria-pressed',String(repeat));
    if(at!==null)start(at);
  },'loop','Повтор фрагмента','on');
  loop.setAttribute('aria-pressed','true');
  const peak=button('К пику',()=>{if(record)centre(record.stats.peakMs);},'wave');
  const all=button('Весь трек',()=>choose(0,duration));
  const now=button('К кадру',()=>choose(...fragment(S.ms,duration)),null,'4 секунды около текущего кадра');
  const saveWav=button('',()=>{
    if(record)download(new Blob([record.raw],{type:'audio/wav'}),engine+'-'+side.toLowerCase()+'.wav');
  },'build','Скачать прослушиваемый микс WAV');
  const volume=el('input');volume.type='range';volume.min=0;volume.max=100;
  volume.value=S.mute?0:$('volume').value;volume.className='mixVolume';volume.setAttribute('aria-label','Громкость редактора синтезатора');
  volume.oninput=()=>{rangeFill(volume);if(bus)bus.gain.setTargetAtTime(+volume.value/100,ctx.currentTime,.01);};
  volume.oninput();
  const transport=row(play,loop,info,now,peak,all,flex(),meter,volume,saveWav);
  transport.classList.add('mixTransport');
  const middle=el('div','mixMain'),bank=el('div','mixBank scroll'),grid=el('div','mixGrid scroll');
  middle.append(bank,grid);
  const apply=button('Применить',async()=>{
    if(!applied())return modal.close();
    const snapshot=JSON.stringify(draft);
    apply.disabled=true;
    try{
      await request('check',{doc:{...doc,synth:draft}});
      if(!live()||snapshot!==JSON.stringify(draft)||S.doc!==doc)return;
      stop();doc.synth=copy(draft);modal.close();commit('synth');emit('select');
      toast('Синтезатор обновлён');
    }catch(e){warn(e);}
    finally{apply.disabled=false;}
  },'check','','hot');
  const bottom=row(note,flex(),button('Отмена',()=>requestClose(modal)),apply);bottom.classList.add('mixBottom');
  box.append(top,view,transport,middle,bottom);
  const resize=new ResizeObserver(()=>paint());resize.observe(view);
  modal.addEventListener('close',()=>{
    dead=true;clearTimeout(timer);resize.disconnect();stop();cache.clear();ctx?.close().catch(()=>{});
  },{once:true});
  modal.addEventListener('keydown',shortcuts);
  modal.addEventListener('close',()=>modal.removeEventListener('keydown',shortcuts),{once:true});
  function shortcuts(e){
    if(e.code==='Space'&&!e.repeat&&!e.target.matches('button,input,select,textarea')&&!play.disabled){
      e.preventDefault();toggle();
    }
  }
  function stop(){
    resumeAt=null;
    cancelAnimationFrame(cursor);waveLine.hidden=true;
    if(player){
      player.onended=null;
      try{player.stop();}catch{}
      player.disconnect();player=null;
    }
    play.disabled=!record;play.title='Слушать';setIcon(play,'play');play.append(el('span','','Слушать'));
  }
  function showStop(){
    play.disabled=false;play.title='Стоп';setIcon(play,'pause');play.append(el('span','','Стоп'));
  }
  async function toggle(){
    if(player||resumeAt!==null)return stop();
    if(!record)return;
    try{
      if(!+volume.value){report('Громкость прослушивания равна нулю. Поднимите её справа от осциллограммы.');return;}
      if(!ctx){
        ctx=new AudioContext();bus=ctx.createGain();bus.connect(ctx.destination);
        bus.gain.value=+volume.value/100;
      }
      await ctx.resume();
      if(live()&&record&&!player)start();
    }catch(e){warn(e);}
  }
  function head(){
    const at=(ctx.currentTime-started)*1000;
    return focus[0]+(repeat?Math.max(0,at)%(focus[1]-focus[0]):Math.min(at,focus[1]-focus[0]));
  }
  function start(point=focus[0]){
    stop();
    if(point>=focus[1]||point<focus[0])point=focus[0];
    const {rate,channels}=record.pcm;
    if(!record.buffer){
      record.buffer=ctx.createBuffer(channels.length,channels[0].length,rate);
      channels.forEach((c,i)=>record.buffer.copyToChannel(c,i));
    }
    player=ctx.createBufferSource();player.buffer=record.buffer;player.connect(bus);
    player.loop=repeat;player.loopStart=focus[0]/1000;player.loopEnd=focus[1]/1000;
    player.onended=stop;
    started=ctx.currentTime-(point-focus[0])/1000;
    if(repeat)player.start(0,point/1000);else player.start(0,point/1000,(focus[1]-point)/1000);
    showStop();
    const tick=()=>{
      if(!player)return;
      waveLine.hidden=false;waveLine.style.left=(100*head()/duration)+'%';
      cursor=requestAnimationFrame(tick);
    };
    tick();
  }
  function compare(next){
    side=next;schedule(0);
  }
  function centre(ms){
    const width=Math.min(duration,4000),left=clamp(ms-width/2,0,duration-width);
    choose(left,left+width);
  }
  function choose(left,right){
    stop();focus=region(left,right,duration);paint();
  }
  function point(e){
    const r=wave.getBoundingClientRect();
    return Math.round(clamp((e.clientX-r.left)/r.width,0,1)*duration);
  }
  let drag=null;
  wave.onpointerdown=e=>{
    if(e.button)return;
    wave.setPointerCapture(e.pointerId);stop();drag=point(e);
  };
  wave.onpointermove=e=>{if(drag!==null)choose(drag,point(e));};
  wave.onpointerup=e=>{
    if(drag===null)return;
    const last=point(e);
    if(Math.abs(last-drag)<120)choose(...fragment(last,duration));
    else choose(drag,last);
    drag=null;
  };
  wave.onpointercancel=()=>{drag=null;};
  wave.ondblclick=()=>choose(0,duration);
  function paint(){
    const dpr=window.devicePixelRatio||1,w=wave.width=Math.max(1,Math.round(view.clientWidth*dpr)),
          h=wave.height=Math.max(1,Math.round(view.clientHeight*dpr)),g=wave.getContext('2d');
    info.textContent=clock(focus[0])+' – '+clock(focus[1]);
    const l=w*focus[0]/duration,r=w*focus[1]/duration;
    g.fillStyle='#ff815524';g.fillRect(l,0,r-l,h);
    g.strokeStyle='#ffffff15';g.beginPath();g.font=(10*dpr)+'px monospace';g.fillStyle='#9b9ba7';
    for(let ms=0;ms<duration;ms+=duration>60000?10000:5000){
      const x=w*ms/duration;g.moveTo(x,0);g.lineTo(x,h);g.fillText(clock(ms,false),x+4*dpr,12*dpr);
    }
    g.stroke();
    if(record){
      const n=record.stats.series.length,section=(h-16*dpr)/n;
      record.stats.series.forEach((a,i)=>{
        const y=15*dpr+(i+.5)*section;
        g.fillStyle='#ffffff30';g.fillRect(0,y,w,1);
        g.fillStyle=side==='A'?'#86b4ff':'#ffaf86';
        for(let x=0;x<w;x++){
          const j=Math.floor(x/w*(a.length/2))*2;
          g.fillRect(x,y-a[j+1]*section*.46,1,(a[j+1]-a[j])*section*.46);
        }
      });
    }
    g.fillStyle='#ff8155';g.fillRect(l,0,dpr,h);g.fillRect(r-dpr,0,dpr,h);
  }
  function updateTabs(){
    for(const [which,tab] of [['A',a],['B',b]]){
      tab.classList.toggle('on',side===which);tab.setAttribute('aria-pressed',String(side===which));
    }
    revert.disabled=!applied()&&!mutes.size&&!solo.size;
  }
  function display(sound){
    record=sound;const {rate,channels}=record.pcm,{peak:mx,clips,rms}=record.stats;
    sample.textContent=(rate/1000).toLocaleString('ru')+' кГц · '+(channels.length===2?'стерео':'моно');
    meter.textContent='Пик '+dB(mx)+' · RMS '+dB(rms);
    meter.classList.toggle('bad',!!clips);
    meter.title=clips?'Отсчётов на границе диапазона PCM · '+clips:'Уровни относительно полной шкалы PCM';
    play.disabled=saveWav.disabled=false;peak.disabled=!mx;
    if(!mx)report('Тишина. Поднимите уровни или нажмите «Тембр примера». Проверьте ноты и время вступления.');
    else if(clips)report('Проверьте перегрузку. Отсчётов у предела PCM — '+clips+'.',true);
    else if(mutes.size||solo.size)report('M и S меняют только прослушивание. «Записать уровни» перенесёт их в параметры.');
    else report('Потяните по волне, чтобы зациклить фрагмент. А и Б сравнивают звук на том же участке.');
    paint();
    if(resumeAt!==null)start(resumeAt);
  }
  function schedule(delay=320){
    const at=player?head():resumeAt;
    ++changed;clearTimeout(timer);updateTabs();stop();resumeAt=at;
    const key=JSON.stringify(audition());
    if(cache.has(key)){display(cache.get(key));return;}
    record=null;play.disabled=saveWav.disabled=peak.disabled=true;paint();
    meter.textContent='';sample.textContent='';
    if(!trusted){stop();report('Для прослушивания изменённого кода откройте «Код» и подтвердите запуск.',true);return;}
    if(resumeAt!==null)showStop();
    report('Синтезирую PCM…');timer=setTimeout(()=>render(changed),delay);
  }
  async function render(token){
    if(inFlight||dead||!live()||record)return;
    inFlight=true;
    try{
      const payload=audition(),key=JSON.stringify(payload);
      const response=await request('audition',{doc:{...doc,synth:payload},trust:S.trust},true);
      if(!live()||dead)return;
      const raw=await response.arrayBuffer();
      if(!live()||dead)return;
      const pcm=parsePCM(raw),audio={raw,pcm,stats:analysePCM(pcm,2600)};
      cache.set(key,audio);
      // Always keep the reference mix for instantaneous A/B comparisons.
      while(cache.size>3)cache.delete([...cache.keys()].find(k=>k!==JSON.stringify(original)));
      if(token===changed)display(audio);
    }catch(e){if(token===changed&&live()){stop();warn(e);}}
    finally{
      inFlight=false;
      if(token!==changed&&live()&&!record&&!dead){clearTimeout(timer);render(changed);}
    }
  }
  function load(preset){
    try{
      draft=setPatch(doc,preset);side='B';mutes.clear();solo.clear();
      editBank();fields();schedule(0);
    }catch(e){warn(e);}
  }
  function editBank(){
    bank.replaceChildren();
    const gates=mutes.size||solo.size;
    const clear=button('Снять',()=>{mutes.clear();solo.clear();refresh();},null,'Снять приглушение и соло','subtle');
    clear.disabled=!gates;
    bank.append(row(el('h4','','Каналы'),flex(),clear));
    const refresh=()=>{side='B';editBank();schedule(0);};
    const gate=(label,idx,flags,tip)=>{
      const btn=button(label,()=>{
        if(flags.has(idx))flags.delete(idx);else flags.add(idx);
        refresh();
      },null,null,'gate '+(flags.has(idx)?'on':''));
      btn.title=tip+' · '+tracks[idx].label;btn.setAttribute('aria-label',btn.title);
      btn.setAttribute('aria-pressed',String(flags.has(idx)));return btn;
    };
    tracks.forEach(({label},i)=>{
      const name=el('span','clip flex',label);name.title=label;
      const line=row(name,gate('M',i,mutes,'Приглушить'),gate('S',i,solo,'Соло'));
      line.classList.add('mixPart');
      if(solo.size?!solo.has(i):mutes.has(i))name.classList.add('dim');
      bank.append(line);
    });
    const print=button('Записать уровни',()=>load({engine,synth:listen(draft,tracks,mutes,solo)}),'check',
      'Обнулить уровни неактивных каналов в правках','plain wide');
    print.disabled=!gates;
    bank.append(print,el('p','tip','M — приглушить. S — слушать отдельно. Соло имеет приоритет.'));
  }
  function field(key,index,voice){
    const rule=rules[key],label=rule.label||key;
    const lo=rule.min,hi=rule.max;
    const line=el('div','mixField');
    const name=el('span','mixCaption flex',label);
    if(rule.unit)name.append(el('small','',rule.unit));
    const number=el('input'),slider=el('input');
    const get=values=>index===undefined?values[key]:values[key][index];
    const title=(voice?voice+' · ':'')+label;
    number.type='number';slider.type='range';
    for(const e of [number,slider]){
      e.min=lo;e.max=hi;e.step=rule.step;e.value=get(draft);
      e.setAttribute('aria-label',title+(e===slider?' · ползунок':''));
    }
    number.step=rule.integer?1:'any';rangeFill(slider);
    name.title=title+(rule.unit?' · '+rule.unit:'')+' · synth.'+key+' · Двойной щелчок вернёт исходное значение';
    const set=value=>{
      if(!Number.isFinite(value)){number.value=get(draft);return;}
      const v=clamp(rule.integer?Math.round(value):value,lo,hi);
      number.value=slider.value=v;rangeFill(slider);
      if(v===get(draft))return;
      if(index===undefined)draft[key]=v;else draft[key][index]=v;
      side='B';schedule();
    };
    name.ondblclick=()=>set(get(original));
    slider.oninput=()=>set(slider.valueAsNumber);
    number.onchange=()=>set(number.valueAsNumber);
    number.onkeydown=e=>{if(e.key==='Enter')number.blur();};
    line.append(row(name,number),slider);return line;
  }
  function fields(){
    grid.replaceChildren();
    const shown=new Set();
    function block(title){
      const section=el('section','mixSection');
      section.append(el('h4','clip',title));grid.append(section);
      return section;
    }
    for(const group of doc.panels.synth){
      const keys=group.controls.map(c=>c.key).filter(k=>!shown.has(k));
      if(!keys.length)continue;
      const section=block(group.title);
      for(const key of keys){section.append(field(key));shown.add(key);}
    }
    const hidden=Object.keys(draft).filter(k=>!shown.has(k)&&rules[k]);
    if(hidden.length){
      const section=block('Другие параметры');
      for(const k of hidden)section.append(field(k));
    }
  }
  editBank();fields();schedule(0);
}
