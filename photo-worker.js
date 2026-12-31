/* CPU/WASM inference stays off the UI thread; pixels remain on this device. */
importScripts('face-quality.js','photo-engine.js');
let queue=Promise.resolve(),latest=0;
self.onmessage=({data:{id,bitmap}})=>{
  latest=id;
  queue=queue.then(async()=>{
    try{
      const {edgeWork,...result}=await HwasaekPhotoEngine.prepare(bitmap,progress=>postMessage({id,progress}));
      const transfer=Object.values(result.prepared?.masks||{});
      postMessage({id,result},transfer);
      // The hair edge follows the result, and steps aside as soon as another photo arrives.
      await HwasaekPhotoEngine.sendEdge(id,edgeWork,()=>latest===id);
    }catch(error){postMessage({id,error:error.message||'analysis-error'});postMessage({id,edge:undefined});}
    finally{bitmap.close();}
  });
};
