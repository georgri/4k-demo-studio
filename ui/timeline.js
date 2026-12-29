import {$, S, clock, clamp, on, emit, commit, rangeFill, setTime, seek, setTrack} from './common.js';
import {scenes, frameAt, frameMs} from './model.js';
import {fxLane} from './optics.js';

const timeline = $('timelineCanvas'), bar = $('scrollbar'), head = $('playhead');
const ctx = timeline.getContext('2d');
const lanes = ['camera','motion','music'];
const layerKeys=()=>S.track==='effects'?fxLane()?.keys:null;
let w=0, h=0, scale=1, start=0, peaks=null, sorted=[], drag=null;
const span = () => S.duration/scale;
const xFor = t => (t-start)*w/span();
const tFor = x => Math.round(start+span()*x/w);
const localX = e => e.clientX-timeline.getBoundingClientRect().left;
const rowH = () => (h-24)/3;
const rulerStep = () => [25,50,100,200,250,500,1000,2000,5000,10000,15000,30000,60000].find(n=>w*n/span()>=76)||60000;
function scaleTo(z,pivot=clamp(xFor(S.ms),0,w)){
  const anchor = tFor(pivot);
  scale = 2**clamp(z,0,6);
  $('scale').value = Math.log2(scale);
  rangeFill($('scale'));
  scrollToMs(anchor - span()*pivot/w);
}
function scrollToMs(ms) {
  start=clamp(ms,0,S.duration-span());
  draw();
}
function headPos(){
  if(!w) return;
  let x=xFor(S.ms);
  if (!drag && (x<-.01 || x>w+.01)) {
    start=clamp(S.ms-span()*(S.playing?.12:.5),0,S.duration-span());
    draw();
    return;
  }
  head.style.left=clamp(x,0,w)+'px';
  head.hidden=x<-.1||x>w+.1;
}
function fill(x,y,width,height,color) {
  ctx.fillStyle = color;
  ctx.fillRect(x,y,width,height);
}
function draw(){
  if (!w || !h || !S.doc) return;
  const rows=scenes(S.doc,S.duration);
  const plane=layerKeys();
  const fx=fxLane();
  if(S.track==='effects')rows[1]=fx?.keys?.length?fx.keys.map(p=>[p.ms,String(p.value)+fx.unit]):[[0,fx?.title||'Эффекты']];
  sorted=[...new Set([0,...rows.flat().map(a=>a[0]),S.duration-1])].sort((a,b)=>a-b);
  ctx.clearRect(0,0,w,h);
  const step = rulerStep(), rh = rowH();
  ctx.font='10.5px ui-monospace,Menlo,Consolas,monospace';
  ctx.textBaseline='middle';
  for(let t=Math.floor(start/step)*step;t<start+span(); t+=step){
    const x=Math.round(xFor(t));
    ctx.fillStyle='#a5a7b0';
    ctx.fillText(clock(t,step<1000),x+6,10);
    for(let i=0;i<5;i++) fill(Math.round(xFor(t+step*i/5)),i?17:12,1,i?5:10,'#4e505a');
    fill(x,24,1,h-24,'#2b2c31');
  }
  const styles=[['#253550','#92b7ff','#b3ccf9'],['#332b43','#b79ae9','#dac3ff'],['#193533','#6ec5ad','#98decd']];
  ctx.font='500 11px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
  rows.forEach((events,row)=>{
    const y=24+row*rh;
    const [bg,ink,label]=styles[row];
    fill(0,y-1,w,1,'#2a2b31');
    if(lanes[row]===S.track)fill(0,y,w,rh-1,'#ffffff08');
    if(row===2){
      fill(1,y+2,w-2,rh-5,bg);
      if(peaks) {
        const px = t=>clamp(Math.floor(t*peaks.length/S.duration),0,peaks.length-1);
        for(let x=0;x<w;x++){
          const a=px(tFor(x)),b=px(tFor(x+1));
          let peak=peaks[a];
          for(let i=a+1;i<=b;i++)peak=Math.max(peak,peaks[i]);
          const size=clamp(peak*(rh-6)*.54,.55,rh/2-3);
          fill(x,y+rh/2-size,1,2*size,'#66c5ab');
        }
      } else {
        fill(0,y+rh/2,w,1,ink+'88');
        ctx.fillStyle=label;
        ctx.fillText('Синтез звука…',12,y+rh/2-6);
      }
    }
    events.forEach(([ms,text],i)=>{
      const x=Math.round(xFor(ms)),end=Math.round(xFor(events[i+1]?.[0]??S.duration));
      if(x>w || end<0) return;
      if(row===2){
        fill(x,y+2,1,rh-4,'#98ded28c');
        fill(x,y+2,3,4,label);
        return;
      }
      const key = row===0&&S.keys.length||row===1&&plane;
      const active=key && (row===0?i===S.key:ms===S.ms);
      fill(x+1,y+2,Math.max(1,end-x-2),rh-5,active?(row?'#604576':'#3b5277'):bg);
      fill(x+1,y+2,2,rh-5,active?'#fdf6e8':ink);
      const left = Math.max(x,0);
      if (end-left>44) {
        ctx.save();
        ctx.beginPath(); ctx.rect(left,y,end-left-5,rh-1); ctx.clip();
        ctx.fillStyle=label;
        ctx.fillText(text,left+(key?19:10),y+rh/2-1);
        ctx.restore();
      }
      if(key) {
        ctx.save();ctx.translate(x+2,y+rh/2);ctx.rotate(Math.PI/4);
        fill(-4,-4,8,8,active?'#ff8b5a':'#d7e4ff');
        ctx.restore();
      }
    });
    if(row===1&&fx){
      ctx.beginPath();
      for(let x=0;x<=w;x+=2)ctx.lineTo(x,y+rh-4-fx.value(tFor(x))*(rh-9));
      ctx.strokeStyle='#ffae82b0';ctx.lineWidth=1.35;ctx.stroke();
    }
  });
  const sc=bar.firstElementChild;
  sc.style.width=100/scale+'%'; sc.style.left=start/S.duration*100+'%';
  headPos();
}
function rescale(){
  if(!S.doc)return;
  w=timeline.clientWidth;h=timeline.clientHeight;
  const dpr=window.devicePixelRatio || 1;
  timeline.width=Math.round(w*dpr);timeline.height=Math.round(h*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);draw();
}
function cue(direction) {
  const ms=direction>0?sorted.find(t=>t>S.ms):sorted.slice().reverse().find(t=>t<S.ms);
  if(ms!==undefined) seek(ms);
}
function hitKey(e) {
  const row=Math.floor((e.offsetY-24)/rowH());
  const keys=(row===0?S.keys:row===1?layerKeys():null)||[];
  return keys.findIndex(k=>Math.abs(xFor(k.ms)+2-localX(e))<9);
}
function scrub(e) {
  const t=clamp(tFor(localX(e)),0,S.duration-1);
  const ms=e.altKey?t:frameMs(frameAt(t,S.fps),S.fps);
  if(drag && drag.key>=0) {
    const i=drag.key;
    if(Math.abs(e.clientX-drag.base)<2 && !drag.moved)return;
    drag.moved=true;
    const keys=drag.layer?layerKeys():S.keys;
    if(!keys?.[i])return;
    const key=keys[i];
    key.ms=clamp(Math.round(ms),(keys[i-1]?.ms??-1)+1,(keys[i+1]?.ms??S.duration)-1);
    setTime(key.ms);
    emit('live');
  } else setTime(ms);
}
function waveform(audio) {
  if(!audio){peaks=null;draw();return;}
  const channels = audio.channels;
  const len=channels[0].length;
  peaks=new Float32Array(Math.min(len,65536));
  let max=0;
  for(let n=0;n<peaks.length;n++){
    const a=Math.floor(n*len/peaks.length),b=Math.floor((n+1)*len/peaks.length);
    let v=0;
    for(const channel of channels)for(let i=a;i<b;i++)v=Math.max(v,Math.abs(channel[i]));
    peaks[n]=v;max=Math.max(max,v);
  }
  if(max>0)for(let i=0;i<peaks.length;i++)peaks[i]=Math.sqrt(peaks[i]/max);
  draw();
}
export function initTimeline(){
  new ResizeObserver(rescale).observe(timeline);
  on('opened',()=>{start=0;scale=1;peaks=null;$('scale').value=0;rangeFill($('scale'));rescale();});
  on('waveform',waveform);
  on('time',headPos);
  on('cue',cue);
  function refresh(){
    const mid=document.querySelector('[data-lane="motion"]');
    mid.lastChild.textContent=S.track==='effects'?'Эффекты':'Анимация';
    mid.title=S.track==='effects'?fxLane()?.title||'Эффекты':'Анимация';
    document.querySelectorAll('[data-lane]').forEach(b=>b.classList.toggle('on',b.dataset.lane===S.track||(b===mid&&S.track==='effects')));
    draw();
  }
  for(const name of ['changed','select','live'])on(name,refresh);
  $('fps').onchange=()=>{
    emit('stop');S.fps=parseInt($('fps').value,10);
    setTime(frameMs(frameAt(S.ms,S.fps),S.fps));
  };
  $('scale').oninput=e=>scaleTo(+e.target.value);
  $('in').onclick=()=>scaleTo(Math.log2(scale)+1);
  $('out').onclick=()=>scaleTo(Math.log2(scale)-1);
  $('fit').onclick=()=>scaleTo(0);
  $('prevcue').onclick=()=>cue(-1);$('nextcue').onclick=()=>cue(1);
  document.querySelectorAll('[data-lane]').forEach(b=>b.onclick=()=>setTrack(b.dataset.lane));
  timeline.onpointerdown=e=>{
    if(e.button!==0)return;
    emit('stop');
    const key=hitKey(e);
    drag={key,base:e.clientX,layer:e.offsetY>=24+rowH()};
    timeline.setPointerCapture(e.pointerId);
    $('hover').hidden=true;
    if(key>=0){
      if(drag.layer)setTime(layerKeys()[key].ms);
      else {S.key=key;S.track='camera';setTime(S.keys[key].ms);}
      emit('select');
    }else scrub(e);
  };
  timeline.onpointerup=timeline.onpointercancel=()=>{
    if(drag?.moved)commit(drag.layer?(S.track==='effects'?'effects':'poses'):'keys');
    drag=null;
  };
  timeline.ondblclick=e=>{
    if(e.offsetY>=24 && e.offsetY<24+rowH())emit('newKey',true);
    else if(e.offsetY>=24+rowH()&&e.offsetY<24+2*rowH()&&S.track==='effects')emit('newKey');
  };
  timeline.onpointerleave=()=>$('hover').hidden=true;
  timeline.onpointermove=e=>{
    if(drag) {scrub(e);return;}
    timeline.style.cursor=hitKey(e)>=0?'ew-resize':'crosshair';
    const hover=$('hover'),x=localX(e);
    hover.textContent=clock(clamp(tFor(x),0,S.duration-1));
    hover.hidden=false; hover.style.left=clamp(x-34,0,w-78)+'px';
  };
  timeline.onwheel=e=>{
    e.preventDefault();
    if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))scrollToMs(start+(e.deltaX||e.deltaY)*span()/w);
    else scaleTo(Math.log2(scale)-e.deltaY*.006,localX(e));
  };
  let grip=null;
  bar.onpointerdown=e=>{
    if(e.target===bar) scrollToMs(e.offsetX/bar.clientWidth*S.duration-span()/2);
    grip={x:e.clientX,from:start};
    bar.setPointerCapture(e.pointerId);
  };
  bar.onpointermove=e=>{if(grip)scrollToMs(grip.from+(e.clientX-grip.x)*S.duration/bar.clientWidth);};
  bar.onpointerup=bar.onpointercancel=()=>grip=null;
}
