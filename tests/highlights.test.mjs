import test from 'node:test';
import assert from 'node:assert/strict';
import { highlightUnion, mergeHighlight, highlightPath } from '../src/reader/highlights.mjs';
const q=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const note=(id,quads,extra={})=>({id,type:'highlight',page:1,quads,quote:id,createdAt:1,...extra});
const area=quads=>quads.reduce((sum,quad)=>sum+(quad[1][0]-quad[0][0])*(quad[2][1]-quad[1][1]),0);
test('repeating or selecting inside a highlight is a no-op, including subpixel zoom differences',()=>{
  const original=[note('a',[q(0,0,100,10)])],snapshot=structuredClone(original);
  for(const quad of [q(0,0,100,10),q(20,0,80,10),q(.1,-.1,100.1,10.1)])assert.equal(mergeHighlight(original,note('new',[quad])),original);
  assert.deepEqual(original,snapshot);
});
test('overlapping selections extend one highlight and a bridging selection combines existing ranges',()=>{
  const initial=[note('a',[q(0,0,40,10)]),note('b',[q(70,0,100,10)])];
  const merged=mergeHighlight(initial,note('c',[q(30,0,80,10)]));
  assert.equal(merged.length,1);assert.equal(merged[0].id,'a');assert.deepEqual(merged[0].quads,[q(0,0,100,10)]);
  assert.equal(initial.length,2);assert.deepEqual(mergeHighlight(merged,note('d',[q(20,0,90,10)])),merged);
});
test('union preserves multiline whitespace and partial overlap corners instead of using a bounding rectangle',()=>{
  const quads=highlightUnion([q(0,0,20,10),q(10,5,30,15),q(0,30,30,40)]);
  assert.equal(area(quads),650);
  assert.equal(highlightUnion([q(0,15,30,30)],quads).length,1);
  assert.equal(area(highlightUnion([q(0,0,30,15)],quads)),100);
});
test('highlights on other pages and separate attached thoughts are preserved',()=>{
  const a=note('a',[q(0,0,40,10)],{text:'First thought'}),b=note('b',[q(70,0,100,10)],{text:'Second thought'}),other=note('other',[q(0,0,100,10)],{page:2});
  const result=mergeHighlight([a,b,other],note('c',[q(30,0,80,10)]));
  assert.equal(result.find(n=>n.id==='a').text,'First thought');assert.equal(result.find(n=>n.id==='b').text,'Second thought');assert.equal(result.find(n=>n.id==='other'),other);
  assert.equal(area(result.find(n=>n.id==='a').quads),1000);
});
test('rendering uses consistently wound subpaths so old overlapping highlights never cancel each other',()=>{
  const viewport={convertToViewportPoint:(x,y)=>[x,100-y]};
  const path=highlightPath([q(0,0,20,10),q(10,0,30,10).reverse()],viewport);
  assert.equal((path.match(/M/g)||[]).length,2);assert.equal((path.match(/Z/g)||[]).length,2);
  const polygons=path.split('Z').filter(Boolean).map(part=>part.match(/-?\d+(?:\.\d+)?/g).map(Number));
  for(const points of polygons){let signed=0;for(let i=0;i<8;i+=2)signed+=points[i]*points[(i+3)%8]-points[(i+2)%8]*points[i+1];assert.ok(signed>0);}
});
