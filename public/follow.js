import * as T from 'three'
import {smooth,clamp} from './hands.js'

// Store the rest wrist and forearm as two measured sections of the mesh.
// The elbow target stays in world space. Work back into each hand's own
// (possibly reflected) coordinates so left and right share one solve.
export function bindWrist(hand){
 const {position:p,normal:n,finish:field}=hand.geometry.attributes
 const rest=p.array.slice(),norm=n.array.slice(),start=new T.Vector3(),fore=new T.Vector3()
 let a=0,b=0
 const rings=Array.from({length:81},()=>[])
 const v=new T.Vector3()
 for(let i=0;i<p.count;i++){
  const s=field.getZ(i)
  if(s<=-3||field.data.array[16*i+11]>=0)continue
  v.fromBufferAttribute(p,i)
  if(Math.abs(s)<2.5){start.add(v);a++}
  if(Math.abs(s-70)<5){fore.add(v);b++}
  rings[Math.round(clamp(s+3,0,80))].push(i*3)
 }
 if(!a||!b)throw Error('Missing wrist cross section')
 start.divideScalar(a);fore.divideScalar(b)
 const axis=fore.clone().sub(start).normalize()
 hand.updateMatrix()
 const elbow=start.clone().addScaledVector(axis,248).applyMatrix4(hand.matrix)
 const inv=new T.Matrix4(),q=new T.Quaternion(),blend=new T.Quaternion(),target=new T.Vector3()
 const baseRadius=hand.geometry.boundingSphere.radius
 hand.geometry.boundingSphere.radius=baseRadius+120
 function solve(){
  inv.copy(hand.matrixWorld).invert()
  target.copy(elbow).applyMatrix4(inv).sub(start).normalize()
  q.setFromUnitVectors(axis,target)
  // Smooth, limited wrist correction. The distal arm can translate when the
  // inferred elbow is unreachable. A rigid rotation preserves forearm length.
  const angle=2*Math.acos(clamp(q.w,-1,1))
  const limit=Math.min(1,.58/Math.max(.001,angle))
  for(let i=0;i<rings.length;i++){
   const t=i-3,w=.44*smooth(-3,16,t)+.56*smooth(4,49,t)
   blend.identity().slerp(q,w*limit)
   for(const j of rings[i]){
    v.fromArray(rest,j).sub(start).applyQuaternion(blend).add(start).toArray(p.array,j)
    v.fromArray(norm,j).applyQuaternion(blend).toArray(n.array,j)
   }
  }
  p.needsUpdate=n.needsUpdate=true
 }
 function reset(){
  p.array.set(rest);n.array.set(norm);p.needsUpdate=n.needsUpdate=true
  hand.geometry.boundingSphere.radius=baseRadius
 }
 return {solve,reset}
}
export function bindDevice(stage){
 const {root,first,second}=stage
 const wrists=[first,second].filter(m=>m.visible).map(bindWrist)
 const angles=new T.Vector3(),rate=new T.Vector3(),delta=new T.Vector3()
 function step(x,y,roll,dt){
  // Exact critically damped spring, independent of monitor refresh rate.
  const k=16,t=clamp(dt,0,.065),decay=Math.exp(-k*t)
  const goal=delta.set(clamp(y,-1,1)*.32,clamp(x,-1,1)*.43,-clamp(roll,-1,1)*.24)
  if(angles.distanceToSquared(goal)<1e-11&&rate.lengthSq()<1e-10)return
  for(let i=0;i<3;i++){
   const error=angles.getComponent(i)-goal.getComponent(i)
   const j=rate.getComponent(i)+error*k
   angles.setComponent(i,goal.getComponent(i)+(error+j*t)*decay)
   rate.setComponent(i,(rate.getComponent(i)-j*k*t)*decay)
  }
  root.rotation.set(angles.x,angles.y,angles.z,'YXZ')
  root.position.set(angles.y*38,-angles.x*32,angles.y*6)
  root.updateMatrixWorld(true)
  wrists.forEach(w=>w.solve())
  stage.request()
 }
 function reset(){
  root.rotation.set(0,0,0);root.position.set(0,0,0)
  root.updateMatrixWorld(true);wrists.forEach(w=>w.reset());stage.request()
 }
 return {step,reset}
}
export function phoneControl(stage,notify){
 const $=id=>document.getElementById(id)
 const canvas=stage.renderer.domElement
 let binding,last=0,pointer=null,start,dragX=0,dragY=0
 const pressed=new Set()
 const keys=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','q','e']
 const setInert=active=>document.querySelectorAll('header,aside,#viewtools,.hud,#format,#reveal').forEach(el=>el.inert=active)
 function startDrive(){
  stage.stop()
  binding=bindDevice(stage);last=performance.now()
  stage.controls.enabled=false
  document.body.classList.add('driving')
  setInert(true)
  $('endDrive').focus({preventScroll:true})
 }
 function stop(){
  if(!binding)return
  release();binding.reset();binding=null
  stage.controls.enabled=true
  document.body.classList.remove('driving')
  setInert(false)
  $('drive').focus({preventScroll:true})
 }
 function release(){pointer=null;dragX=dragY=0;pressed.clear()}
 function key(e){
  if(!binding)return
  if(e.key==='Escape'){stop();return}
  if(!keys.includes(e.key))return
  e.preventDefault()
  if(e.type==='keydown')pressed.add(e.key);else pressed.delete(e.key)
 }
 const axis=x=>Math.sign(x)*Math.max(0,Math.abs(x)-.1)/.9
 function tick(){
  if(!binding)return
  const now=performance.now()
  let pad
  try{pad=Array.from(navigator.getGamepads?.()||[]).find(g=>g?.connected&&g.mapping==='standard')}catch{}
  const x=dragX+pressed.has('ArrowRight')-pressed.has('ArrowLeft')+axis(pad?.axes[0]||0)
  const y=dragY+pressed.has('ArrowDown')-pressed.has('ArrowUp')+axis(pad?.axes[1]||0)
  const z=Number(pressed.has('e'))-Number(pressed.has('q'))+axis(pad?.axes[2]||0)
  binding.step(x,y,z,(now-last)/1000)
  last=now
  const text=pad?'Left stick to tilt · Right stick to roll':'Drag to tilt · Arrow keys · Q / E to roll'
  if($('driveText').textContent!==text)$('driveText').textContent=text
 }
 canvas.addEventListener('pointerdown',e=>{
  if(!binding||e.button!==0||!e.isPrimary)return
  e.stopImmediatePropagation();e.preventDefault()
  start=[e.clientX,e.clientY];pointer=e.pointerId;canvas.setPointerCapture(pointer)
 },true)
 canvas.addEventListener('pointermove',e=>{
  if(!binding||pointer!==e.pointerId)return
  const scale=Math.max(90,Math.min(canvas.clientWidth,canvas.clientHeight)*.27)
  dragX=(e.clientX-start[0])/scale;dragY=(e.clientY-start[1])/scale
 },true)
 for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(pointer===e.pointerId)release()},true)
 addEventListener('keydown',key);addEventListener('keyup',key)
 addEventListener('blur',release)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
 $('endDrive').onclick=stop
 $('drive').onclick=()=>{notify();startDrive()}
 return {tick,stop,get active(){return !!binding}}
}
