// Coordinates are in CSS pixels, measured from the uncut image. The visible
// canvas stays the size of the stage, at every zoom and device pixel ratio.
import {clamp} from './model.js';

export function viewBox(cw, ch, zoom, dx=0, dy=0, dpr=1) {
  const width = Math.min(cw, ch*16/9)*zoom, height = width*9/16;
  const maxX = Math.max(0, (width-cw)/2), maxY = Math.max(0, (height-ch)/2);
  const x = clamp(dx,-maxX,maxX), y = clamp(dy,-maxY,maxY);
  // Cap the visible backing store only. Fractional DPR and integer rounding
  // are accounted for separately on the X and Y axes.
  const scale = Math.min(dpr, 6500/Math.max(1,cw,ch), Math.sqrt(12000000/Math.max(1,cw*ch)));
  const pixelsX = Math.max(1,Math.round(cw*scale)), pixelsY = Math.max(1,Math.round(ch*scale));
  const sx = pixelsX/Math.max(cw,1), sy = pixelsY/Math.max(ch,1);
  const left = (cw-width)/2+x, top = (ch-height)/2+y;
  return {width,height,left,top,x,y,pixelsX,pixelsY,
          matrix:[sx,0,0,sy,left*sx,top*sy]};
}

export function zoomAt(x, y, panX, panY, zoom, next) {
  return [x+(panX-x)*next/zoom, y+(panY-y)*next/zoom];
}
