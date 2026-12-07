import test from 'node:test';
import assert from 'node:assert/strict';
import { History, rectangleToQuad, quadToPoints, hitAnnotation, horizontalLineEnd, inkPoints, annotationColorFor, INK_PALETTE } from '../src/reader/core.mjs';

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

test('horizontal lines stay horizontal while drawing at every page rotation and zoom',()=>{
  for(const rotation of [0,90,180,270])for(const scale of [.5,1,2]){
    const radians=rotation*Math.PI/180,c=Math.round(Math.cos(radians)),s=Math.round(Math.sin(radians));
    const viewport={
      convertToViewportPoint:(x,y)=>[20+scale*(c*x-s*y),30+scale*(s*x+c*y)],
      convertToPdfPoint:(x,y)=>[(c*(x-20)+s*(y-30))/scale,(-s*(x-20)+c*(y-30))/scale],
    };
    const start=viewport.convertToPdfPoint(120,180);
    for(const x of [40,260]){
      const end=horizontalLineEnd(start,viewport.convertToPdfPoint(x,240),viewport);
      assert.deepEqual(viewport.convertToViewportPoint(...end),[x,180]);
      const note={type:'line',start,end,width:4};
      const midpoint=start.map((v,i)=>(v+end[i])/2);
      assert.equal(hitAnnotation(note,midpoint,1),true);
      assert.equal(hitAnnotation(note,viewport.convertToPdfPoint((120+x)/2,220),1),false);
      assert.deepEqual(inkPoints(note),[start,end]);
    }
  }
});

test('endpoint-only line records survive serialization, edits, undo and redo alongside legacy ink',()=>{
  const draw={id:'d',type:'draw',points:[[1,2],[3,4],[5,6]],width:2,color:'pink'};
  const line={id:'l',type:'line',start:[10,40],end:[90,40],width:3,color:'blue'};
  const stored=JSON.parse(JSON.stringify([draw,line]));
  const history=new History();history.record([draw]);
  assert.deepEqual(history.undo(stored),[draw]);
  assert.deepEqual(history.redo([draw]),stored);
  history.record(stored);stored[1].text='A thought';
  assert.deepEqual(history.undo(stored),[draw,line]);
  assert.equal('points' in stored[1],false);
  assert.equal(hitAnnotation(stored[1],[50,40]),true);
  assert.equal(annotationColorFor(draw).id,'red');
  assert.deepEqual(INK_PALETTE.map(c=>c.label),['红色','绿色','蓝色','黄色']);
  for(const color of INK_PALETTE)for(const type of ['draw','line'])assert.equal(annotationColorFor({type,color:color.id}).ink,color.ink);
});
