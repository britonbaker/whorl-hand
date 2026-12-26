import * as T from 'three'
import {smooth,clamp,RAD} from './hands.js'
export function movement(stage,state,notify){
 let start=0,base=null,wireSettings
 function stop(){
  if(!base)return
  const saved=base
  base=null
  Object.assign(state,wireSettings);stage.request()
  stage.applyCamera(saved)
  stage.controls.enabled=true
  stage.touch()
  stage.transition()
  if(state.grip==='landscape')stage.thumbs(0,0)
  notify(false)
 }
 function frame(t){
  const phase=t*Math.PI*2
  if(state.motion==='Reveal'){
   state.wire=true
   state.split=smooth(.035,.47,t)-smooth(.54,.975,t)
   const center=new T.Vector3(...base.target),eye=new T.Vector3(...base.eye)
   eye.sub(center).applyAxisAngle(new T.Vector3(0,1,0),Math.sin(phase)*.21).add(center)
   stage.applyCamera({eye:eye.toArray(),target:base.target})
  }else if(state.motion==='Thumbs'){
   const wave=Math.cos(phase*2)
   stage.thumbs(4.8*Math.max(0,wave),4.8*Math.max(0,-wave))
  }else if(state.motion==='Tap'){
   const lift=1-smooth(.06,.42,t)+smooth(.54,.95,t)
   stage.touch(state.x,state.y,11*lift)
   if(stage.second.userData.obstruction<.1)stage.transition(smooth(.4,.62,t)-smooth(.86,1,t),false,state.x,state.y,(t-.36)*4)
  }else if(state.motion==='Swipe'){
   const y0=clamp(state.y,-.4,.06),y1=Math.min(.38,y0+.39)
   const y=T.MathUtils.lerp(y0,y1,smooth(.15,.65,t)-smooth(.74,1,t))
   const lift=(1-smooth(0,.14,t)+smooth(.65,.77,t))*11
   stage.touch(state.x,y,lift,-.39*(smooth(.14,.25,t)-smooth(.59,.71,t)))
   stage.transition(smooth(.16,.7,t)-smooth(.9,1,t),true,state.x,y0,(t-.13)*4)
  }else if(base){
   const eye=new T.Vector3(...base.eye),center=new T.Vector3(...base.target)
   const turn=state.motion==='Turn'?phase:Math.sin(phase)*23*RAD
   eye.sub(center).applyAxisAngle(new T.Vector3(0,1,0),turn).add(center)
   stage.applyCamera({eye:eye.toArray(),target:base.target})
  }
 }
 function play(){
  if(base)return stop()
  if(['Tap','Swipe'].includes(state.motion)&&!state.touch){state.touch=true;stage.update()}
  stage.stop();stage.controls.enabled=false
  wireSettings={wire:state.wire,split:state.split}
  base=stage.cameraPose();start=performance.now()
  notify(true)
 }
 function tick(){
  if(base)frame(((performance.now()-start)/(state.duration*1000))%1)
  stage.render()
 }
 return {play,stop,tick,frame,get playing(){return !!base}}
}
export function bindPosition(stage,state,stop,change){
 const canvas=stage.renderer.domElement
 let dragging,armed=false
 const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,0,1),0),v=new T.Vector3()
 function hit(e){
  const b=canvas.getBoundingClientRect()
  const pos=new T.Vector2(2*(e.clientX-b.left)/b.width-1,1-2*(e.clientY-b.top)/b.height)
  ray.setFromCamera(pos,stage.camera)
  if(ray.ray.direction.z>=-.22||!ray.ray.intersectPlane(plane,v))return null
  return [v.x/(state.device.w-5),v.y/(state.device.h-5)]
 }
 function place([x,y]){
  state.x=clamp(x,-.39,.39);state.y=clamp(y,-.406,.4)
  stage.touch();change(armed)
 }
 function arm(value){
  armed=value
  canvas.classList.toggle('pin',armed)
  change(armed)
 }
 canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary||state.mode!=='studio'||!state.touch||state.grip==='landscape'||dragging!=null)return
  const q=hit(e)
  if(!q)return
  if(!armed&&Math.hypot((q[0]-state.x)*state.device.w,(q[1]-state.y)*state.device.h)>14)return
  if(Math.max(Math.abs(q[0]),Math.abs(q[1]))>.55)return
  stop();e.preventDefault();e.stopImmediatePropagation()
  dragging=e.pointerId;canvas.setPointerCapture(dragging);place(q)
 },true)
 canvas.addEventListener('pointermove',e=>{
  if(dragging!==e.pointerId)return
  const q=hit(e);if(q)place(q)
 },true)
 function finish(e){
  if(dragging!==e.pointerId)return
  dragging=null;arm(false)
 }
 canvas.addEventListener('pointerup',finish,true);canvas.addEventListener('pointercancel',finish,true)
 canvas.addEventListener('lostpointercapture',finish)
 return {arm,get armed(){return armed}}
}

