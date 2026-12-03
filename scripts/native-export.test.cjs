const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function load(binary){
  const sent=[];const bridge={postMessage(data){sent.push(data);}};
  const context=vm.createContext({window:{HwasaekNative:bridge},document:{addEventListener(){}},crypto:require('node:crypto').webcrypto,TextEncoder,Uint8Array,DataView,Promise,btoa});
  vm.runInContext(fs.readFileSync('native-app.js','utf8'),context);
  return {app:context.window.HwasaekApp,sent,reply(id,ok=true){bridge.onmessage({data:JSON.stringify({id,ok,arrayBuffer:binary,message:ok?'':'cancelled'})});}};
}
for(const binary of [true,false])test(`native export transfers exact RGBA pixels (${binary?'ArrayBuffer':'compatible text'})`,async()=>{
  const bridge=load(binary),approval=bridge.app.confirmSave();bridge.reply(JSON.parse(bridge.sent.shift()).id);await approval;
  const rgba=Uint8ClampedArray.from([255,0,0,255,0,255,0,255,0,0,255,255,31,43,59,128]);
  const exporting=bridge.app.saveCanvas({width:2,height:2,getContext(){return{getImageData(){return{data:rgba};}};}});
  const sent=bridge.sent.shift(),packet=binary?Buffer.from(sent):Buffer.from(JSON.parse(sent).packet,'base64');
  const length=packet.readUInt32BE(0),header=JSON.parse(packet.subarray(4,4+length));
  assert.equal(header.width,2);assert.equal(header.height,2);assert.deepEqual(packet.subarray(4+length),Buffer.from(rgba));
  let settled=false;exporting.then(()=>settled=true);await Promise.resolve();assert.equal(settled,false,'Sending pixels alone cannot complete saving');
  bridge.reply(header.id);await exporting;assert.equal(settled,true);
});
test('cancelled confirmation rejects without transferring photo pixels',async()=>{
  const bridge=load(true),approval=bridge.app.confirmSave();bridge.reply(JSON.parse(bridge.sent.shift()).id,false);
  await assert.rejects(approval,/cancelled/);assert.equal(bridge.sent.length,0);
});
