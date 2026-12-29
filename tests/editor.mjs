import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {camera, countFrames, frameAt, frameMs, putKey, scenes} from '../ui/model.js';
import {startProject, attachParam, renameParam, trackFile, importPart} from '../ui/author.js';
import {valueAt} from '../ui/fx-model.js';
import {voices, listen} from '../ui/mix.js';

const project = dir => JSON.parse(readFileSync(new URL('../'+dir+'/river.4k.json', import.meta.url)));

test('frame numbers survive integer milliseconds', ()=>{
  for(const fps of [24,25,30,50,60,120]){
    for(let i=0;i<countFrames(109000,fps);i++)assert.equal(frameAt(frameMs(i,fps),fps),i);
  }
});

test('out-of-order camera keys and seeking', ()=>{
  const doc=project('projects'), pose=camera(doc,0);
  putKey(doc,{...pose,ms:2000,lens:2});
  putKey(doc,{...pose,ms:0,lens:1});
  assert.equal(camera(doc,1000).lens,1.5);
  assert.equal(camera(doc,3000).lens,2);
  assert.equal(camera(doc,0).lens,1);
  assert.deepEqual(scenes(doc,109000)[0].map(k=>k[0]),[0,2000]);
});

test('custom slider bindings and track import', ()=>{
  const base=project('starters');
  const doc=startProject({river:base},'river','My scene');
  const group=doc.panels.graphics[0];
  const field={key:'gain',label:'Gain',type:'float',default:1,min:0,max:2,step:.01};
  attachParam(doc,'graphics',group,field);
  doc.graphics.shader+='\n// {{graphics.gain}}';
  renameParam(doc,'graphics',field,'gain2');
  assert.match(doc.graphics.shader,/graphics\.gain2/);
  const target=project('starters');
  importPart(target,'graphics',trackFile(doc,'graphics'));
  assert.deepEqual(target.graphics,doc.graphics);
  assert.equal(base.graphics.gain2,undefined);
});

test('mutes affect only the preview copy', ()=>{
  const doc=project('projects');
  const mix=listen(doc.synth,voices(doc),new Set([1]),new Set());
  assert.equal(mix.train,0);
  assert.ok(doc.synth.train>0);
  assert.equal(mix.impact,doc.synth.impact);
});

test('effect oscillation is deterministic on seek', ()=>{
  const f={osc:{amount:{from:0,to:50,period:2000,phase:0}}};
  const at=t=>valueAt({},f,'amount',{},t);
  assert.equal(at(1000),50);
  assert.equal(at(0),0);
  assert.equal(at(1000),50);
});
