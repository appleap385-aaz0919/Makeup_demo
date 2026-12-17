/* Explicit RGBA transport avoids transferring GPU-backed ImageBitmap inputs
   between the iOS WebView and its worker. All inference remains on this device. */
importScripts('face-quality.js','photo-engine.js');
let queue=Promise.resolve();
self.onmessage=({data:{id,width,height,rgba}})=>{
  queue=queue.then(async()=>{
    try{
      const pixels=new ImageData(new Uint8ClampedArray(rgba),width,height);
      const result=await HwasaekPhotoEngine.prepare(pixels,progress=>postMessage({id,progress}));
      postMessage({id,result},Object.values(result.prepared?.masks||{}));
    }catch(error){postMessage({id,error:error.message||'analysis-error'});}
  });
};
