// Pure project operations. No DOM, audio device or frame cache.
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const copy = x => JSON.parse(JSON.stringify(x));
export const countFrames = (duration, fps) => Math.ceil(duration * fps / 1000);
export const frameMs = (i, fps) => Math.floor(i * 1000 / fps);
export const frameAt = (ms, fps) => Math.floor(((ms + 1) * fps - 1) / 1000);
export function clock(ms, precise = true) {
  const part = n => String(n).padStart(2, '0');
  return part(Math.floor(ms / 60000)) + ':' + part(Math.floor(ms / 1000) % 60) +
    (precise ? '.' + String(Math.floor(ms) % 1000).padStart(3, '0') : '');
}
export const riverChannels = ['x', 'height', 'yaw', 'pitch', 'lens'];

export function camera(doc, ms) {
  const c = doc.camera;
  if (c.keys.length) {
    let a = c.keys[0];
    for (const b of c.keys.slice(1)) {
      if (ms < b.ms) {
        const sample = {ms};
        for (const k in a) if (k !== 'ms') {
          const delta = (b[k] - a[k]) * Math.max(0, ms - a.ms) / (b.ms - a.ms);
          sample[k] = a[k] + Number(delta.toFixed(7));
        }
        return sample;
      }
      a = b;
    }
    return {...a, ms};
  }
  return Object.fromEntries([['ms', ms], ...riverChannels.map(k => [k, c[k]])]);
}
export function putKey(doc, sample) {
  const keys = doc.camera.keys;
  const old = keys.findIndex(k => k.ms === sample.ms);
  if (old >= 0) keys[old] = sample;
  else {
    if (keys.length >= 64) throw new Error('В камере уже 64 ключа');
    keys.push(sample);
    keys.sort((a,b) => a.ms - b.ms);
  }
  return keys.indexOf(sample);
}
export function scenes(doc, duration) {
  const {music:m, camera:c} = doc;
  const times = lists => lists.filter(x => x[0] >= 0 && x[0] < duration).sort((a,b) => a[0]-b[0]);
  // Marker times belong to the runtime. Labels belong to the document,
  // and follow the original event even when two events exchange order.
  const labelled=(key,values)=>values.map((ms,i)=>[ms,doc.labels[key][i]]);
  const shots = c.keys.length ? c.keys.map((k,i) => [k.ms,'Ключ ' + (i + 1)]) :
    labelled('camera',[0,c.drop*1000,c.drop*1000+4000]);
  const motion=labelled('motion',[0,57000,c.drop*1000+8000]);
  const music=labelled('music',[0,Math.round(m.first/m.speed*1000),
    Math.round(m.second/m.speed*1000),c.drop*1000+4000]);
  return [shots,motion,music].map(times);
}
