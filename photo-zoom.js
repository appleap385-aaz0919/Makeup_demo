'use strict';

// In-place photo zoom. All photo layers share one transform so the edited and
// original images stay aligned. Gestures pause while another tool needs taps.
// home() may return {nx,ny,scale}: the resting view, e.g. a photo filling a taller frame.
function createPhotoZoom({viewport, frame, isComparing, compare, allowGesture=()=>true, onViewChange=()=>{}, home=()=>null}) {
  const layers=[document.getElementById('portrait'),document.getElementById('rendered-photo'),document.querySelector('#comparison-original img')];
  const minus=document.getElementById('photo-zoom-out'),plus=document.getElementById('photo-zoom-in');
  const MIN=.5,MAX=4;
  let scale=1,x=0,y=0,gesture=null,lastTap=null,moved=false,userZoomed=false;
  let rest={scale:1,x:0,y:0},atHome=true,settleTimer=0;
  // Where focus() last aimed, and until when a glide runs: a panel that changes height mid-glide must not cut it short.
  let aim=null,glideUntil=0;
  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  // Percentages, steps and limits count from the resting view (100%).
  const lo=()=>MIN*rest.scale,hi=()=>MAX*rest.scale;
  // Size of the photo inside the frame at scale 1 (contained, centered).
  function content(){
    const image=layers[0],w=frame.clientWidth,h=frame.clientHeight;
    const iw=image.naturalWidth||w,ih=image.naturalHeight||h,ratio=Math.min(w/iw,h/ih);
    return {w,h,cw:iw*ratio,ch:ih*ratio};
  }
  function place(nx,ny,target){
    const {w,h,cw,ch}=content(),s=clamp(target,MIN,MAX);
    return {scale:s,x:-((w-cw)/2+nx*cw-w/2)*s,y:-((h-ch)/2+ny*ch-h/2)*s};
  }
  const pointers=new Map();
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  function draw(animate=false){
    // Pan only as far as the photo reaches, so no empty band slides into view.
    const {cw,ch}=content();
    const limitX=Math.max(0,(cw*scale-viewport.clientWidth)/2);
    const limitY=Math.max(0,(ch*scale-viewport.clientHeight)/2);
    x=clamp(x,-limitX,limitX);y=clamp(y,-limitY,limitY);
    if(atHome)rest={scale,x,y};
    const identity=Math.abs(scale-1)<.001&&Math.abs(x)<.5&&Math.abs(y)<.5;
    const resting=Math.abs(scale-rest.scale)<.001&&Math.abs(x-rest.x)<.5&&Math.abs(y-rest.y)<.5;
    // Programmatic moves (tab changes, buttons, double tap) glide; fingers move the photo directly.
    const transition=animate&&!reducedMotion.matches?'transform .34s cubic-bezier(.22,.8,.25,1)':'none';
    glideUntil=transition==='none'?0:performance.now()+340;
    for(const layer of layers){layer.style.transition=transition;if(identity)layer.style.removeProperty('transform');else layer.style.transform=`translate(${x}px, ${y}px) scale(${scale})`;}
    // The original-image clip and divider live in the unscaled frame. Extend
    // them to the viewport as well as the image, including after a vertical pan.
    const rect=frame.getBoundingClientRect(),view=viewport.getBoundingClientRect();
    frame.style.setProperty('--compare-top',`${Math.max(0,rect.top-view.top)}px`);
    frame.style.setProperty('--compare-bottom',`${Math.max(0,view.bottom-rect.bottom)}px`);
    document.getElementById('photo-zoom-value').textContent=`${Math.round(scale/rest.scale*100)}%`;
    minus.disabled=scale<=lo()+1e-6;plus.disabled=scale>=hi()-1e-6;
    viewport.classList.toggle('is-zoomed',!resting);
    onViewChange({scale,zoomed:!resting});
    // Overlays that follow the photo (mole handles) update again once the glide ends.
    clearTimeout(settleTimer);if(transition!=='none')settleTimer=setTimeout(()=>onViewChange({scale,zoomed:!resting}),360);
  }
  function zoom(value,anchor={x:0,y:0},animate=false){
    const next=clamp(value,lo(),hi()),ratio=next/scale;
    x=anchor.x-(anchor.x-x)*ratio;y=anchor.y-(anchor.y-y)*ratio;
    scale=next;atHome=false;aim=null;draw(animate);
  }
  function computeRest(){const target=home();rest=target?place(target.nx,target.ny,target.scale):{scale:1,x:0,y:0};}
  function reset(animate=true){computeRest();({scale,x,y}=rest);atHome=true;aim=null;userZoomed=false;pointers.clear();gesture=null;draw(animate);}
  // Center a normalized image point (0..1) at the given scale.
  function focus(nx,ny,target){aim=[nx,ny,target];({scale,x,y}=place(nx,ny,target));atHome=false;userZoomed=false;draw(true);}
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
      scale=clamp(gesture.scale*Math.hypot(a.x-b.x,a.y-b.y)/gesture.distance,lo(),hi());
      const ratio=scale/gesture.scale;
      x=(a.x+b.x)/2-rect.left-rect.width/2-(gesture.center.x-gesture.x)*ratio;
      y=(a.y+b.y)/2-rect.top-rect.height/2-(gesture.center.y-gesture.y)*ratio;userZoomed=true;atHome=false;aim=null;draw();
    }else if(gesture?.kind==='compare'){
      const rect=frame.getBoundingClientRect();compare(clamp((event.clientX-rect.left)/rect.width*100,0,100));
    }else if(gesture&&moved){x=gesture.x+event.clientX-gesture.point.x;y=gesture.y+event.clientY-gesture.point.y;atHome=false;aim=null;draw();}
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(name,event=>{
    const point=pointers.get(event.pointerId);
    if(!pointers.delete(event.pointerId))return;
    if(name==='pointerup'&&point&&!moved&&pointers.size===0&&Date.now()-point.time<250&&!isComparing()){
      const now=Date.now(),rect=viewport.getBoundingClientRect();
      if(lastTap&&now-lastTap.time<320&&Math.hypot(lastTap.x-event.clientX,lastTap.y-event.clientY)<30){
        lastTap=null;
        if(!atHome)reset();else{zoom(Math.max(2.2,scale*1.5),{x:event.clientX-rect.left-rect.width/2,y:event.clientY-rect.top-rect.height/2},true);userZoomed=true;}
      }else lastTap={time:now,x:event.clientX,y:event.clientY};
    }
    begin();
  });
  plus.addEventListener('click',()=>{zoom(scale+.25*rest.scale,undefined,true);userZoomed=true;});
  minus.addEventListener('click',()=>{zoom(scale-.25*rest.scale,undefined,true);userZoomed=true;});
  document.getElementById('photo-zoom-reset').addEventListener('click',()=>reset());
  // A resting photo stays filled when the frame changes size (panel open, rotation).
  new ResizeObserver(()=>{
    pointers.clear();gesture=null;const gliding=performance.now()<glideUntil;
    if(atHome)reset(gliding);else{if(aim)({scale,x,y}=place(...aim));draw(gliding);}
  }).observe(viewport);
  // Choosing another part is a new request, so an earlier pinch no longer holds the view.
  const release=()=>{userZoomed=false;};
  return {reset,focus,release,get scale(){return scale;},get userZoomed(){return userZoomed;},get atHome(){return atHome;}};
}
