import test from 'node:test';
import assert from 'node:assert/strict';
import { watchInkPointer } from '../src/reader/ink-pointer.mjs';

function gesture() {
  const target=new EventTarget(),saved=[];
  let draft=null;
  const stop=watchInkPointer(target,{
    pointerId:()=>draft?.id,
    move:event=>{draft.end=event.clientX;},
    finish:event=>{
      const stroke=draft;draft=null;
      if(event)stroke.end=event.clientX;
      if(stroke.end!==stroke.start)saved.push(stroke);
    },
  });
  target.addEventListener('pointerdown',event=>{if(!draft&&event.button===0)draft={id:event.pointerId,start:event.clientX,end:event.clientX};});
  const send=(type,x,buttons=1,id=1)=>target.dispatchEvent(Object.assign(new Event(type),{clientX:x,buttons,button:0,pointerId:id}));
  return {send,saved,stop,target,cancel:()=>{draft=null;}};
}

test('a fast line with no move event uses the release endpoint exactly once',()=>{
  const {send,saved}=gesture();
  send('pointerdown',10);send('pointerup',150,0);send('lostpointercapture',150,0);
  assert.deepEqual(saved,[{id:1,start:10,end:150}]);
});
test('capture loss during a trackpad drag keeps receiving movement and release',()=>{
  const {send,saved}=gesture();
  send('pointerdown',10);send('pointermove',80);send('lostpointercapture',80);send('pointermove',120);send('pointerup',150,0);
  assert.deepEqual(saved,[{id:1,start:10,end:150}]);
});
test('a missed release saves the last pressed position without extending to a hover',()=>{
  const {send,saved}=gesture();
  send('pointerdown',10);send('pointermove',80);send('pointermove',400,0);send('pointerup',400,0);
  assert.deepEqual(saved,[{id:1,start:10,end:80}]);
});
test('a new press recovers the prior stroke after a missed release and starts the next line',()=>{
  const {send,saved}=gesture();
  send('pointerdown',10);send('pointermove',80);send('pointerdown',200);send('pointerup',300,0);
  assert.deepEqual(saved,[{id:1,start:10,end:80},{id:1,start:200,end:300}]);
});
test('system interruption saves a drawn line, but not an untouched press',()=>{
  for(const type of ['pointercancel','lostpointercapture','blur']){
    const {send,saved}=gesture();
    send('pointerdown',10);send('pointermove',80);send(type,999,0);send('pointerup',999,0);
    assert.deepEqual(saved,[{id:1,start:10,end:80}],type);
    send('pointerdown',50);send(type,999,0);assert.equal(saved.length,1,type);
  }
});
test('other pointers cannot finish a stroke and explicit cancellation remains cancellation',()=>{
  const {send,saved,cancel}=gesture();
  send('pointerdown',10);send('pointermove',80);send('pointerup',200,0,2);assert.equal(saved.length,0);
  cancel();send('lostpointercapture',80,0);send('pointerup',150,0);assert.equal(saved.length,0);
});
