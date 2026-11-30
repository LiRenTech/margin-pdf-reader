import test from 'node:test';
import assert from 'node:assert/strict';
import { History, rectangleToQuad, quadToPoints, hitAnnotation } from '../dist/core.mjs';

test('undo/redo preserves edited text and clearing redo creates a new branch',()=>{
  const h=new History();const first=[{id:'n',type:'note',text:'first'}];h.record([]);h.record(first);
  const edited=[{...first[0],text:'edited'}];assert.deepEqual(h.undo(edited),first);
  assert.deepEqual(h.redo(first),edited);assert.deepEqual(h.undo(edited),first);
  h.record(first);first[0].text='mutated';assert.equal(h.undo([])[0].text,'first');assert.equal(h.past.length,1);
});
test('selection geometry survives a different scale, offset and a 90 degree rotation',()=>{
  const bounds={left:100,top:40};
  const original={convertToPdfPoint:(x,y)=>[x/2,(1600-y)/2]};
  const quad=rectangleToQuad({left:120,right:200,top:140,bottom:180},bounds,original);
  assert.deepEqual(quad,[[10,750],[50,750],[50,730],[10,730]]);
  const rotated={convertToViewportPoint:(x,y)=>[y*.75,x*.75]};
  assert.equal(quadToPoints(quad,rotated),'562.5,7.5 562.5,37.5 547.5,37.5 547.5,7.5');
});
test('eraser hits the actual rotated polygon and stroke, not their bounding boxes',()=>{
  const high={type:'highlight',quads:[[[0,10],[10,0],[20,10],[10,20]]]};
  assert.equal(hitAnnotation(high,[10,10]),true);assert.equal(hitAnnotation(high,[1,1]),false);
  const line={type:'draw',points:[[0,0],[100,100]],width:2};
  assert.equal(hitAnnotation(line,[50,52],2),true);assert.equal(hitAnnotation(line,[50,90],2),false);
});
