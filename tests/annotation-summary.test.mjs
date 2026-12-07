import test from 'node:test';
import assert from 'node:assert/strict';
import { annotationGroups } from '../src/reader/annotation-summary.mjs';

const samples = [
  {id:'h3',type:'highlight',page:3,createdAt:1},
  {id:'d2',type:'draw',page:2,createdAt:2},
  {id:'n1',type:'note',page:1,createdAt:3,text:'A standalone note'},
  {id:'l2',type:'line',page:2,createdAt:4},
  {id:'h1',type:'highlight',page:1,createdAt:5,text:'A thought attached to a highlight'},
  {id:'d1',type:'draw',page:1,createdAt:6,text:'A thought attached to ink'},
  {id:'h1b',type:'highlight',page:1,createdAt:7},
];
test('sidebar groups ink and highlights by page, sorted by page with no duplicates or empty pages',()=>{
  const grouped=annotationGroups(samples);
  assert.deepEqual(grouped.ink.map(g=>[g.page,g.annotations.map(n=>n.id)]),[[1,['d1']],[2,['d2','l2']]]);
  assert.deepEqual(grouped.highlight.map(g=>[g.page,g.annotations.map(n=>n.id)]),[[1,['h1','h1b']],[3,['h3']]]);
  assert.deepEqual(grouped.note.map(n=>n.id),['n1','h1','d1']);
});
test('deleting the last mark removes its page, and removing attached text preserves its graphical group',()=>{
  const remaining=samples.filter(n=>n.id!=='h3').map(n=>n.id==='h1'?{...n,text:''}:n);
  const grouped=annotationGroups(remaining);
  assert.deepEqual(grouped.highlight.map(g=>g.page),[1]);
  assert.deepEqual(grouped.highlight[0].annotations.map(n=>n.id),['h1','h1b']);
  assert.deepEqual(grouped.note.map(n=>n.id),['n1','d1']);
  assert.deepEqual(annotationGroups([]),{ink:[],highlight:[],note:[]});
});
