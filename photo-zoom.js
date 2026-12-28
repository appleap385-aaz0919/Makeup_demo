'use strict';

// In-place photo zoom. All photo layers share one transform so the edited and
// original images stay aligned. Gestures pause while another tool needs taps.
function createPhotoZoom({viewport, frame, isComparing, compare, allowGesture=()=>true, onViewChange=()=>{}}) {
  const layers=[document.getElementById('portrait'),document.getElementById('rendered-photo'),document.querySelector('#comparison-original img')];
  const minus=document.getElementById('photo-zoom-out'),plus=document.getElementById('photo-zoom-in');
  const MIN=.5,MAX=4;
  let scale=1,x=0,y=0,gesture=null,lastTap=null,moved=false,userZoomed=false;
  const pointers=new Map();
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  function draw(){
    const limitX=Math.max(0,(frame.clientWidth*scale-viewport.clientWidth)/2);
    const limitY=Math.max(0,(frame.clientHeight*scale-viewport.clientHeight)/2);
    x=clamp(x,-limitX,limitX);y=clamp(y,-limitY,limitY);
    const identity=Math.abs(scale-1)<.001&&Math.abs(x)<.5&&Math.abs(y)<.5;
    for(const layer of layers){if(identity)layer.style.removeProperty('transform');else layer.style.transform=`translate(${x}px, ${y}px) scale(${scale})`;}
    // The original-image clip and divider live in the unscaled frame. Extend
    // them to the viewport as well as the image, including after a vertical pan.
    const rect=frame.getBoundingClientRect(),view=viewport.getBoundingClientRect();
    frame.style.setProperty('--compare-top',`${Math.max(0,rect.top-view.top)}px`);
    frame.style.setProperty('--compare-bottom',`${Math.max(0,view.bottom-rect.bottom)}px`);
    document.getElementById('photo-zoom-value').textContent=`${Math.round(scale*100)}%`;
    minus.disabled=scale<=MIN;plus.disabled=scale>=MAX;
    viewport.classList.toggle('is-zoomed',!identity);
    onViewChange({scale,zoomed:!identity});
  }
  function zoom(value,anchor={x:0,y:0}){
    const next=clamp(value,MIN,MAX),ratio=next/scale;
    x=anchor.x-(anchor.x-x)*ratio;y=anchor.y-(anchor.y-y)*ratio;
    scale=next;draw();
  }
  function reset(){scale=1;x=0;y=0;userZoomed=false;pointers.clear();gesture=null;draw();}
  // Center a normalized image point (0..1) at the given scale.
  function focus(nx,ny,target){
    const image=layers[0],w=frame.clientWidth,h=frame.clientHeight;
    const iw=image.naturalWidth||w,ih=image.naturalHeight||h,ratio=Math.min(w/iw,h/ih);
    const cw=iw*ratio,ch=ih*ratio,dx=(w-cw)/2+nx*cw-w/2,dy=(h-ch)/2+ny*ch-h/2;
    scale=clamp(target,MIN,MAX);x=-dx*scale;y=-dy*scale;userZoomed=false;draw();
  }
  function begin(){
    const points=[...pointers.values()];
    if(points.length>=2){
      const [a,b]=points,rect=viewport.getBoundingClientRect();
      gesture={kind:'pinch',distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),scale,x,y,center:{x:(a.x+b.x)/2-rect.left-rect.width/2,y:(a.y+b.y)/2-rect.top-rect.height/2}};
    }else if(points.length===1)gesture={kind:'pan',point:{x:points[0].x,y:points[0].y},x,y};
    else gesture=null;
  }
  viewport.addEventListener('pointerdown',event=>{
    if(event.button>0||event.target.closest('button,.photo-status,.photo-overlay')||!allowGesture())return;
    event.preventDefault();viewport.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY,start:{x:event.clientX,y:event.clientY},time:Date.now()});begin();moved=pointers.size>1;
    if(pointers.size===1&&isComparing()){
      const rect=frame.getBoundingClientRect(),split=Number(document.getElementById('split-slider').value)/100;
      if(scale===1||Math.abs(event.clientX-(rect.left+rect.width*split))<22)gesture.kind='compare';
    }
  },{capture:true});
  viewport.addEventListener('pointermove',event=>{
    if(!pointers.has(event.pointerId))return;
    event.preventDefault();
    const point=pointers.get(event.pointerId);point.x=event.clientX;point.y=event.clientY;
    if(Math.hypot(point.x-point.start.x,point.y-point.start.y)>8)moved=true;
    if(gesture?.kind==='pinch'&&pointers.size>=2){
      const [a,b]=[...pointers.values()],rect=viewport.getBoundingClientRect();
      scale=clamp(gesture.scale*Math.hypot(a.x-b.x,a.y-b.y)/gesture.distance,MIN,MAX);
      const ratio=scale/gesture.scale;
      x=(a.x+b.x)/2-rect.left-rect.width/2-(gesture.center.x-gesture.x)*ratio;
      y=(a.y+b.y)/2-rect.top-rect.height/2-(gesture.center.y-gesture.y)*ratio;userZoomed=true;draw();
    }else if(gesture?.kind==='compare'){
      const rect=frame.getBoundingClientRect();compare(clamp((event.clientX-rect.left)/rect.width*100,0,100));
    }else if(gesture&&moved){x=gesture.x+event.clientX-gesture.point.x;y=gesture.y+event.clientY-gesture.point.y;draw();}
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(name,event=>{
    const point=pointers.get(event.pointerId);
    if(!pointers.delete(event.pointerId))return;
    if(name==='pointerup'&&point&&!moved&&pointers.size===0&&Date.now()-point.time<250&&!isComparing()){
      const now=Date.now(),rect=viewport.getBoundingClientRect();
      if(lastTap&&now-lastTap.time<320&&Math.hypot(lastTap.x-event.clientX,lastTap.y-event.clientY)<30){
        lastTap=null;
        if(scale>1.05)reset();else{zoom(2.2,{x:event.clientX-rect.left-rect.width/2,y:event.clientY-rect.top-rect.height/2});userZoomed=true;}
      }else lastTap={time:now,x:event.clientX,y:event.clientY};
    }
    begin();
  });
  plus.addEventListener('click',()=>{zoom(scale+.25);userZoomed=true;});
  minus.addEventListener('click',()=>{zoom(scale-.25);userZoomed=true;});
  document.getElementById('photo-zoom-reset').addEventListener('click',reset);
  new ResizeObserver(()=>{pointers.clear();gesture=null;draw();}).observe(viewport);
  return {reset,focus,get scale(){return scale;},get userZoomed(){return userZoomed;}};
}
