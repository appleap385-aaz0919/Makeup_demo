/* Explicit RGBA transport avoids transferring GPU-backed ImageBitmap inputs
   between the iOS WebView and its worker. All inference remains on this device. */
importScripts('face-quality.js','photo-engine.js');
let queue=Promise.resolve(),latest=0;
self.onmessage=({data:{id,width,height,rgba}})=>{
  latest=id;
  queue=queue.then(async()=>{
    try{
      const pixels=new ImageData(new Uint8ClampedArray(rgba),width,height);
      const {edgeWork,...result}=await HwasaekPhotoEngine.prepare(pixels,progress=>postMessage({id,progress}));
      postMessage({id,result},Object.values(result.prepared?.masks||{}));
      await HwasaekPhotoEngine.sendEdge(id,edgeWork,()=>latest===id);
    }catch(error){postMessage({id,error:error.message||'analysis-error'});postMessage({id,edge:undefined});}
  });
};
