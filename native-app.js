/* The native bridge exists only inside the Android app's trusted local origin. */
(function(){
  'use strict';
  const bridge=window.HwasaekNative;
  const isAndroid=Boolean(bridge&&typeof bridge.postMessage==='function');
  const pending=new Map();
  if(isAndroid)bridge.onmessage=event=>{
    try{const result=JSON.parse(event.data),request=pending.get(result.id);if(!request)return;pending.delete(result.id);result.ok?request.resolve(result):request.reject(Object.assign(new Error(result.message||'요청을 완료하지 못했어요.'),{handled:!result.message}));}catch{}
  };
  function request(type,data={}){
    return new Promise((resolve,reject)=>{
      const id=crypto.randomUUID();pending.set(id,{resolve,reject});
      bridge.postMessage(JSON.stringify({id,type,...data}));
    });
  }
  let start;
  let binaryExport=false;
  const whenStarted=new Promise(resolve=>{start=resolve;});
  window.HwasaekApp={isAndroid,canShareImages:isAndroid,canShareLinks:isAndroid,request,whenStarted,start,
  // Look links carry no photo; Android opens its share sheet without an ad.
  shareLink(text,url){return request('shareText',{text,url});},async confirmSave(){
    const result=await request('confirmSave');binaryExport=result.arrayBuffer===true;return result;
  },async confirmShare(){
    // Same rewarded flow as saving; the app then opens Android's share sheet instead of the gallery.
    const result=await request('confirmShare');binaryExport=result.arrayBuffer===true;return result;
  },shareCanvas(canvas){return window.HwasaekApp.saveCanvas(canvas);},saveCanvas(canvas){
    // Transfer the immutable pixels once. Android encodes them while its ad
    // Activity covers this WebView, independent of JavaScript being paused.
    const id=crypto.randomUUID(),header=new TextEncoder().encode(JSON.stringify({id,width:canvas.width,height:canvas.height}));
    const rgba=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    const packet=new Uint8Array(4+header.length+rgba.length);
    new DataView(packet.buffer).setUint32(0,header.length);packet.set(header,4);packet.set(rgba,4+header.length);
    return new Promise((resolve,reject)=>{
      pending.set(id,{resolve,reject});
      try{
        if(binaryExport)bridge.postMessage(packet.buffer);
        else{
          // Compatibility for older WebViews: still encode PNG natively.
          const chunks=[];for(let i=0;i<packet.length;i+=16384)chunks.push(String.fromCharCode(...packet.subarray(i,i+16384)));
          bridge.postMessage(JSON.stringify({id,type:'savePixels',packet:btoa(chunks.join(''))}));
        }
      }catch(error){pending.delete(id);reject(error);}
    });
  }};
  if(isAndroid)document.addEventListener('DOMContentLoaded',()=>{
    // Keep the first-run guides and any required Google consent form from stacking.
    whenStarted.then(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const prepare=()=>request('prepareAds').catch(()=>{}),tour=document.getElementById('onboarding-dialog');
      if(tour?.open)tour.addEventListener('close',prepare,{once:true});else prepare();
    })));
    const help=document.getElementById('show-onboarding');
    help.setAttribute('aria-label','앱 정보 및 사용 방법');
    help.addEventListener('click',event=>{event.stopImmediatePropagation();request('info').catch(()=>{});},true);
  });
})();
