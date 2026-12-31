/* On-device inference only. Image pixels are never sent to a remote API. */
(function (root) {
  'use strict';
  const VERSION = '0.10.32';
  const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
  const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  const SEGMENT_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite';
  const localAsset = name => new URL(`vendor/vision/${name}`, (typeof document==='undefined'?location.href:document.baseURI)).href;
  let loading, segmentLoading, faceTask, segmentTask, library, fileset, localAssets = false, attempts = 0;
  const timeout = (promise, ms=45000) => {
    let timer;
    return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('model-timeout')),ms);})]).finally(()=>clearTimeout(timer));
  };
  async function initialize(progress) {
    if (faceTask) return;
    if (loading) return loading;
    loading = (async()=>{
      if (typeof WebAssembly === 'undefined') throw new Error('unsupported-browser');
      progress('얼굴 분석 기능을 준비하고 있어요. 처음에는 모델을 내려받아 시간이 걸릴 수 있어요.');
      const manifest = await fetch(localAsset('ready.json')).catch(()=>null);
      localAssets = Boolean(manifest?.ok);
      const moduleUrl = localAssets ? localAsset('vision_bundle.mjs') : `${CDN}/vision_bundle.mjs`;
      library = await timeout(import(moduleUrl+(attempts++?`?retry=${attempts}`:'')));
      fileset = await library.FilesetResolver.forVisionTasks(localAssets?localAsset('wasm'):`${CDN}/wasm`);
      const task = await timeout(library.FaceLandmarker.createFromOptions(fileset,{
        baseOptions:{modelAssetPath:localAssets?localAsset('face_landmarker.task'):FACE_MODEL,delegate:'CPU'},
        runningMode:'IMAGE',numFaces:3,minFaceDetectionConfidence:.6,minFacePresenceConfidence:.6,
      }));
      faceTask = task;
    })();
    try { await loading; } finally { loading = null; }
  }
  const canvas = (w,h) => typeof document==='undefined'?new OffscreenCanvas(w,h):Object.assign(document.createElement('canvas'),{width:w,height:h});
  async function infer(base, progress=()=>{}) {
    await initialize(progress);
    progress('얼굴 위치와 사진 각도를 확인하고 있어요.');
    let result;
    try { result = faceTask.detect(base); } catch { throw new Error('analysis-error'); }
    const assessment = root.FacePhotoQuality.inspect(result,base.width,base.height);
    if (assessment.status === 'blocked') return {assessment};
    progress('피부와 머리카락 영역을 확인하고 있어요.');
    let segmentation;
    try {
      if (!segmentTask) {
        if(!segmentLoading) segmentLoading = timeout(library.ImageSegmenter.createFromOptions(fileset,{
        baseOptions:{modelAssetPath:localAssets?localAsset('selfie_multiclass.tflite'):SEGMENT_MODEL,delegate:'CPU'},
        runningMode:'IMAGE',outputCategoryMask:true,outputConfidenceMasks:true,
        }));
        try {segmentTask=await segmentLoading;} finally {segmentLoading=null;}
      }
      const segmented = segmentTask.segment(base);
      try {
        segmentation = {data:segmented.categoryMask.getAsUint8Array().slice(),width:segmented.categoryMask.width,height:segmented.categoryMask.height};
        segmentation.hairConfidence=segmented.confidenceMasks?.[1]?.getAsFloat32Array().slice();
        segmentation.skinConfidence=segmented.confidenceMasks?.[3]?.getAsFloat32Array().slice();
      } finally { segmented.close(); }
    } catch {
      assessment.available.foundation = false;
      assessment.available.hair = false;
      assessment.status = 'limited';
      assessment.message = '피부·헤어 기능을 불러오지 못했어요. 다른 메이크업은 사용할 수 있어요. 다시 시도할 수 있어요.';
    }
    if (segmentation) {
      const hairPixels = segmentation.data.reduce((sum,x)=>sum+(x===1?1:0),0);
      if (hairPixels < segmentation.data.length*.002) {
        assessment.available.hair = false;
        assessment.status = 'limited';
        assessment.message = '머리카락 영역이 충분히 보이지 않아 헤어 변경은 꺼두었어요. 다른 메이크업은 사용할 수 있어요.';
      }
    }
    return {assessment,landmarks:result.faceLandmarks[0],segmentation};
  }

  let inferenceWorker,jobId=0;
  const jobs=new Map(),edges=new Map();
  const dropEdges=()=>{for(const give of edges.values())give(undefined);edges.clear();};
  function getWorker(){
    if(inferenceWorker)return inferenceWorker;
    if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined')throw new Error('unsupported-browser');
    inferenceWorker=new Worker(new URL('photo-worker.js',document.baseURI));
    inferenceWorker.onmessage=({data})=>{
      if('edge' in data){const give=edges.get(data.id);edges.delete(data.id);give?.(data.edge);return;}
      const job=jobs.get(data.id);if(!job)return;
      if(data.progress){job.progress(data.progress);return;}
      jobs.delete(data.id);clearTimeout(job.timer);
      data.error?job.reject(new Error(data.error)):job.resolve(data.result);
    };
    inferenceWorker.onerror=()=>{
      inferenceWorker.terminate();inferenceWorker=null;
      for(const job of jobs.values()){clearTimeout(job.timer);job.reject(new Error('analysis-error'));}jobs.clear();dropEdges();
    };
    return inferenceWorker;
  }
  async function analyze(image,progress=()=>{},isCurrent=()=>true){
    const scale=Math.min(1,1600/Math.max(image.naturalWidth,image.naturalHeight));
    const base=canvas(Math.round(image.naturalWidth*scale),Math.round(image.naturalHeight*scale));
    base.getContext('2d').drawImage(image,0,0,base.width,base.height);
    const worker=getWorker(),bitmap=await createImageBitmap(base),id=++jobId;
    if(!isCurrent()){bitmap.close();throw new Error('cancelled');}
    let early=null; // the edge may arrive while masks are still being copied
    const result=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{
        worker.terminate();inferenceWorker=null;
        for(const job of jobs.values()){clearTimeout(job.timer);job.reject(new Error('model-timeout'));}jobs.clear();dropEdges();
      },180000);
      edges.set(id,edge=>{early={edge};});
      jobs.set(id,{resolve,reject,timer,progress:message=>{if(isCurrent())progress(message);}});
      worker.postMessage({id,bitmap},[bitmap]);
    });
    if(!isCurrent()){
      for(const bitmap of Object.values(result.prepared?.masks||{}))bitmap.close();
      throw new Error('cancelled');
    }
    if(result.assessment.status==='blocked')return result;
    // Heavy mask preparation runs in the worker too. Reattach its small metadata and
    // copy one transferable mask per turn so guide buttons can keep processing input.
    const renderer=Object.assign(Object.create(Renderer.prototype),result.prepared.metadata,{base,masks:{},colored:canvas(base.width,base.height),fiberLayers:{}});
    try{
      for(const [name,bitmap] of Object.entries(result.prepared.masks)){
        if(!isCurrent())throw new Error('cancelled');
        const mask=canvas(bitmap.width,bitmap.height);mask.getContext('2d').drawImage(bitmap,0,0);renderer.masks[name]=mask;
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }finally{for(const bitmap of Object.values(result.prepared.masks))bitmap.close();}
    if(!isCurrent())throw new Error('cancelled');
    if(early){if(early.edge!==undefined)renderer.edge=early.edge;renderer.edgeReady=Promise.resolve();}
    else{renderer.edgePending=true;renderer.edgeReady=new Promise(resolve=>edges.set(id,edge=>{renderer.receiveEdge(edge);resolve();}));}
    return {assessment:result.assessment,renderer};
  }

  const LIP_OUT = [61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146];
  const LIP_IN = [78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95];
  // Hair at the face is darker, as roots are: how far the photo's strands drop, how much the dye itself dims, and how thin the finest hairs get.
  const EDGE_SHADE=.85,EDGE_DIM=.2,EDGE_THIN=.35;
  const EYES = [[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],[362,382,381,380,374,373,390,249,263,466,388,387,386,385,384,398]];
  const UPPER = [[33,246,161,160,159,158,157,173,133],[263,466,388,387,386,385,384,398,362]];
  const LOWER = [[33,7,163,144,145,153,154,155,133],[263,249,390,373,374,380,381,382,362]];
  const BROWS = [[70,63,105,66,107,55,65,52,53,46],[336,296,334,293,300,276,283,282,295,285]];
  const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
  const smooth=(a,b,n)=>{const t=clamp((n-a)/(b-a));return t*t*(3-2*t);};
  const HAIR_STYLES=['solid','ombre','root','underneath','split'];
  // Oklab (Björn Ottosson) for bright hair and brow colors.
  const WARM_SHIFT=35*Math.PI/180;
  const toLinear=c=>{c/=255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);};
  const toSrgb=c=>clamp(c<=.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-.055)*255;
  const toOklab=([red,green,blue])=>{
    const r=toLinear(red),g=toLinear(green),b=toLinear(blue);
    const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
    return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];
  };
  const fromOklab=(L,a,b)=>{
    const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;
    return [toSrgb(4.0767416621*l-3.3077115913*m+.2309699292*s),toSrgb(-1.2684380046*l+2.6097574011*m-.3413193965*s),toSrgb(-.0041960863*l-.7034186147*m+1.707614701*s)];
  };
  const hexLightness=hex=>{const value=parseInt(hex.slice(1),16);return (((value>>16)&255)*.2126+((value>>8)&255)*.7152+(value&255)*.0722)/255;};
  function sampleGrid(data,w,h,x,y){
    x=clamp(x,0,w-1);y=clamp(y,0,h-1);const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,nx=Math.min(w-1,ix+1),ny=Math.min(h-1,iy+1);
    return (data[iy*w+ix]*(1-fx)+data[iy*w+nx]*fx)*(1-fy)+(data[ny*w+ix]*(1-fx)+data[ny*w+nx]*fx)*fy;
  }
  function boxMean(data,w,h,r){
    const horizontal=new Float32Array(data.length),out=new Float32Array(data.length);
    for(let y=0;y<h;y++){
      let sum=0;for(let x=0;x<=Math.min(r,w-1);x++)sum+=data[y*w+x];
      for(let x=0;x<w;x++){horizontal[y*w+x]=sum/(Math.min(w-1,x+r)-Math.max(0,x-r)+1);if(x-r>=0)sum-=data[y*w+x-r];if(x+r+1<w)sum+=data[y*w+x+r+1];}
    }
    const sums=new Float64Array(w);
    for(let y=0;y<=Math.min(r,h-1);y++)for(let x=0,i=y*w;x<w;x++,i++)sums[x]+=horizontal[i];
    for(let y=0;y<h;y++){
      const count=Math.min(h-1,y+r)-Math.max(0,y-r)+1,at=y*w,gone=y-r>=0?(y-r)*w:-1,next=y+r+1<h?(y+r+1)*w:-1;
      for(let x=0;x<w;x++){out[at+x]=sums[x]/count;if(gone>=0)sums[x]-=horizontal[gone+x];if(next>=0)sums[x]+=horizontal[next+x];}
    }
    return out;
  }
  function curve(ctx, points, close=true) {
    if (!points.length) return;
    ctx.moveTo(points[0].x,points[0].y);
    for (let i=1;i<points.length-1;i++) ctx.quadraticCurveTo(points[i].x,points[i].y,(points[i].x+points[i+1].x)/2,(points[i].y+points[i+1].y)/2);
    const last = points[points.length-1]; ctx.lineTo(last.x,last.y);
    if(close)ctx.closePath();
  }
  class Renderer {
    constructor(base,landmarks,segmentation,available) {
      this.base = base; this.available = available;
      this.points = landmarks.map(p=>({x:p.x*base.width,y:p.y*base.height}));
      this.masks = {};
      const p = this.points;
      const eyeLeft = {x:(p[33].x+p[133].x)/2,y:(p[33].y+p[133].y)/2};
      const eyeRight = {x:(p[263].x+p[362].x)/2,y:(p[263].y+p[362].y)/2};
      this.unit = Math.hypot(eyeRight.x-eyeLeft.x,eyeRight.y-eyeLeft.y);
      this.up = {x:(eyeRight.y-eyeLeft.y)/this.unit,y:-(eyeRight.x-eyeLeft.x)/this.unit};
      this.makeMask('lip',ctx=>{ctx.beginPath();curve(ctx,LIP_OUT.map(i=>p[i]));curve(ctx,LIP_IN.map(i=>p[i]));ctx.fill('evenodd');},.65);
      // Exclude the eye opening after feathering so blur cannot spill into it.
      this.makeMask('eyeExclusion',ctx=>{
        ctx.lineWidth=Math.max(2,this.unit*.012);ctx.lineJoin='round';
        for(const indices of EYES){ctx.beginPath();ctx.moveTo(p[indices[0]].x,p[indices[0]].y);for(const i of indices.slice(1))ctx.lineTo(p[i].x,p[i].y);ctx.closePath();ctx.fill();ctx.stroke();}
      },0);
      this.makeMask('eyeOpening',ctx=>{ctx.beginPath();for(const indices of EYES)curve(ctx,indices.map(i=>p[i]));ctx.fill();},0);
      this.eyeAngle = Math.atan2(eyeRight.y-eyeLeft.y,eyeRight.x-eyeLeft.x);
      this.makeBrowMask();
      this.irises=[[468,469,470,471,472],[473,474,475,476,477]].map(indices=>{
        if(indices.some(i=>!p[i]||!Number.isFinite(p[i].x)||!Number.isFinite(p[i].y)))return null;
        const [center,a,b,c,d]=indices.map(i=>p[i]);
        return {center,rx:Math.hypot(a.x-c.x,a.y-c.y)/2,ry:Math.hypot(b.x-d.x,b.y-d.y)/2};
      });
      this.lensAvailable=Boolean(available.eyes)&&this.irises.every(iris=>iris&&iris.rx>2&&iris.ry>2&&iris.rx<this.unit*.16&&iris.ry<this.unit*.16&&this.masks.eyeOpening.getContext('2d').getImageData(Math.round(iris.center.x),Math.round(iris.center.y),1,1).data[3]>128);
      if(this.lensAvailable)this.makeLensMasks();
      this.maskSettings = {};
      // Local contrast is only a placement cue, not a learned aegyo-sal detector.
      this.aegyoFit = this.fitAegyo();
      if(segmentation){
        const categoryMask = category=>{
          const small=canvas(segmentation.width,segmentation.height),ctx=small.getContext('2d'),pixels=ctx.createImageData(small.width,small.height);
          segmentation.data.forEach((label,i)=>{if(label===category){pixels.data[i*4]=255;pixels.data[i*4+1]=255;pixels.data[i*4+2]=255;pixels.data[i*4+3]=255;}});
          ctx.putImageData(pixels,0,0);return small;
        };
        this.makeHairMask(segmentation);
        this.trimBrowByHair();
        this.makeMask('foundation',ctx=>{
          ctx.drawImage(categoryMask(3),0,0,base.width,base.height);
          ctx.globalCompositeOperation='destination-out';ctx.beginPath();
          for(const indices of [...EYES,...BROWS,LIP_OUT])curve(ctx,indices.map(i=>p[i]));
          ctx.fill();
        },1.1);
      }
      this.colored=canvas(base.width,base.height);
      this.fiberLayers={};
    }
    makeHairMask(segmentation){
      const started=performance.now(),{width,height}=this.base,scale=Math.min(1,640/Math.max(width,height)),w=Math.round(width*scale),h=Math.round(height*scale);
      const guideCanvas=canvas(w,h);guideCanvas.getContext('2d').drawImage(this.base,0,0,w,h);
      const rgb=guideCanvas.getContext('2d').getImageData(0,0,w,h).data;
      const guide=new Float32Array(w*h),prob=new Float32Array(w*h),squared=new Float32Array(w*h),product=new Float32Array(w*h);
      const hair=segmentation.hairConfidence||Float32Array.from(segmentation.data,v=>v===1?1:0),skin=segmentation.skinConfidence||Float32Array.from(segmentation.data,v=>v===3?1:0);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=y*w+x,j=i*4,I=(rgb[j]*.2126+rgb[j+1]*.7152+rgb[j+2]*.0722)/255;
        guide[i]=I;prob[i]=sampleGrid(hair,segmentation.width,segmentation.height,(x+.5)*segmentation.width/w-.5,(y+.5)*segmentation.height/h-.5);squared[i]=I*I;product[i]=I*prob[i];
      }
      // A small guided filter follows source-image edges, rather than blurring tint across skin.
      const r=5,meanI=boxMean(guide,w,h,r),meanP=boxMean(prob,w,h,r),meanII=boxMean(squared,w,h,r),meanIP=boxMean(product,w,h,r),a=new Float32Array(w*h),b=new Float32Array(w*h);
      for(let i=0;i<a.length;i++){a[i]=(meanIP[i]-meanI[i]*meanP[i])/(Math.max(0,meanII[i]-meanI[i]*meanI[i])+.0025);b[i]=meanP[i]-a[i]*meanI[i];}
      const meanA=boxMean(a,w,h,r),meanB=boxMean(b,w,h,r),mask=canvas(width,height),ctx=mask.getContext('2d'),pixels=ctx.createImageData(width,height),source=this.base.getContext('2d').getImageData(0,0,width,height).data;
      let protectedSkin=0,softPixels=0;const rows=new Float32Array(height);
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const i=(y*width+x)*4,gx=(x+.5)*w/width-.5,gy=(y+.5)*h/height-.5,sx=(x+.5)*segmentation.width/width-.5,sy=(y+.5)*segmentation.height/height-.5;
        const I=(source[i]*.2126+source[i+1]*.7152+source[i+2]*.0722)/255,hc=sampleGrid(hair,segmentation.width,segmentation.height,sx,sy),sc=sampleGrid(skin,segmentation.width,segmentation.height,sx,sy);
        let alpha=Math.pow(clamp((sampleGrid(meanA,w,h,gx,gy)*I+sampleGrid(meanB,w,h,gx,gy)-.04)/.92),1.15);
        alpha*=smooth(.015,.18,hc)*(1-smooth(.55,.95,sc)*(1-hc));
        if(sc>.85&&hc<.15){alpha=0;protectedSkin++;}
        const byte=Math.round(alpha*255);if(byte>0){pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=255;pixels.data[i+3]=byte;rows[y]+=alpha;if(byte<255)softPixels++;}
      }
      ctx.putImageData(pixels,0,0);this.masks.hair=mask;this.measureHair(rows);
      this.hairQuality={mode:segmentation.hairConfidence?'confidence-guided':'category-guided',workingSize:[w,h],protectedSkin,softPixels,milliseconds:Math.round(performance.now()-started)};
    }
    // Where hair meets skin, the soft hair mask covers forehead and misses fine hairs. These small maps
    // say what the bare skin and the hair there look like, so a pixel's darkness tells how much hair it
    // holds. Kept at low resolution (they are smooth) and made once per photo.
    hairEdge(){
      if(this.edge===undefined){
        // The worker is still on it: show the plain soft edge for now rather than freeze the screen.
        if(this.edgePending){this.edgeWanted=true;return null;}
        const work=this.makeEdge();let step;do step=work.next();while(!step.done);this.edge=step.value;
      }
      return this.edge;
    }
    // For pictures that leave the screen: wait for the edge, but never for long.
    settled(limit=4000){return this.edgePending?Promise.race([this.edgeReady,new Promise(resolve=>setTimeout(resolve,limit))]):Promise.resolve();}
    // undefined means the worker gave up; the edge is then made here when a light color first needs it.
    receiveEdge(edge){
      this.edgePending=false;if(edge!==undefined)this.edge=edge;
      if(this.edgeWanted){this.fiberLayers={};this.onEdge?.();}
    }
    *makeEdge(){
      const hairMask=this.masks.hair,skinMask=this.masks.foundation;if(!hairMask||!skinMask)return null;
      const {width,height}=this.base,k=Math.min(1,440/Math.max(width,height)),w=Math.round(width*k),h=Math.round(height*k),n=w*h,u=this.unit*k;
      const small=image=>{const t=canvas(w,h),g=t.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(image,0,0,w,h);return g.getImageData(0,0,w,h).data;};
      const px=small(this.base),hairPx=small(hairMask),skinPx=small(skinMask),L=new Float32Array(n),hair=new Float32Array(n),bare=new Float32Array(n);
      for(let i=0,j=0;i<n;i++,j+=4){L[i]=(px[j]*.2126+px[j+1]*.7152+px[j+2]*.0722)/255;hair[i]=hairPx[j+3]/255;bare[i]=skinPx[j+3]/255;}
      const r=v=>Math.max(1,Math.round(u*v)),twice=(a,v)=>boxMean(boxMean(a,w,h,r(v)),w,h,r(v)),close=boxMean(hair,w,h,r(.05));yield;
      let sum=0,count=0;for(let i=0;i<n;i++)if(bare[i]>.95&&close[i]<.03){sum+=L[i];count++;}
      if(count<60)return null;const mean=sum/count,clear=new Float32Array(n),solid=new Float32Array(n);
      for(let i=0;i<n;i++){clear[i]=bare[i]>.95&&close[i]<.03&&L[i]>mean*.72?1:0;solid[i]=hair[i]>.97?1:0;}
      const spread=(values,weight,v,fallback,under=twice(weight,v))=>{const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=values(i)*weight[i];const top=twice(a,v);for(let i=0;i<n;i++)top[i]=(top[i]+fallback*1e-4)/(under[i]+1e-4);return top;};
      const clearCount=clear.reduce((a,b)=>a+b,0),bareUnder=twice(clear,.13);yield;
      const flat=[0,1,2].map(c=>{let t=0;for(let i=0;i<n;i++)if(clear[i])t+=px[i*4+c];return t/Math.max(1,clearCount);});
      const skin=[];for(const c of [0,1,2]){skin.push(spread(i=>px[i*4+c],clear,.13,flat[c],bareUnder));yield;}
      let darkSum=0,darkCount=0;for(let i=0;i<n;i++)if(solid[i]){darkSum+=L[i];darkCount++;}
      const dark=spread(i=>L[i],solid,.045,darkCount?darkSum/darkCount:.15),outer=twice(hair,.045),inner=boxMean(hair,w,h,r(.03));yield;
      // The whole face counts as skin beside hair, brows and eyes included, so the edge does not break next to them.
      const oval=canvas(w,h),og=oval.getContext('2d');og.scale(k,k);og.beginPath();curve(og,root.FacePhotoQuality.OVAL.map(i=>this.points[i]));og.fill();
      const face=og.getImageData(0,0,w,h).data;
      const open=new Float32Array(n);for(let i=0;i<n;i++)open[i]=close[i]<.05&&(clear[i]||face[i*4+3]>127)?1:0;
      const reach=twice(open,.17);yield;
      // Below the eyes hair lies in the shadow of the face: a bright pixel on that line is skin mixed in, not a lit strand.
      const mid=this.points[168],chin=this.points[152],drop=Math.hypot(chin.x-mid.x,chin.y-mid.y)||1,ax=(chin.x-mid.x)/drop,ay=(chin.y-mid.y)/drop;
      const low=new Float32Array(n);for(let y=0;y<h;y++)for(let x=0;x<w;x++)low[y*w+x]=smooth(.3,.75,((x/k-mid.x)*ax+(y/k-mid.y)*ay)/this.unit);
      yield;
      const span=r(.03),row=new Float32Array(n),top=new Float32Array(n);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){let m=0;for(let q=Math.max(0,x-span);q<=Math.min(w-1,x+span);q++)m=Math.max(m,L[y*w+q]);row[y*w+x]=m;}
      yield;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){let m=0;for(let q=Math.max(0,y-span);q<=Math.min(h-1,y+span);q++)m=Math.max(m,row[q*w+x]);top[y*w+x]=m;}
      yield;
      // The darkest spot close by: skin glimpsed between strands belongs to the lock, not to the forehead.
      const step=Math.max(1,Math.round(u*.012)),line=new Float32Array(n),least=new Float32Array(n);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=1;for(let q=Math.max(0,x-step);q<=Math.min(w-1,x+step);q++)v=Math.min(v,L[y*w+q]);line[y*w+x]=v;}
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=1;for(let q=Math.max(0,y-step);q<=Math.min(h-1,y+step);q++)v=Math.min(v,line[q*w+x]);least[y*w+x]=v;}
      yield;
      // Local lightness of the hair alone, without the skin between strands.
      const hairy=new Float32Array(n);for(let i=0;i<n;i++){const bareL=(skin[0][i]*.2126+skin[1][i]*.7152+skin[2][i]*.0722)/255,part=clamp((bareL-L[i])/Math.max(.05,bareL-dark[i]));hairy[i]=Math.max(hair[i]>.97?1:0,part*part*part)*smooth(.02,.16,outer[i]);}
      const strands=spread(i=>L[i],hairy,.02,darkCount?darkSum/darkCount:.15);yield;
      // Where hair crosses the corner of an eye, lashes and strands cannot be told apart: fade to the plain soft mask there. Tied-back hair that stays clear of the eye keeps its edge.
      const eye=new Float32Array(n),corners=[33,263].map(i=>{
        const q=this.points[i],cx=q.x*k,cy=q.y*k,span=u*.12;let touch=0;
        for(let y=Math.max(0,Math.floor(cy-span));y<=Math.min(h-1,cy+span);y++)for(let x=Math.max(0,Math.floor(cx-span));x<=Math.min(w-1,cx+span);x++)touch=Math.max(touch,hair[y*w+x]);
        return {x:q.x,y:q.y,touch:smooth(.2,.7,touch)};
      });
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){let near=0;for(const q of corners)if(q.touch)near=Math.max(near,q.touch*(1-smooth(.14,.46,Math.hypot(x/k-q.x,y/k-q.y)/this.unit)));eye[y*w+x]=near;}
      yield;
      const edge={w,h,k,eye,skin,dark,reach,low,depth:twice(hair,.075),soft:boxMean(least,w,h,1),outer,inner,ceiling:boxMean(top,w,h,span),mean:strands};yield;
      const m=hairMask.getContext('2d').getImageData(0,0,width,height).data,box=this.maskBox(hairMask,m,Math.ceil(this.unit*.14));if(!box)return null;
      yield;
      return yield* this.edgePixels(edge,m,width,box,this.base.getContext('2d').getImageData(box.x,box.y,box.w,box.h).data);
    }
    maskBox(mask,m,pad=0){
      let minX=mask.width,minY=mask.height,maxX=-1,maxY=-1;
      for(let y=0;y<mask.height;y++)for(let x=0,i=y*mask.width*4+3;x<mask.width;x++,i+=4)if(m[i]){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;maxY=y;}
      if(maxX<minX)return null;
      minX=Math.max(0,minX-pad);minY=Math.max(0,minY-pad);
      return {x:minX,y:minY,w:Math.min(mask.width-1,maxX+pad)-minX+1,h:Math.min(mask.height-1,maxY+pad)-minY+1};
    }
    // What each pixel near the edge is made of. None of it depends on the chosen color, so it is worked out once per photo.
    *edgePixels(edge,m,maskWidth,{x:minX,y:minY,w:width,h:height},source){
      let spot=new Int32Array(65536),info=new Float32Array(65536*8),count=0;const {w,h,k}=edge;let i00=0,i10=0,i01=0,i11=0,a=0,b=0,c=0,d=0;
      const at=map=>map[i00]*a+map[i10]*b+map[i01]*c+map[i11]*d;
      for(let y=0;y<height;y++){
        if(y%12===11)yield;
        if(count+width>spot.length){const s=new Int32Array(spot.length*2),i=new Float32Array(info.length*2);s.set(spot);i.set(info);spot=s;info=i;}
        const ey=clamp((y+minY+.5)*k-.5,0,h-1),y0=Math.floor(ey),y1=Math.min(h-1,y0+1),fy=ey-y0;
        for(let x=0;x<width;x++){
          const ex=clamp((x+minX+.5)*k-.5,0,w-1),x0=Math.floor(ex),x1=Math.min(w-1,x0+1),fx=ex-x0;
          i00=y0*w+x0;if(edge.reach[i00]<.001)continue;i10=y0*w+x1;i01=y1*w+x0;i11=y1*w+x1;a=(1-fx)*(1-fy);b=fx*(1-fy);c=(1-fx)*fy;d=fx*fy;
          const band=smooth(.002,.05,at(edge.reach))*(1-.9*at(edge.eye));if(!band)continue;
          const p=y*width+x,j=p*4,alpha=m[((y+minY)*maskWidth+x+minX)*4+3]/255,near=smooth(.03,.3,at(edge.outer));if(!alpha&&near<.01)continue;
          const level=source[j]*.2126+source[j+1]*.7152+source[j+2]*.0722,skin=[at(edge.skin[0]),at(edge.skin[1]),at(edge.skin[2])],bare=skin[0]*.2126+skin[1]*.7152+skin[2]*.0722,dark=Math.max(6,Math.min(at(edge.dark)*255,bare-25));
          // The soft mask fades well inside the hair, which leaves real strands half dyed: a blurred band. A pixel in the
          // mask that is clearly darker than the skin is hair, so it gets the full dye from its own lightness, exactly
          // like the hair further in. That includes hair falling in front of an eye or a brow.
          // A lit strand drops out of the pixel-exact mask, so the mask around it speaks for it.
          const held=Math.max(alpha,at(edge.inner)*.9),rim=1-smooth(.4,.97,at(edge.depth)),darker=smooth(.06,.4+EDGE_THIN*rim,1-Math.min(level,at(edge.soft)*255)/bare),mask=at(edge.low),firm=Math.max(smooth(.6,.95,alpha)*(1-rim*(1-darker)),smooth(.08,.42,held)*darker,smooth(.12,.45,held)*.9*smooth(.1,.36,1-at(edge.soft)*255/bare));
          // By the cheeks and jaw the soft mask already falls off the way the face's shadow does.
          const trust=firm+(alpha-firm)*mask;
          // Finer hairs past the mask are a mix of hair and skin. Smooth shade stays shade: they are judged against the brightest skin close by.
          const shade=Math.max(dark+20,bare*.3+Math.min(bare,at(edge.ceiling)*255)*.7),tone=shade/bare,fine=clamp((shade-level)/(shade-dark))*near*(1-mask),cover=Math.max(trust,fine);
          // Lightening flattens dark hair, so strands in the shaded edge get some of their contrast back.
          const around=Math.max(6,at(edge.mean)*255),own=level*Math.pow(clamp(level/around,.6,1.6),.6),lit=Math.min(own,Math.min(around,dark*1.3)*(1.1-.2*at(edge.low))+255*smooth(.55,1,alpha));
          const strand=clamp(dark+(lit-dark)*trust,dark*.4,255)*(1-EDGE_SHADE*rim),shown=Math.max(trust,smooth(.04,.6,fine));
          const q=count*8;spot[count++]=p;info[q]=band;info[q+1]=cover;info[q+2]=strand;info[q+3]=(alpha*(1-band)+shown*band)*255;info[q+4]=skin[0]*tone;info[q+5]=skin[1]*tone;info[q+6]=skin[2]*tone;info[q+7]=EDGE_DIM*rim;
        }
      }
      return {spot:spot.slice(0,count),info:info.slice(0,count*8)};
    }
    tintBrightFiber(ctx,name,color,strength,key=name){
      if(!strength)return;
      let layer=this.fiberLayers[key];
      if(layer?.hex!==color.hex){
        const mask=this.masks[name],m=mask.getContext('2d').getImageData(0,0,mask.width,mask.height).data;
        const edge=name==='hair'?this.hairEdge():null,box=this.maskBox(mask,m,edge?Math.ceil(this.unit*.14):0);if(!box)return;
        const {x:minX,y:minY,w:width,h:height}=box,source=this.base.getContext('2d').getImageData(minX,minY,width,height).data,histogram=new Float32Array(256);
        let total=0;
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){
          const j=(y*width+x)*4,alpha=m[((y+minY)*mask.width+x+minX)*4+3]/255;
          if(alpha>.1){const l=Math.round(source[j]*.2126+source[j+1]*.7152+source[j+2]*.0722),weight=alpha*alpha;histogram[l]+=weight;total+=weight;}
        }
        let median=0,cumulative=0;while(median<255&&(cumulative+=histogram[median])<total*.5)median++;
        const reference=clamp(median/255,.05,.8),channels=[1,3,5].map(offset=>parseInt(color.hex.slice(offset,offset+2),16)),target=(channels[0]*.2126+channels[1]*.7152+channels[2]*.0722)/255;
        const desired=Math.max(reference,target*.84),floor=Math.max(.22,.45-target*.25),gamma=clamp(Math.log(desired)/Math.log(reference),floor,1);
        // Paint in Oklab so lightness follows perception: a yellow laid at a low sRGB value reads as
        // olive. Strands darker than the target lean a little towards orange, as real blonde does.
        // The painted color depends only on the source luminance, so one table of 256 covers every pixel.
        const [targetL,targetA,targetB]=toOklab(channels),targetC=Math.hypot(targetA,targetB),targetH=Math.atan2(targetB,targetA);
        const table=new Uint8ClampedArray(256*3);
        for(let level=0;level<256;level++){
          const lightness=Math.cbrt(Math.pow(level/255,gamma)),ratio=lightness/targetL;
          const chroma=targetC*Math.min(1,ratio)*(ratio>1?clamp((1-lightness)/Math.max(.01,1-targetL)):1),hue=targetH-WARM_SHIFT*clamp(1-ratio);
          table.set(fromOklab(lightness,chroma*Math.cos(hue),chroma*Math.sin(hue)),level*3);
        }
        const painted=canvas(width,height),paint=painted.getContext('2d'),pixels=paint.createImageData(width,height);
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){
          const j=(y*width+x)*4,alpha=m[((y+minY)*mask.width+x+minX)*4+3];if(!alpha)continue;
          const k=Math.round(source[j]*.2126+source[j+1]*.7152+source[j+2]*.0722)*3;
          pixels.data[j]=table[k];pixels.data[j+1]=table[k+1];pixels.data[j+2]=table[k+2];pixels.data[j+3]=alpha;
        }
        if(edge){
          // Dye only the share of each edge pixel that is hair; the rest stays the skin under it.
          const {spot,info}=edge;
          for(let i=0,q=0;i<spot.length;i++,q+=8){
            const j=spot[i]*4,k=Math.round(source[j]*.2126+source[j+1]*.7152+source[j+2]*.0722)*3,band=info[q],cover=info[q+1],strand=info[q+2],low=Math.floor(strand),part=strand-low,t=low*3,u=Math.min(255,low+1)*3;
            for(let c=0;c<3;c++)pixels.data[j+c]=table[k+c]*(1-band)+(info[q+4+c]*(1-cover)+(table[t+c]*(1-part)+table[u+c]*part)*(1-info[q+7]*(.88+.14*c))*cover)*band;
            pixels.data[j+3]=info[q+3];
          }
        }
        paint.putImageData(pixels,0,0);layer={hex:color.hex,image:painted,x:minX,y:minY};this.fiberLayers[key]=layer;
      }
      ctx.save();ctx.globalAlpha=strength;ctx.drawImage(layer.image,layer.x,layer.y);ctx.restore();
    }
    isFacePoint(x,y){
      const ctx=this.base.getContext('2d');ctx.beginPath();curve(ctx,root.FacePhotoQuality.OVAL.map(i=>this.points[i]));
      return ctx.isPointInPath(x*this.base.width,y*this.base.height);
    }
    makeBrowMask(){
      // Landmarks bound the brow; image contrast keeps the surrounding skin clear.
      this.makeMask('brow',ctx=>{for(const indices of BROWS){ctx.beginPath();curve(ctx,indices.map(i=>this.points[i]));ctx.fill();}},Math.max(.7,this.unit*.004));
      const mask=this.masks.brow,ctx=mask.getContext('2d'),pixels=ctx.getImageData(0,0,mask.width,mask.height);
      const source=this.base.getContext('2d').getImageData(0,0,mask.width,mask.height).data;
      let coverage=0;
      for(const indices of BROWS){
        const padding=Math.ceil(Math.max(.7,this.unit*.004)*4)+2;
        const points=indices.map(i=>this.points[i]),minX=Math.max(0,Math.floor(Math.min(...points.map(p=>p.x))-padding)),maxX=Math.min(mask.width-1,Math.ceil(Math.max(...points.map(p=>p.x))+padding));
        const minY=Math.max(0,Math.floor(Math.min(...points.map(p=>p.y))-padding)),maxY=Math.min(mask.height-1,Math.ceil(Math.max(...points.map(p=>p.y))+padding));
        const luminance=i=>source[i]*.2126+source[i+1]*.7152+source[i+2]*.0722;
        const levels=[];
        for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){const i=(y*mask.width+x)*4;if(pixels.data[i+3]>30)levels.push(luminance(i));}
        levels.sort((a,b)=>a-b);const skin=levels[Math.floor(levels.length*.88)]??180;
        for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
          const i=(y*mask.width+x)*4;
          const contrast=Math.max(0,Math.min(1,(skin-luminance(i)-10)/65));
          pixels.data[i+3]*=Math.pow(contrast,1.5);coverage+=pixels.data[i+3]/255;
        }
      }
      ctx.putImageData(pixels,0,0);this.browAvailable=coverage>this.unit*this.unit*.0003;
    }
    measureHair(rows){
      // Top and bottom of the hair, ignoring the outer 1% on each side so stray pixels do not count.
      const total=rows.reduce((sum,value)=>sum+value,0),p=this.points;
      let top=0,bottom=rows.length-1,acc=0;
      for(let y=0;y<rows.length;y++){acc+=rows[y];if(acc>total*.01){top=y;break;}}
      acc=0;for(let y=rows.length-1;y>=0;y--){acc+=rows[y];if(acc>total*.01){bottom=y;break;}}
      const forehead=p[10].y,chin=p[152].y,eyes=(p[33].y+p[263].y)/2;
      this.hairExtent={top,bottom,forehead,chin,eyes,total:Math.round(total)};
      // Gradient and underneath two-tone need hair that falls clearly below the chin.
      this.hairLong=total>0&&bottom>chin+(chin-forehead)*.3;
    }
    hairRegion(style,hair){
      // Alpha marks where the first color shows; the second color fills the rest of the hair.
      const {width,height}=this.base,e=this.hairExtent,p=this.points,key=[style,hair.position,hair.blend,width,height].join('/');
      if(this.regionKey===key)return this.region;
      const region=this.region&&this.region.width===width&&this.region.height===height?this.region:canvas(width,height),ctx=region.getContext('2d');
      ctx.clearRect(0,0,width,height);ctx.globalCompositeOperation='source-over';
      const position=clamp((Number.isFinite(hair.position)?hair.position:45)/100),blend=clamp((Number.isFinite(hair.blend)?hair.blend:60)/100);
      const length=Math.max(1,e.bottom-e.top),start=e.eyes+(e.bottom-e.eyes)*position;
      if(style==='ombre'){
        const end=Math.min(e.bottom+1,start+length*(.05+.55*blend)),g=ctx.createLinearGradient(0,start,0,end);
        g.addColorStop(0,'#000');g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
      }else if(style==='root'){
        // The second color is the root band; position sets how far it reaches.
        // Grown-out roots fade over a few centimetres, so the band blends rather than stops.
        const reach=e.top+(e.chin-e.top)*(.1+.5*position),soft=(e.chin-e.top)*.3;
        const g=ctx.createLinearGradient(0,reach-soft*.6,0,reach+soft*.4);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(.5,'rgba(0,0,0,.6)');g.addColorStop(1,'#000');ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
      }else if(style==='underneath'){
        // A crisp line that waves a little with the strands, so it does not look cut with a ruler.
        const soft=Math.max(2,length*.035),amp=length*.014,period=Math.max(40,this.unit*1.4),slice=4;
        for(let x=0;x<width;x+=slice){
          const y=start+amp*Math.sin(x/period*Math.PI*2)+amp*.5*Math.sin(x/period*Math.PI*5.3+1.7);
          const g=ctx.createLinearGradient(0,y-soft,0,y+soft);g.addColorStop(0,'#000');g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.fillRect(x,0,slice,height);
        }
      }else if(style==='split'){
        // The line through the brow centre and the chin follows a tilted head.
        const a=p[168],b=p[152],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,nx=dy/len,ny=-dx/len,soft=this.unit*.04;
        const side=nx<0?-1:1,g=ctx.createLinearGradient(a.x-side*nx*soft,a.y-side*ny*soft,a.x+side*nx*soft,a.y+side*ny*soft);
        g.addColorStop(0,'#000');g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
      }
      this.regionKey=key;this.region=region;return region;
    }
    hairLineY(style,hair){
      const e=this.hairExtent;if(!e)return null;const position=clamp((Number.isFinite(hair.position)?hair.position:45)/100);
      if(style==='root')return e.top+(e.chin-e.top)*(.1+.5*position);
      if(style==='ombre'||style==='underneath')return e.eyes+(e.bottom-e.eyes)*position;
      return null;
    }
    paintHair(ctx,color,intensity,key){
      if(!color)return;const strength=clamp((Number.isFinite(intensity)?intensity:60)/100);
      if(color.category==='블론드'||hexLightness(color.hex)>.63){this.tintBrightFiber(ctx,'hair',color,strength*.95,key);return;}
      this.tint(ctx,'hair',color.hex,strength*.8,'color');this.tint(ctx,'hair',color.hex,strength*.23,'source-over');
    }
    renderHair(ctx,hair){
      if(!this.available.hair||!hair)return;
      const style=HAIR_STYLES.includes(hair.style)?hair.style:'solid',needsLength=style==='ombre'||style==='underneath';
      // One color for solid, and for techniques this photo's hair cannot show; an empty slot keeps the natural hair.
      if(style==='solid'){this.paintHair(ctx,hair.color,hair.intensity,'hair');return;}
      if(needsLength&&!this.hairLong){this.paintHair(ctx,hair.color||hair.color2,hair.color?hair.intensity:hair.intensity2,'hair');return;}
      if(!hair.color&&!hair.color2)return;
      // Paint the first color on a copy, the second on the target, then lay the copy back through the region.
      const {width,height}=this.base;
      const first=this.firstLayer&&this.firstLayer.width===width&&this.firstLayer.height===height?this.firstLayer:canvas(width,height);this.firstLayer=first;
      const f=first.getContext('2d');f.globalCompositeOperation='copy';f.drawImage(ctx.canvas,0,0);f.globalCompositeOperation='source-over';
      this.paintHair(f,hair.color,hair.intensity,'hair');
      this.paintHair(ctx,hair.color2,hair.intensity2,'hair2');
      f.globalCompositeOperation='destination-in';f.drawImage(this.hairRegion(style,hair),0,0);f.globalCompositeOperation='source-over';
      ctx.drawImage(first,0,0);
    }
    // Splits each brow into skin and strands, once per photo: the skin is estimated from around the
    // brow, and a pixel's darkness against it says how much hair covers it. Recoloring then changes
    // only the strands, down to the fine ones at the rim, and keeps their texture.
    browPatches(){
      if(this.brows)return this.brows;
      const ctx=this.base.getContext('2d'),reach=this.unit*.05;
      return this.brows=BROWS.map(indices=>{
        const p=indices.map(i=>this.points[i]),pad=this.unit*.16,x=Math.max(0,Math.floor(Math.min(...p.map(q=>q.x))-pad)),y=Math.max(0,Math.floor(Math.min(...p.map(q=>q.y))-pad));
        const w=Math.min(this.base.width,Math.ceil(Math.max(...p.map(q=>q.x))+pad))-x,h=Math.min(this.base.height,Math.ceil(Math.max(...p.map(q=>q.y))+pad*.7))-y;
        if(w<8||h<8)return null;
        // The landmark shape, widened to take in the rim, with a soft edge made by averaging.
        const shape=canvas(w,h),sc=shape.getContext('2d');sc.translate(-x,-y);sc.fillStyle=sc.strokeStyle='#fff';sc.lineJoin='round';sc.lineWidth=reach*2;sc.beginPath();curve(sc,p);sc.fill();sc.stroke();
        const n=w*h,shapeData=sc.getImageData(0,0,w,h).data,px=ctx.getImageData(x,y,w,h).data,hair=this.masks.hair?this.masks.hair.getContext('2d').getImageData(x,y,w,h).data:null;
        const L=new Float32Array(n),inside=new Float32Array(n),over=new Float32Array(n);
        for(let i=0,j=0;i<n;i++,j+=4){L[i]=(px[j]*.2126+px[j+1]*.7152+px[j+2]*.0722)/255;inside[i]=shapeData[j+3]/255;over[i]=hair?hair[j+3]/255:0;}
        const soft=Math.max(1,Math.round(reach*.6)),edge=boxMean(boxMean(inside,w,h,soft),w,h,soft),near=Math.max(1,Math.round(this.unit*.03)),hairNear=boxMean(over,w,h,near);
        // Skin color under the brow: a wide average of clear skin around it.
        const clear=new Float32Array(n);let sum=0,count=0;for(let i=0;i<n;i++)if(inside[i]<.02&&hairNear[i]<.05){sum+=L[i];count++;}
        if(count<n*.05)return null;const mean=sum/count;for(let i=0;i<n;i++)clear[i]=inside[i]<.02&&hairNear[i]<.05&&L[i]>mean*.82?1:0;
        const wide=Math.max(2,Math.round(this.unit*.11)),spread=a=>boxMean(boxMean(a,w,h,wide),w,h,wide),weight=spread(clear),skin=[0,1,2].map(k=>{const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=clear[i]*px[i*4+k];const m=spread(a);let total=0;for(let i=0;i<n;i++)if(clear[i])total+=px[i*4+k];const flat=total/count;for(let i=0;i<n;i++)m[i]=(m[i]+flat*.002)/(weight[i]+.002);return m;});
        const levels=[];for(let i=0;i<n;i++)if(inside[i]>.98&&hairNear[i]<.1)levels.push(L[i]);
        if(levels.length<30)return null;levels.sort((a,b)=>a-b);const dark=levels[Math.floor(levels.length*.03)];
        // Shade beside the hair is smooth, strands are not: measure against the brightest skin close by, so shade is not hair.
        const span=Math.max(2,Math.round(this.unit*.05)),across=new Float32Array(n),bright=new Float32Array(n);
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){let m=0;for(let k=Math.max(0,i-span);k<=Math.min(w-1,i+span);k++)m=Math.max(m,L[j*w+k]);across[j*w+i]=m;}
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){let m=0;for(let k=Math.max(0,j-span);k<=Math.min(h-1,j+span);k++)m=Math.max(m,across[k*w+i]);bright[j*w+i]=m;}
        const ceiling=boxMean(bright,w,h,span),beside=boxMean(over,w,h,Math.round(this.unit*.08));
        const cover=new Float32Array(n),alpha=new Float32Array(n),fine=boxMean(L,w,h,Math.max(1,Math.round(this.unit*.012))),detail=new Float32Array(n);
        for(let i=0;i<n;i++){
          const s=(skin[0][i]*.2126+skin[1][i]*.7152+skin[2][i]*.0722)/255;
          // Only where hair is close: elsewhere a dense brow has no bare skin in reach.
          const near=smooth(0,.25,beside[i]),local=s+(Math.min(s,ceiling[i]*.97)-s)*near;
          cover[i]=clamp((local-L[i])/Math.max(.08,s-dark));detail[i]=L[i]-fine[i];
          alpha[i]=smooth(.1+.35*near,.85,edge[i])*smooth(.05+.3*near,.24+.35*near,cover[i])*(1-smooth(.06,.3,hairNear[i]));
        }
        const strands=[0,0,0];let hairs=0;for(let i=0;i<n;i++)if(cover[i]>.8&&alpha[i]>.8){hairs++;for(let k=0;k<3;k++)strands[k]+=px[i*4+k];}
        const around=[0,1,2].map(k=>{let t=0;for(let i=0;i<n;i++)if(clear[i])t+=px[i*4+k];return t/count;});
        return {x,y,w,h,skin,cover,alpha,detail,dark,own:toOklab(hairs?strands.map(v=>v/hairs):[60,45,40]),around:toOklab(around)};
      }).filter(Boolean);
    }
    // Strength moves the strands from their own color to the chosen one, as dye does, instead of
    // laying a veil over them: half a blonde over dark brown would turn olive.
    browColor(patch,rgb,strength){
      const [tL,tA,tB]=toOklab(rgb),hue=Math.atan2(tB,tA),chroma=Math.hypot(tA,tB),warm=hue>.6&&hue<2,cool=hue>2||hue<-.9;
      // Brows lighter than the skin read as paint, so the skin sets the upper limit.
      const [oL,oA,oB]=patch.own,L=oL+(Math.min(tL,patch.around[0]*.9)-oL)*strength,ratio=clamp(L/tL);
      // Grays turn blue beside warm skin; real gray hair picks up some of the skin's warmth.
      const glow=(cool?.6:.9)*clamp(1-chroma/.08),C=chroma*ratio*(!cool?1:chroma<.05?.4:.85),h=hue-(warm?WARM_SHIFT*.7*clamp((1-ratio)*2.2):0),mix=Math.min(1,strength*1.5);
      return fromOklab(L,oA+(C*Math.cos(h)+patch.around[1]*glow-oA)*mix,oB+(C*Math.sin(h)+patch.around[2]*glow-oB)*mix);
    }
    paintBrows(ctx,color,strength){
      strength=clamp(strength);if(!strength)return;
      // Too little clear skin around the brows to tell strands apart: a plain tint.
      if(!this.browPatches().length){this.tint(ctx,'brow',color.hex,strength*.95,'color');this.tint(ctx,'brow',color.hex,strength*.28,'source-over');return;}
      const key=`${color.hex}/${strength}`;
      if(this.browLayer?.key!==key){
        const rgb=[1,3,5].map(k=>parseInt(color.hex.slice(k,k+2),16));
        this.browLayer={key,parts:this.browPatches().map(b=>{
          const image=canvas(b.w,b.h),g=image.getContext('2d'),out=g.createImageData(b.w,b.h),hair=this.browColor(b,rgb,strength),light=(hair[0]*.2126+hair[1]*.7152+hair[2]*.0722)/255;
          for(let i=0,j=0;i<b.w*b.h;i++,j+=4){
            if(b.alpha[i]<.004)continue;
            const a=b.cover[i],s=(b.skin[0][i]*.2126+b.skin[1][i]*.7152+b.skin[2][i]*.0722)/255;
            // Hair close to the skin's own lightness would lose its strands, so their fine relief is added back.
            const relief=b.detail[i]*255*(.3+.7*clamp(1-Math.abs(s-light)/Math.max(.08,s-b.dark)));
            for(let k=0;k<3;k++)out.data[j+k]=clamp(b.skin[k][i]*(1-a)+hair[k]*a+relief,0,255);
            out.data[j+3]=b.alpha[i]*255;
          }
          g.putImageData(out,0,0);return {image,x:b.x,y:b.y};
        })};
      }
      // A faint setting eases in, so the slider starts from the untouched photo.
      ctx.save();ctx.globalAlpha=smooth(0,.2,strength);for(const part of this.browLayer.parts)ctx.drawImage(part.image,part.x,part.y);ctx.restore();
    }
    trimBrowByHair(){
      // Hair near the temples is as dark as a brow tail, so the brow shape alone would tint it.
      const brow=this.masks.brow,hair=this.masks.hair;if(!brow||!hair)return;
      const ctx=brow.getContext('2d');ctx.save();ctx.globalCompositeOperation='destination-out';ctx.drawImage(hair,0,0);ctx.restore();
      // Count only around the brows; the rest of the mask is empty.
      const points=BROWS.flat().map(i=>this.points[i]),pad=Math.ceil(this.unit*.1);
      const x=Math.max(0,Math.floor(Math.min(...points.map(p=>p.x))-pad)),y=Math.max(0,Math.floor(Math.min(...points.map(p=>p.y))-pad));
      const w=Math.min(brow.width,Math.ceil(Math.max(...points.map(p=>p.x))+pad))-x,h=Math.min(brow.height,Math.ceil(Math.max(...points.map(p=>p.y))+pad))-y;
      if(w<=0||h<=0)return;
      const data=ctx.getImageData(x,y,w,h).data;let coverage=0;
      for(let i=3;i<data.length;i+=4)coverage+=data[i]/255;
      this.browAvailable=coverage>this.unit*this.unit*.0003;
    }
    makeLashMask(eyes){
      this.makeMask('lashes',ctx=>{
        for(const indices of UPPER){
          const edge=indices.map(i=>this.points[i]),outer=edge[0],inner=edge[edge.length-1],width=Math.hypot(inner.x-outer.x,inner.y-outer.y);
          const outward={x:(outer.x-inner.x)/width,y:(outer.y-inner.y)/width};
          for(let i=0;i<29;i++){
            const t=.035+(i+Math.sin(i*1.7)*.28)/28*.88,position=t*(edge.length-1),j=Math.min(edge.length-2,Math.floor(position)),mix=position-j;
            const root={x:edge[j].x*(1-mix)+edge[j+1].x*mix+this.up.x*width*.008,y:edge[j].y*(1-mix)+edge[j+1].y*mix+this.up.y*width*.008};
            // Fixed variation avoids identical spikes and prevents flicker while adjusting.
            const variation=.68+.23*Math.sin(i*2.399+1)+.09*Math.cos(i*.7),taper=Math.pow(Math.sin(Math.PI*(.1+t*.88)),1.1);
            const length=width*(.055+.16*eyes.lashesLength/100)*variation*taper;
            const fan=.85-t*1.25+Math.sin(i*1.7)*.12;
            const tip={x:root.x+this.up.x*length+outward.x*length*fan,y:root.y+this.up.y*length+outward.y*length*fan};
            const half=this.unit*(.00065+.0025*eyes.lashesThickness/100)*(.75+.25*variation);
            const side={x:Math.cos(this.eyeAngle)*half,y:Math.sin(this.eyeAngle)*half};
            const fade=ctx.createLinearGradient(root.x,root.y,tip.x,tip.y),opacity=.72+.23*(.5+.5*Math.sin(i*1.9));
            fade.addColorStop(0,`rgba(255,255,255,${opacity})`);fade.addColorStop(.55,`rgba(255,255,255,${opacity*.8})`);fade.addColorStop(1,'#ffffff14');ctx.fillStyle=fade;
            ctx.beginPath();ctx.moveTo(root.x-side.x,root.y-side.y);
            ctx.bezierCurveTo(root.x-side.x+this.up.x*length*.45,root.y-side.y+this.up.y*length*.45,tip.x-side.x*.25,tip.y-side.y*.25,tip.x,tip.y);
            ctx.bezierCurveTo(tip.x+side.x*.25,tip.y+side.y*.25,root.x+side.x+this.up.x*length*.45,root.y+side.y+this.up.y*length*.45,root.x+side.x,root.y+side.y);ctx.closePath();ctx.fill();
          }
        }
      },Math.max(.25,this.unit*.0009));
      const ctx=this.masks.lashes.getContext('2d');ctx.globalCompositeOperation='destination-out';ctx.drawImage(this.masks.eyeExclusion,0,0);ctx.globalCompositeOperation='source-over';
      const pixels=ctx.getImageData(0,0,this.base.width,this.base.height),exclusion=this.masks.eyeExclusion.getContext('2d').getImageData(0,0,this.base.width,this.base.height).data;
      for(let i=3;i<pixels.data.length;i+=4)if(exclusion[i]>250)pixels.data[i]=0;
      ctx.putImageData(pixels,0,0);
    }
    // Lens masks at a size: scale 1 is the natural iris; larger scales imitate circle
    // lenses, which make the iris look bigger. The pupil keeps its size.
    makeLensMasks(scale=1){
      this.lensScale=scale;
      const enlarged=scale>1.001,names=enlarged?['lens','lensRing','lensBase']:['lens','lensRing'],inner=1/scale;
      if(!enlarged)delete this.masks.lensBase;
      const stops={lens:[[0,0],[.37*inner,0],[.48*inner,.9],[.82,1],[1,0]],lensRing:[[0,0],[.76,0],[.9,.9],[1,0]],lensBase:[[0,0],[Math.max(0,inner-.1),0],[inner,.9],[.9,.9],[1,0]]};
      // Only the eyes need the per-pixel pass.
      const xs=[],ys=[];
      for(const iris of this.irises){const r=Math.max(iris.rx,iris.ry)*scale+2;xs.push(iris.center.x-r,iris.center.x+r);ys.push(iris.center.y-r,iris.center.y+r);}
      const x0=Math.max(0,Math.floor(Math.min(...xs))),y0=Math.max(0,Math.floor(Math.min(...ys)));
      const w=Math.max(1,Math.min(this.base.width,Math.ceil(Math.max(...xs)))-x0),h=Math.max(1,Math.min(this.base.height,Math.ceil(Math.max(...ys)))-y0);
      const source=this.base.getContext('2d').getImageData(x0,y0,w,h).data;
      const insideIris=(x,y)=>this.irises.some(iris=>Math.hypot(x-iris.center.x,y-iris.center.y)<=Math.max(iris.rx,iris.ry)*1.04);
      for(const name of names){
        this.makeMask(name,ctx=>{
          for(const iris of this.irises){
            ctx.save();ctx.translate(iris.center.x,iris.center.y);ctx.rotate(this.eyeAngle);ctx.scale(iris.rx*scale,iris.ry*scale);
            const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
            for(const [stop,alpha] of stops[name])gradient.addColorStop(stop,`rgba(255,255,255,${alpha})`);
            ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
          }
        },0);
        const mask=this.masks[name],ctx=mask.getContext('2d');ctx.globalCompositeOperation='destination-in';ctx.drawImage(this.masks.eyeOpening,0,0);ctx.globalCompositeOperation='source-over';
        // Preserve bright reflections in the original iris instead of painting over them.
        // The white of the eye around an enlarged lens is bright too, but it is not a reflection.
        const pixels=ctx.getImageData(x0,y0,w,h);
        for(let i=3;i<pixels.data.length;i+=4)if(pixels.data[i]){
          const p=(i-3)/4;if(enlarged&&!insideIris(x0+p%w,y0+Math.floor(p/w)))continue;
          const light=source[i-3]*.2126+source[i-2]*.7152+source[i-1]*.0722;pixels.data[i]*=Math.max(0,1-Math.max(0,light-170)/65);
        }
        ctx.putImageData(pixels,x0,y0);
      }
    }
    fitAegyo() {
      const {width,height}=this.base;
      const pixels=this.base.getContext('2d').getImageData(0,0,width,height).data;
      const luminance=(x,y)=>{const i=(Math.max(0,Math.min(height-1,Math.round(y)))*width+Math.max(0,Math.min(width-1,Math.round(x))))*4;return pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722;};
      return LOWER.map(indices=>{
        const edge=indices.map(i=>this.points[i]);
        const eyeWidth=Math.hypot(edge[0].x-edge[8].x,edge[0].y-edge[8].y);
        const profiles=edge.slice(2,7).map(point=>{
          const samples=[];
          const step=Math.max(.75,eyeWidth*.012);
          for(let d=eyeWidth*.06;d<=eyeWidth*.26;d+=step){
            const at=offset=>{let sum=0;for(const side of [-1,0,1])sum+=luminance(point.x-this.up.x*offset+Math.cos(this.eyeAngle)*side*step,point.y-this.up.y*offset+Math.sin(this.eyeAngle)*side*step);return sum/3;};
            const score=(at(d-eyeWidth*.045)+at(d+eyeWidth*.045))/2-at(d);
            samples.push({depth:d,score});
          }
          return samples.sort((a,b)=>b.score-a.score)[0];
        });
        const reliable=profiles.filter(s=>s.score>1.8);
        const depths=reliable.map(s=>s.depth).sort((a,b)=>a-b);
        const median=depths[Math.floor(depths.length/2)];
        const coherent=reliable.filter(s=>Math.abs(s.depth-median)<eyeWidth*.06);
        const detected=coherent.length>=3;
        return {detected,depth:detected?coherent.reduce((sum,s)=>sum+s.depth,0)/coherent.length:eyeWidth*.12,eyeWidth};
      });
    }
    updateMasks(state) {
      const p=this.points,eyes=state.eyes;
      const lashKey=`${eyes.lashesThickness}/${eyes.lashesLength}`;
      if(eyes.lashes&&this.maskSettings.lashes!==lashKey){this.makeLashMask(eyes);this.maskSettings.lashes=lashKey;}
      const shadowKey=`${eyes.shadowHeight}/${eyes.shadowWidth}`;
      if(eyes.color&&this.maskSettings.eyes!==shadowKey){
        this.makeMask('eyes',ctx=>{
          for(const indices of UPPER){
            const edge=indices.map(i=>p[i]),outer=edge[0],inner=edge[edge.length-1];
            const width=Math.hypot(inner.x-outer.x,inner.y-outer.y);
            const axis={x:(inner.x-outer.x)/width,y:(inner.y-outer.y)/width};
            const span=.7+eyes.shadowWidth/100*.7;
            const start=(1-span)/2,base=[],top=[];
            const height=this.unit*(.035+eyes.shadowHeight/100*.13);
            for(let i=0;i<=40;i++){
              const t=start+span*i/40;
              const position=Math.max(0,Math.min(1,t))*(edge.length-1);
              const j=Math.min(edge.length-2,Math.floor(position)),mix=position-j;
              const point={x:edge[j].x*(1-mix)+edge[j+1].x*mix,y:edge[j].y*(1-mix)+edge[j+1].y*mix};
              // Extend only the horizontal domain; keep the eyelid boundary anchored.
              const extension=t<0?t:t>1?t-1:0;
              point.x+=axis.x*width*extension;point.y+=axis.y*width*extension;
              const d=Math.pow(Math.sin(i/40*Math.PI),.8)*height;
              base.push(point);top.push({x:point.x+this.up.x*d,y:point.y+this.up.y*d});
            }
            // Fade toward the upper edge instead of filling the entire lid uniformly.
            const center=edge[Math.floor(edge.length/2)];
            const fade=ctx.createLinearGradient(center.x,center.y,center.x+this.up.x*height,center.y+this.up.y*height);
            fade.addColorStop(0,'#ffffffe6');fade.addColorStop(.25,'#fff');fade.addColorStop(.55,'#ffffffb3');fade.addColorStop(.82,'#ffffff38');fade.addColorStop(1,'#ffffff00');
            ctx.fillStyle=fade;ctx.beginPath();curve(ctx,[...base,...top.reverse()]);ctx.fill();
          }
        },this.unit*(.014+eyes.shadowHeight/100*.02));
        const ctx=this.masks.eyes.getContext('2d');ctx.globalCompositeOperation='destination-out';ctx.drawImage(this.masks.eyeExclusion,0,0);ctx.globalCompositeOperation='source-over';
        this.makeMask('shadowGloss',ctx=>{
          for(const indices of UPPER){const center=p[indices[4]],radius=this.unit*.16;ctx.save();ctx.translate(center.x+this.up.x*this.unit*.048,center.y+this.up.y*this.unit*.048);ctx.rotate(this.eyeAngle);ctx.scale(1,.24);const gradient=ctx.createRadialGradient(0,0,0,0,0,radius);gradient.addColorStop(0,'#fff');gradient.addColorStop(.35,'#ffffffaa');gradient.addColorStop(1,'#ffffff00');ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.fill();ctx.restore();}
        },this.unit*.003);
        const gloss=this.masks.shadowGloss.getContext('2d');gloss.globalCompositeOperation='destination-in';gloss.drawImage(this.masks.eyes,0,0);gloss.globalCompositeOperation='source-over';
        this.maskSettings.eyes=shadowKey;
      }
      const linerKey=`${eyes.linerThickness}/${eyes.linerLength}/${eyes.linerAngle}`;
      if(eyes.liner&&this.maskSettings.liner!==linerKey){
        this.makeMask('liner',ctx=>{
          ctx.beginPath();
          for(const indices of UPPER){
            const edge=indices.map(i=>p[i]),outer=edge[0],inner=edge[edge.length-1];
            const width=Math.hypot(outer.x-inner.x,outer.y-inner.y);
            const outward={x:(outer.x-inner.x)/width,y:(outer.y-inner.y)/width};
            const thickness=this.unit*(.004+.045*eyes.linerThickness/100);
            const raised=edge.map((point,i)=>{const t=i/(edge.length-1),d=thickness*Math.pow(1-t,.65);return{x:point.x+this.up.x*d,y:point.y+this.up.y*d};});
            const length=width*(.36*eyes.linerLength/100+.24*Math.pow(eyes.linerLength/100,2));
            const angle=(eyes.linerAngle??15)*Math.PI/180;
            const tip={x:outer.x+outward.x*length*Math.cos(angle)+this.up.x*length*Math.sin(angle),y:outer.y+outward.y*length*Math.cos(angle)+this.up.y*length*Math.sin(angle)};
            curve(ctx,[...edge.slice().reverse(),tip,...raised]);
          }
          ctx.fill();
        },Math.max(1,this.unit*.006));
        this.maskSettings.liner=linerKey;
      }
      if(eyes.aegyo&&this.maskSettings.aegyo!==eyes.aegyoPosition){
        for(const [name,ratio] of [['aegyoLight',.46],['aegyoShadow',1]])this.makeMask(name,ctx=>{
          for(let eye=0;eye<LOWER.length;eye++){
            const fit=this.aegyoFit[eye];
            const position=eyes.aegyoPosition/100;
            const shift=position>0?.1*position+.06*position*position:.1*position;
            const depth=Math.max(fit.eyeWidth*.035,fit.depth+fit.eyeWidth*shift);
            const edge=LOWER[eye].slice(1,-1).map(i=>({x:p[i].x-this.up.x*depth*ratio,y:p[i].y-this.up.y*depth*ratio}));
            // Fade at both ends; no hard, equally thick line under the eye.
            for(let i=0;i<edge.length-1;i++){
              ctx.globalAlpha=Math.sin((i+.5)/(edge.length-1)*Math.PI)*.8;
              ctx.lineWidth=fit.eyeWidth*(name==='aegyoLight'?.065:.025);
              ctx.lineCap='round';ctx.beginPath();ctx.moveTo(edge[i].x,edge[i].y);ctx.lineTo(edge[i+1].x,edge[i+1].y);ctx.stroke();
            }
          }
        },this.unit*.008);
        this.maskSettings.aegyo=eyes.aegyoPosition;
      }
      if(state.blush.color&&this.maskSettings.blush!==state.blush.size){
        const size=.65+state.blush.size/100*1.3;
        this.makeMask('blush',ctx=>{
          for(const [outer,nose] of [[p[234],p[98]],[p[454],p[327]]]){const x=outer.x*.55+nose.x*.45,y=outer.y*.55+nose.y*.45;ctx.beginPath();ctx.ellipse(x,y,this.unit*.23*size,this.unit*.12*size,this.eyeAngle,0,Math.PI*2);ctx.fill();}
        },this.unit*.055*size);
        if(this.masks.foundation){const ctx=this.masks.blush.getContext('2d');ctx.globalCompositeOperation='destination-in';ctx.drawImage(this.masks.foundation,0,0);ctx.globalCompositeOperation='source-over';}
        this.maskSettings.blush=state.blush.size;
      }
    }
    makeMask(name,paint,blur) {
      const raw=canvas(this.base.width,this.base.height),ctx=raw.getContext('2d');ctx.fillStyle='#fff';ctx.strokeStyle='#fff';paint(ctx);
      const mask=canvas(raw.width,raw.height),m=mask.getContext('2d');m.filter=`blur(${blur}px)`;m.drawImage(raw,0,0);m.filter='none';this.masks[name]=mask;
    }
    tint(ctx,name,color,opacity,mode) {
      const mask=this.masks[name];if(!mask||!opacity)return;
      const temp=this.colored,c=temp.getContext('2d');c.clearRect(0,0,temp.width,temp.height);c.globalCompositeOperation='source-over';c.drawImage(mask,0,0);c.globalCompositeOperation='source-in';c.fillStyle=color;c.fillRect(0,0,temp.width,temp.height);
      ctx.save();ctx.globalCompositeOperation=mode;ctx.globalAlpha=opacity;ctx.drawImage(temp,0,0);ctx.restore();
    }
    render(target,state) {
      if(target.width!==this.base.width)target.width=this.base.width;
      if(target.height!==this.base.height)target.height=this.base.height;
      const ctx=target.getContext('2d');ctx.clearRect(0,0,target.width,target.height);ctx.drawImage(this.base,0,0);
      this.updateMasks(state);
      for(const part of ['foundation','blush','eyes','lip']){
        const s=state[part];if(!s.color||!this.available[part])continue;
        const strength=part==='foundation'?.5:s.intensity/100;
        this.tint(ctx,part,s.color.hex,strength*(part==='foundation'?.28:.8),part==='foundation'?'source-over':'color');
        if(part==='eyes'){
          this.tint(ctx,'eyes',s.color.hex,strength*.48,'source-over');
          if(s.shadowFinish==='gloss')this.tint(ctx,'shadowGloss','#fff6e9',strength*.65,'screen');
        }
        if(part==='lip'&&s.finish==='gloss')this.tint(ctx,'lip','#fff8ef',strength*.13,'screen');
      }
      this.renderHair(ctx,state.hair);
      if(this.browAvailable&&state.eyes.browColor)this.paintBrows(ctx,state.eyes.browColor,state.eyes.browIntensity/100);
      if(this.available.eyes&&state.eyes.liner)this.tint(ctx,'liner',state.eyes.linerColor?.hex||'#09070b',state.eyes.linerIntensity/100*.98,'multiply');
      if(this.available.eyes&&state.eyes.lashes)this.tint(ctx,'lashes','#21191a',state.eyes.lashesIntensity/100*.95,'multiply');
      if(this.available.eyes&&state.eyes.aegyo){this.tint(ctx,'aegyoLight','#ffeed7',state.eyes.aegyoIntensity/100*.4,'screen');this.tint(ctx,'aegyoShadow','#8f685e',state.eyes.aegyoIntensity/100*.35,'multiply');}
      if(this.lensAvailable&&state.eyes.lensColor){const strength=state.eyes.lensIntensity/100,scale=1+Math.max(0,Math.min(100,state.eyes.lensSize||0))/100*.25;if(Math.abs((this.lensScale||1)-scale)>.001)this.makeLensMasks(scale);if(scale>1.001)this.tint(ctx,'lensBase','#2e221f',Math.min(1,strength*1.6)*.95,'multiply');this.tint(ctx,'lens',state.eyes.lensColor.hex,strength*.9,'color');this.tint(ctx,'lens',state.eyes.lensColor.hex,strength*.4,'source-over');this.tint(ctx,'lensRing','#25212c',strength*state.eyes.lensRing/100*.85,'multiply');}
      for(const mole of state.foundation.moles||[]){const x=mole.x*target.width,y=mole.y*target.height,r=this.unit*(.003+mole.size/100*.021);const gradient=ctx.createRadialGradient(x-r*.15,y-r*.15,0,x,y,r);gradient.addColorStop(0,'#35231fe8');gradient.addColorStop(.65,'#35231fd9');gradient.addColorStop(1,'#35231f00');ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
    }
  }
  async function prepare(bitmap,progress){
    const base=canvas(bitmap.width,bitmap.height);base.getContext('2d').drawImage(bitmap,0,0);
    const result=await infer(base,progress);
    if(result.assessment.status==='blocked')return result;
    const renderer=new Renderer(base,result.landmarks,result.segmentation,result.assessment.available);
    const {base:unusedBase,colored:unusedColored,fiberLayers:unusedFibers,masks,...metadata}=renderer;
    const prepared={metadata,masks:{}};
    // Handing the masks over empties them, so the edge works from copies of the two it needs.
    const copy=mask=>{if(!mask)return null;const c=canvas(mask.width,mask.height);c.getContext('2d').drawImage(mask,0,0);return c;};
    const edgeSource=Object.assign(Object.create(Renderer.prototype),metadata,{base,masks:{hair:copy(masks.hair),foundation:copy(masks.foundation)}});
    try{for(const [name,mask] of Object.entries(masks))prepared.masks[name]=mask.transferToImageBitmap();}
    catch(error){for(const image of Object.values(prepared.masks))image.close();throw error;}
    return {assessment:result.assessment,prepared,edgeWork:edgeSource.makeEdge()};
  }
  // Runs in the worker in slices, so a new photo is not kept waiting. An undefined edge means it was not finished.
  async function sendEdge(id,work,isLatest){
    let edge;
    try{
      let step={done:!work},turn=performance.now();
      while(!step.done&&isLatest()){step=work.next();if(performance.now()-turn>40){await new Promise(resolve=>setTimeout(resolve,0));turn=performance.now();}}
      if(step.done)edge=step.value;
    }catch{}
    root.postMessage({id,edge},edge?[edge.spot.buffer,edge.info.buffer]:[]);
  }
  root.HwasaekPhotoEngine = typeof document==='undefined'?{prepare,sendEdge}:{analyze,get workerActive(){return jobs.size>0;}};
})(globalThis);
