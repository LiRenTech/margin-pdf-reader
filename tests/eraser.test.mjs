import test from 'node:test';
import assert from 'node:assert/strict';
import { eraserHits } from '../src/reader/eraser-geometry.mjs';
const line={type:'line',start:[50,0],end:[50,100],width:2};
test('a fast eraser segment catches a stroke crossed between samples',()=>{
  assert.equal(eraserHits(line,[0,50],[100,50],2),true);
  assert.equal(eraserHits(line,[0,110],[100,110],2),false);
  assert.equal(eraserHits(line,[47,50],[47,50],2),true);
});
test('eraser respects actual freehand geometry instead of its bounding box',()=>{
  const draw={type:'draw',points:[[0,0],[100,100]],width:2};
  assert.equal(eraserHits(draw,[0,90],[10,90],2),false);
  assert.equal(eraserHits(draw,[0,50],[100,50],2),true);
  assert.equal(eraserHits({type:'draw',points:[[20,20]],width:2},[0,20],[40,20],2),true);
});
test('eraser sweeps intersect highlight polygons while leaving line gaps untouched',()=>{
  const highlight={type:'highlight',quads:[[[20,20],[80,20],[80,30],[20,30]],[[20,50],[80,50],[80,60],[20,60]]]};
  assert.equal(eraserHits(highlight,[0,25],[100,25],2),true);
  assert.equal(eraserHits(highlight,[0,40],[100,40],2),false);
  assert.equal(eraserHits(highlight,[40,25],[40,25],2),true);
  assert.equal(eraserHits(highlight,[0,18],[100,18],2),true);
});
