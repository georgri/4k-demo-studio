import {$, S, on, emit, openDoc, history, status, toast, request, setIcon, gotoFrame} from './common.js';
import {fitView, initSurface} from './surface.js';
import {initInspect} from './inspect.js';
import {initPlayer,showPreviewError} from './player.js';
import {initTimeline} from './timeline.js';
import {initDialogs} from './dialogs.js';

function keyboard(e) {
  if(!S.doc || document.querySelector('dialog[open]') || e.defaultPrevented || e.isComposing)return;
  const cmd=e.metaKey || e.ctrlKey;
  const editing=e.target.matches('input:not([type=range]), textarea, select');
  if(editing && !(cmd && ['KeyS','KeyB'].includes(e.code)))return;
  let handled=true;
  if(cmd) {
    switch(e.code) {
      case 'KeyS': $('save').click();break;
      case 'KeyB': $('build').click();break;
      case 'KeyE': $('code').click();break;
      case 'KeyO': $('open').click();break;
      case 'KeyD': emit('duplicate');break;
      case 'KeyZ': history(e.shiftKey);break;
      case 'KeyY': history(true);break;
      case 'Enter': $('refresh').click();break;
      default:handled=false;
    }
  }else{
    switch(e.code){
      case 'Space':if(!e.repeat)emit('play');break;
      case 'ArrowLeft':case 'ArrowRight':
        gotoFrame(S.frame+(e.code==='ArrowRight'?1:-1)*(e.shiftKey?10:1));break;
      case 'Home':gotoFrame(0);break;
      case 'End':gotoFrame(S.frames-1);break;
      case 'KeyF':$('expand').click();break;
      case 'KeyK':emit('newKey');break;
      case 'KeyL':$('loop').click();break;
      case 'KeyM':$('mute').click();break;
      case 'BracketLeft':emit('cue',-1);break;
      case 'BracketRight':emit('cue',1);break;
      case 'Backspace':case 'Delete':emit('remove');break;
      case 'Escape':
        if(document.body.classList.contains('cinema'))$('expand').click();
        else if(S.zoom!==1)fitView();
        break;
      case 'Slash':if(e.shiftKey)$('help').click();else handled=false;break;
      default:handled=false;
    }
  }
  if(handled)e.preventDefault();
}
async function init(){
  document.querySelectorAll('[data-icon]').forEach(x=>setIcon(x,x.dataset.icon));
  const version='v0.10.1 · River',label=document.createElement('span');
  label.id='buildId';label.textContent=version;label.title='Версия 4K Demo Studio';
  $('help').before(label);
  S.boot=await request('init');
  if(!S.boot.starters?.river?.labels || S.boot.fxVersion!==2)throw Error('Сессия редактора устарела · перезапустите сервер для новой версии IDE.');
  S.boot.version=version;
  initSurface();initTimeline();initDialogs();initInspect();initPlayer();
  $('undo').onclick=()=>history();$('redo').onclick=()=>history(true);
  document.addEventListener('keydown',keyboard);
  openDoc(S.boot.initial);
}
init().catch(e=>{
  $('loading').hidden=true;status(e.message,'error');showPreviewError(e.message);
  console.error(e);
});
