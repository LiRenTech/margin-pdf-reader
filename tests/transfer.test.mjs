import test from 'node:test';
import {quantizeAnnotation} from '../src/reader/transfer-precision.mjs';
import assert from 'node:assert/strict';
import {denseEncode,denseDecode,encodeTransfer,decodeTransfer,pack,unpack,MAX_BYTES} from '../src/reader/transfer-codec.mjs';
import {frameFor,mapItem,prepareImport,collectTransfer} from '../src/reader/transfer-model.mjs';
const frame=[600,800,1,0,0,-1,0,800],time=1733000000123;
const common={page:1,frame:0,color:'yellow',createdAt:time};
function fixture(){return {pages:5,frames:[[...frame]],items:[
 {...common,type:'highlight',quads:[[[10,20],[90,20],[90,30],[10,30]]],quote:'中文 👨‍👩‍👧‍👦 e\u0301\n引用',text:'高亮上的想法',updatedAt:time+163},
 {...common,type:'line',color:'red',width:2,start:[12.345678901,55.123456],end:[250.123,55.123456]},
 {...common,type:'draw',color:'pink',width:1.5,points:Array.from({length:1000},(_,i)=>[i/9,400+Math.sin(i/10)*30])},
 {...common,type:'note',point:[170,80],text:'正文\t与换行\n完整保留',quads:[[[1,2],[3,4],[5,6],[7,8]]]},
 {...common,page:5,type:'bookmark',name:'重读这里',x:.123456789123,y:.987654321,updatedAt:time-123},
]};}
test('legacy binary and compressed round trips preserve exact doubles, all point samples, text and timestamps',async()=>{
 const b=fixture();assert.deepEqual(unpack(pack(b,1),1),b);const e=await encodeTransfer(b,{version:1});assert.deepEqual(await decodeTransfer(e.text),b);
 console.log(`transfer benchmark: JSON ${JSON.stringify(b).length} chars, binary ${e.rawBytes} bytes, compressed ${e.compressedBytes} bytes, export ${e.text.length} chars`);
 assert.ok(e.text.length<JSON.stringify(b).length/3);
});
test('dense alphabet preserves bytes for all bit endings, has no controls, whitespace, surrogates or punctuation',()=>{
 for(let n=0;n<100;n++){const bytes=crypto.getRandomValues(new Uint8Array(n)),s=denseEncode(bytes);assert.deepEqual(denseDecode(s).slice(0,n),bytes);assert.equal(s.normalize('NFC'),s);assert.equal(s.normalize('NFKC'),s);assert.match(s,/^[\u3400-\u4dbf\u4e00-\u9fff\uac00-\uc03f]*$/);}
});
test('copy wrapping and Unicode decomposition are tolerated; edits, truncation and wrong versions are rejected',async()=>{
 const {text}=await encodeTransfer(fixture());assert.deepEqual(await decodeTransfer(text.normalize('NFD').replace(/(.{17})/gu,'$1\n')),{...fixture(),items:fixture().items.map(quantizeAnnotation)});
 for(const bad of [text.slice(0,-1),text+'一','阅3'+text.slice(2),text.slice(0,9)+'!'+text.slice(10),text.slice(0,9)+(text[9]==='一'?'二':'一')+text.slice(10)])await assert.rejects(()=>decodeTransfer(bad));
});
test('empty exports and single dot strokes round trip',async()=>{
 for(const b of [{pages:1,frames:[],items:[]},{pages:1,frames:[frame],items:[{...common,type:'draw',width:2,points:[[1,2]]}]}])assert.deepEqual(await decodeTransfer((await encodeTransfer(b)).text),b);
});
test('invalid geometry, dates, page references, colors, count and payload length are rejected',()=>{
 for(const edit of [b=>b.items[0].page=0,b=>b.items[0].frame=9,b=>b.items[0].createdAt=NaN,b=>b.items[1].width=-1,b=>b.items[1].start[0]=Infinity,b=>b.items[0].color='url(evil)',b=>b.frames[0][2]=0,b=>b.items[3].text='x'.repeat(20001)]){const b=fixture();edit(b);assert.throws(()=>pack(b));}
 assert.throws(()=>unpack(new Uint8Array(MAX_BYTES+1)));assert.throws(()=>unpack(Uint8Array.of(255,255,255,255,255,255,255,255)));
});
test('same page frames retain exact geometry; differing rotation/crop/size maps through visual percentage coordinates',()=>{
 const n=fixture().items[1];assert.deepEqual(mapItem(n,frame,frame).start,n.start);
 const target=[1600,1200,0,2,2,0,-20,-40],mapped=mapItem(n,frame,target,2);
 assert.equal(mapped.page,3);
 for(const [a,b] of [[n.start,mapped.start],[n.end,mapped.end]]){
  assert.ok(Math.abs(a[0]/600-(2*b[1]-20)/1600)<1e-12);
  assert.ok(Math.abs((800-a[1])/800-(2*b[0]-40)/1200)<1e-12);
 }
 assert.ok(Math.abs(mapped.width-n.width*1600/600/2)<1e-12);
});
test('merge preview identifies duplicate content, missing pages, page offsets and bookmarks without changing current notes',async()=>{
 const b=fixture(),pdf={numPages:2,getPage:async()=>({getViewport:()=>({width:600,height:800,transform:frame.slice(2)})})},existing=[{...mapItem(b.items[1],frame,frame),id:'old'}];
 const p=await prepareImport(b,pdf,existing,[]);assert.equal(p.duplicates,1);assert.equal(p.missing,1);assert.equal(p.annotations.length,3);assert.equal(p.bookmarks.length,0);assert.equal(existing.length,1);
 const again=await prepareImport(b,pdf,[...existing,...p.annotations],p.bookmarks);assert.equal(again.annotations.length,0);assert.equal(again.duplicates,4);
 const offset=await prepareImport(b,pdf,[],[],-4);assert.equal(offset.bookmarks.length,1);assert.equal(offset.bookmarks[0].page,1);assert.equal(offset.missing,4);
});
test('only marked pages are read and identical frames are shared on collection',async()=>{
 const calls=[],pdf={numPages:5,getPage:async n=>{calls.push(n);return{getViewport:()=>({width:600,height:800,transform:frame.slice(2)})};}},b=fixture();
 const out=await collectTransfer(pdf,b.items.filter(n=>n.type!=='bookmark'),b.items.filter(n=>n.type==='bookmark').map(({type,...n})=>n));assert.equal(out.frames.length,1);assert.deepEqual(calls,[1,5]);assert.equal(out.items.length,5);
});

test('signed zero and non-rectangular quads retain their IEEE754 values',()=>{
 const b={pages:1,frames:[frame],items:[{...common,type:'line',width:2,start:[0,-0],end:[10,0]},{...common,type:'highlight',quads:[[[-0,1],[2,1],[2,3],[0,3]]]}]};
 assert.deepEqual(unpack(pack(b,1),1),b);
});
test('decompression is bounded by the declared length and oversized declarations are rejected',async()=>{
 const uint=n=>{const a=[];do{const b=n%128;n=Math.floor(n/128);a.push(b+(n?128:0));}while(n);return a;};
 const compressed=new Uint8Array(await new Response(new Blob([new Uint8Array(200000)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
 const bomb=Uint8Array.from([...uint(10),...uint(compressed.length),1,0,0,0,0,...compressed]);
 await assert.rejects(()=>decodeTransfer('阅1'+denseEncode(bomb)));
 await assert.rejects(()=>decodeTransfer('阅1'+denseEncode(Uint8Array.from(uint(MAX_BYTES+1)))));
});
test('a frozen v1 string remains decodable across future implementations',async()=>{
 const text='阅1㞃瑶䪓蟰㐠㠀㐀㐀';
 const result=await decodeTransfer(text);assert.equal(result.pages,1);assert.deepEqual(result.items,[]);
});
