import {$, S, clamp, on} from './common.js';
import {viewBox,zoomAt} from './viewport.js';
const stage=$('stage'), surface=$('surface'), overlay=$('overlay');
let width=0,height=0,panX=0,panY=0,drag;
function viewport() {
  const stageRect=stage.getBoundingClientRect();
  const v=viewBox(stageRect.width,stageRect.height,S.zoom,panX,panY,window.devicePixelRatio||1);
  width=v.width;height=v.height;panX=v.x;panY=v.y;
  surface.style.cssText='width:'+width+'px;height:'+height+'px;left:'+v.left+'px;top:'+v.top+'px';
  $('zoom').textContent=Math.round(S.zoom*100)+' %';
  overlay.style.cursor=drag?'grabbing':S.zoom>1?'grab':'default';
}
export function fitView() {panX=panY=0;S.zoom=1;viewport();}

export function initSurface(){
  new ResizeObserver(viewport).observe(stage);
  window.addEventListener('resize',viewport);
  $('zoom').onclick=fitView;
  on('opened',fitView);
  on('fit',fitView);
  overlay.onpointerdown=e=>{
    if((e.button!==0 && e.button!==1) || S.zoom===1)return;
    drag={id:e.pointerId,x:e.clientX-panX,y:e.clientY-panY};
    overlay.setPointerCapture(e.pointerId);
    viewport();
  };
  overlay.onpointermove=e=>{
    if(!drag || drag.id!==e.pointerId)return;
    panX=e.clientX-drag.x;panY=e.clientY-drag.y;viewport();
  };
  overlay.onlostpointercapture=()=>{drag=null;viewport();};
  overlay.ondblclick=fitView;
  stage.onwheel=e=>{
    e.preventDefault();
    const rect=stage.getBoundingClientRect();
    const x=e.clientX-rect.left-rect.width/2,y=e.clientY-rect.top-rect.height/2;
    const next=clamp(S.zoom*Math.exp(-e.deltaY*.002),1,16);
    [panX,panY]=zoomAt(x,y,panX,panY,S.zoom,next);
    S.zoom=next;viewport();
  };
}
