import test from 'node:test';
import assert from 'node:assert/strict';
import { watchEraserPointer } from '../src/reader/eraser-pointer.mjs';

function fixture(){
  const target=new EventTarget(),saved=[],tasks=new Map();let gesture=null,serial=0;
  const controls=watchEraserPointer(target,{
    pointerId:()=>gesture?.id,
    move:event=>{gesture.last=event.clientX;},
    finish:event=>{if(event)gesture.last=event.clientX;saved.push({...gesture});gesture=null;},
    cancel:()=>{gesture=null;},
    schedule:callback=>{tasks.set(++serial,callback);return serial;},
    unschedule:id=>tasks.delete(id),
  });
  target.addEventListener('pointerdown',event=>{if(!gesture&&event.button===0)gesture={id:event.pointerId,last:event.clientX};});
  const send=(type,x,buttons=1,id=1,extra={})=>target.dispatchEvent(Object.assign(new Event(type),{clientX:x,buttons,button:0,pointerId:id,...extra}));
  return {send,saved,pending:()=>tasks.size,flush:()=>{for(const [id,callback]of [...tasks]){tasks.delete(id);callback();}},cancel:()=>{controls.reset();gesture=null;}};
}
test('buttonless move before up preserves candidates and uses the eventual release endpoint once',()=>{
  const f=fixture();f.send('pointerdown',10);f.send('pointermove',50);f.send('pointermove',200,0);
  assert.deepEqual(f.saved,[]);assert.equal(f.pending(),1);
  f.send('pointerup',70,0);f.send('lostpointercapture',70,0);f.flush();
  assert.deepEqual(f.saved,[{id:1,last:70}]);
});
test('missing up completes at the last pressed position, never at the hover position',()=>{
  const f=fixture();f.send('pointerdown',10);f.send('pointermove',50);f.send('pointermove',500,0);f.flush();f.send('pointerup',500,0);
  assert.deepEqual(f.saved,[{id:1,last:50}]);
});
test('pressed coalesced samples are processed before release fallback',()=>{
  const f=fixture();f.send('pointerdown',10);f.send('pointermove',500,0,1,{getCoalescedEvents:()=>[{pointerId:1,clientX:30,buttons:1},{pointerId:1,clientX:70,buttons:1},{pointerId:1,clientX:500,buttons:0}]});f.flush();
  assert.deepEqual(f.saved,[{id:1,last:70}]);
});
test('rapid next press completes a missed release without losing or duplicating either gesture',()=>{
  const f=fixture();f.send('pointerdown',10);f.send('pointermove',50);f.send('pointermove',90,0);f.send('pointerdown',100);f.send('pointerup',150,0);f.flush();
  assert.deepEqual(f.saved,[{id:1,last:50},{id:1,last:150}]);
});
test('capture loss while pressed keeps the gesture; capture loss after release completes it',()=>{
  const f=fixture();f.send('pointerdown',10);f.send('pointermove',50);f.send('lostpointercapture',50);f.flush();assert.deepEqual(f.saved,[]);
  f.send('pointermove',70);f.send('lostpointercapture',90,0);f.flush();f.send('pointerup',90,0);
  assert.deepEqual(f.saved,[{id:1,last:70}]);
});
test('Escape/tool cancellation, pointer cancellation and blur discard pending release fallback',()=>{
  for(const kind of ['explicit','pointercancel','blur']){
    const f=fixture();f.send('pointerdown',10);f.send('pointermove',50);f.send('pointermove',90,0);
    if(kind==='explicit')f.cancel();else f.send(kind,90,0);
    f.flush();f.send('pointerup',90,0);assert.deepEqual(f.saved,[],kind);
    f.send('pointerdown',100);f.send('pointerup',150,0);f.flush();assert.deepEqual(f.saved,[{id:1,last:150}],kind);
  }
});
test('other pointers and transient buttonless moves cannot prematurely finish an active gesture',()=>{
  const f=fixture();f.send('pointerdown',10);f.send('pointerup',30,0,2);assert.deepEqual(f.saved,[]);
  f.send('pointermove',50);f.send('pointermove',90,0);f.send('pointermove',70);f.flush();assert.deepEqual(f.saved,[]);
  f.send('pointerup',100,0);assert.deepEqual(f.saved,[{id:1,last:100}]);
});
