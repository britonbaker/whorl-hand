import {fitPrint} from './print-fit.js'
import {carry,defaultsPhysics} from './grip-response.js'
import {tissueView} from './anatomy-view.js'
import {section} from './section.js'
import {skeleton} from './skeleton.js'
import {attachLayers,fitBiology} from './hand-kit.js'
import {circulation} from './circulation.js'
import {fitSafe} from './limits.js'
import {createDiffusion} from './diffusion.js'
import {fadeMaterial} from './fade.js'
import * as T from 'three'
import {environment,configureLights} from './light-rig.js'
import {secondScreen} from './display.js'
import {clearance} from './clearance.js'
import {OrbitControls} from './OrbitControls.js'
import {loadHands,newHand,blank,freeHand,aim,place,hold,other,RAD,clamp,smooth} from './hands.js'
import {makeWallpaper,screenTexture,buildPhone,disposePhone} from './phone.js'
export const neutralDrive=()=>({deep:Array(5).fill(1),extensor:Array(5).fill(0)})
export const defaults=()=>({
 mode:'studio',side:'left',selected:'left',grip:'classic',touch:true,
 physics:defaultsPhysics(),
 strength:.97,offset:0,x:.19,y:-.13,angle:44,pressure:.6,forearm:102,gripPressure:.65,pose:'palm',leftThumb:6,rightThumb:-1,
 drive:{left:neutralDrive(),right:neutralDrive()},
 hinges:{left:Array(9).fill(0),right:Array(9).fill(0)},showBones:false,
 bends:{left:[0,0,0,0,0,0],right:[0,0,0,0,0,0]},
 device:{w:72.7,h:150.2,t:8.25,r:12.3,color:'#b9b5ae'},island:true,
 fit:'cover',profiles:{left:blank(),right:blank()},light:0,exposure:1,
 background:'#0d0e10',aspect:'free',view:'Hero',motion:'Tap',duration:2.5,wire:false,split:.5
})
export async function start(canvas,state,progress){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(19,1,75,3600)
 const controls=new OrbitControls(camera,canvas)
 controls.minDistance=37;controls.maxDistance=3800
 controls.enableDamping=false;controls.zoomToCursor=true
 const supportFrame=new T.Group()
 scene.add(supportFrame)
 const root=new T.Group();root.name='Hand Studio';supportFrame.add(root)
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
 let holding=null
 function steady(dt){
  const intensity=reduced.matches?0:state.physics.motion
  const active=holding?.step(dt,root.quaternion,intensity)
  const pose=active?.motion
  if(pose){
   phone.position.copy(active.offset)
   if(dot.visible&&state.grip!=='landscape'){
    dot.position.x=touchPoint.x+active.offset.x
    dot.position.y=touchPoint.y+active.offset.y
   }
   supportFrame.position.fromArray(pose.position)
   supportFrame.rotation.set(...pose.rotation)
  }else{
   phone?.position.set(0,0,0)
   supportFrame.position.set(0,0,0);supportFrame.rotation.set(0,0,0)
  }
  const line=document.getElementById('loadStatus')
  if(line&&holding){
   const r=holding.status
   const label=!r.contacts?'Released':r.slip>.13?'Slip risk':r.boost>.04?'Tightening grip':'Supported'
   const text=label+' · '+r.weight.toFixed(2)+' N weight'+(r.contacts?' · '+Math.round(r.boost*100)+'% extra squeeze':'')+(r.slipMM>.02?' · '+r.slipMM.toFixed(2)+' mm slip':'')
   if(line.textContent!==text)line.textContent=text
  }
  return active&&(active.changed||intensity>0)
 }
 const lights=configureLights(scene)
 const original=screenTexture(makeWallpaper())
 const sampleNext=screenTexture(secondScreen())
 let texture=original,next=sampleNext
 const loading=loadHands(progress)
 scene.environment=environment(renderer);scene.environmentIntensity=.39
 await loading
 const first=newHand(2),second=newHand(2)
 root.add(first,second)
 const layers=[first,second].map(attachLayers)
 const guides=[first,second].map(skeleton)
 function respond(dt){
  let changed=!!steady(dt)
  for(const l of layers)if(l.mesh.visible&&l.tick(dt))changed=true
  return changed
 }
 let phone,dirty=true,liftFor=()=>0
 const touchPoint=new T.Vector2()
 const dot=new T.Mesh(new T.CircleGeometry(1,48),new T.MeshBasicMaterial({
  color:0x110701,transparent:true,opacity:.17,depthWrite:false
 }))
 const spot=document.createElement('canvas');spot.width=spot.height=128
 const pen=spot.getContext('2d'),grad=pen.createRadialGradient(64,64,0,64,64,64)
 grad.addColorStop(0,'#000f');grad.addColorStop(.42,'#0006');grad.addColorStop(1,'#0000')
 pen.fillStyle=grad;pen.fillRect(0,0,128,128)
 dot.material.map=new T.CanvasTexture(spot)
 dot.name='Touch shadow';root.add(dot)
 const request=()=>{dirty=true}
 const thumbKeys=new Map()
 function prepareThumb(mesh){
  mesh.userData.thumbContact=1
  const rest=mesh.geometry.attributes.digit.data.array
  const p=mesh.geometry.attributes.position,n=mesh.geometry.attributes.normal,keys=[]
  const thumb=mesh.geometry.userData.chains[0].nodes.map(v=>v.clone())
  for(let i=0;i<p.count;i++)if(rest[i*16+11]===0){
   const s=-rest[i*16+1]
   if(s>85){
    const loaded=[p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i)]
    const rest=mesh.userData.freeThumb?.get(i)||loaded
    keys.push(i,...loaded,...rest,smooth(85,113,s),mesh.geometry.attributes.load.getX(i))
   }
  }
  thumbKeys.set(mesh,{v:new Float32Array(keys),thumb,loadedLayers:mesh.geometry.attributes.strata.array.slice()})
 }
 function thumbs(a,b){
  if(state.grip!=='landscape'||state.mode!=='studio')return
  for(const [ob,lift] of [[first,a],[second,b]]){
   if(!ob.visible)continue
   const key=thumbKeys.get(ob)
   if(!key)continue
   const {v,thumb}=key,{position:p,normal:n}=ob.geometry.attributes
   const {x,z}=thumb[0],angle=lift/38
   const nodes=ob.geometry.userData.chains[0].nodes
   for(const [i,base] of thumb.entries()){
    const dx=base.x-x,dz=base.z-z,c=Math.cos(angle),s=Math.sin(angle)
    nodes[i].set(x+c*dx-s*dz,base.y,z+s*dx+c*dz)
   }
   const unload=smooth(0,1.35,lift),load=ob.geometry.attributes.load
   ob.userData.thumbContact=1-unload
   const strata=ob.geometry.attributes.strata,{rest}=ob.geometry.userData.tissue
   const compressed=thumbKeys.get(ob).loadedLayers
   for(let i=0;i<v.length;i+=15){
    const sample=j=>v[i+j]+unload*(v[i+j+6]-v[i+j])
    const id=v[i],dx=sample(1)-x,dz=sample(3)-z,rad=angle*v[i+13]
    const co=Math.cos(rad),si=Math.sin(rad)
    p.setXYZ(id,x+co*dx-si*dz,sample(2),z+si*dx+co*dz)
    n.setXYZ(id,co*sample(4)-si*sample(6),sample(5),si*sample(4)+co*sample(6))
    load.setX(id,(1-unload)*v[i+14])
    for(let k=id*4;k<id*4+4;k++)strata.array[k]=compressed[k]+unload*(rest[k]-compressed[k])
   }
   strata.needsUpdate=p.needsUpdate=n.needsUpdate=load.needsUpdate=true
  }
  request()
 }
 function device(){
  if(phone)disposePhone(phone)
  phone=buildPhone(state,texture,next);root.add(phone)
  phone.visible=state.mode==='studio';request()
 }
 function touch(x=state.x,y=state.y,z=0,shear=0){
  if(state.grip==='landscape')return
  if(!second.visible||state.mode!=='studio')return
  const a=x*(state.device.w-5),b=y*(state.device.h-5)
  const obstruction=liftFor(a,b)
  z=Math.max(z-state.pressure,obstruction)
  second.userData.obstruction=Math.max(0,obstruction)
  place(second,a,b,z,shear)
  touchPoint.set(a+.65,b-.45);dot.position.set(a+.65+phone.position.x,b-.45+phone.position.y,.024);dot.scale.setScalar(12+Math.max(0,z)*.47)
  dot.material.opacity=.43*Math.exp(-z*.15)
  request()
 }
 function update(){
  const {profiles,side,selected}=state
  first.userData.poseLimited=second.userData.poseLimited=null
  phone.visible=state.mode==='studio'
  first.name=side+' support';second.name=other(side)+' touch'
  dot.visible=phone.visible&&state.touch
  if(phone.visible){
   const wide=state.grip==='landscape'
   first.visible=true;second.visible=state.touch||wide
   fitSafe(first,profiles[wide?'left':side],p=>hold(first,p,wide?'left':side,state))
   if(wide){
    dot.visible=false;first.name='Left';second.name='Right'
    fitSafe(second,profiles.right,p=>hold(second,p,'right',state))
    if(first.visible)prepareThumb(first)
    if(second.visible)prepareThumb(second)
   }else if(state.touch){
    fitSafe(second,profiles[other(side)],p=>{
     freeHand(second,p,other(side),'point')
     aim(second,other(side),state.angle)
    })
    liftFor=first.visible&&second.visible?clearance(first,second):()=>0
    dot.visible=second.visible
    touch()
   }
  }else{
   first.name='Left';second.name='Right'
   first.visible=selected!=='right';second.visible=selected!=='left'
   if(first.visible)fitSafe(first,profiles.left,p=>freeHand(first,p,'left',state.pose,state.pose==='custom'?state.bends.left:null,state.hinges.left,state.pose==='custom'?state.drive.left:null))
   if(second.visible)fitSafe(second,profiles.right,p=>freeHand(second,p,'right',state.pose,state.pose==='custom'?state.bends.right:null,state.hinges.right,state.pose==='custom'?state.drive.right:null))
   if(selected==='both'){
    first.position.x=-81
    second.position.x=81
   }
  }
  for(const mesh of [first,second])if(mesh.visible){
   const field=mesh.userData.handField
   fitPrint(mesh,field,field.profile.print,ready=>{
    request()
    if(state.mode==='hands'&&state.selected!=='both'&&ready.visible)section(ready)
   }).catch(error=>console.warn('Could not fit the print',error))
  }
  holding=phone.visible?carry(state.grip==='landscape'?[first,second]:[first],state):null
  steady(0)
  for(const layer of layers)if(layer.mesh.visible)layer.bind(layer.mesh.name.toLowerCase().split(' ')[0])
  guides.forEach((show,i)=>show(state.showBones&&state.mode==='hands'&&layers[i].mesh.visible))
  if(!phone.visible&&selected!=='both')section(selected==='right'?second:first)
  const readout=document.getElementById('fieldInfo')
  const field=(selected==='right'?second:first).geometry.userData.field
  if(readout&&field)readout.textContent='SDF · '+field.pitch.toFixed(2)+' mm grid · '+field.volume.tetrahedra.toLocaleString('en-US')+' tetrahedra'
  const report=document.getElementById('gripContact')
  if(report&&phone.visible){
   const hands=state.grip==='landscape'?[first,second]:[first]
   const pads=hands.filter(h=>h.visible).flatMap(h=>h.userData.support||[]).filter(p=>p.area>.05)
   const area=Math.round(pads.reduce((sum,p)=>sum+p.area,0))
   report.textContent=pads.length?pads.length+' loaded pad'+(pads.length===1?'':'s')+' · '+area+' mm² at rest':'No fingertip pressure'
  }
  const notice=document.getElementById('poseLimit')
  const issues=[first,second].map(m=>m.userData.poseLimited).filter(Boolean)
  if(notice)notice.textContent=issues.some(i=>i.blocked)?'Hand hidden. Try a different grip or hand size.':
   issues.length?'Hand proportions adjusted for this pose. Your scan is unchanged.':''
  request()
 }
 // One parameter patch at a time, from either the editor or a fitter.
 function setBiology(side,patch){
  if(!['left','right'].includes(side))throw Error('Choose a hand')
  const params=fitBiology(state.profiles[side],patch).biology
  state.profiles[side].biology=params
  for(const layer of layers)if(layer.mesh.visible&&layer.mesh.name.toLowerCase().split(' ')[0]===side)layer.configure(params)
  request()
 }
 function lighting(){
  const {key,fill,rim,group}=lights
  group.rotation.y=state.light*RAD
  renderer.toneMappingExposure=.96*state.exposure
  request()
 }
 const cameraPose=()=>({eye:camera.position.toArray(),target:controls.target.toArray(),fov:camera.fov})
 function applyCamera({eye,target}){
  camera.position.fromArray(eye);controls.target.fromArray(target);controls.update();request()
 }
 let anim=null
 function preset(view,immediate=false){
  state.view=view
  const studio=state.mode==='studio',sign=state.side==='left'?1:-1
  const side=state.selected==='left'?1:-1
  const pair=state.selected==='both'
  const wide=studio&&state.grip==='landscape'
  const span=studio?(wide?Math.max(180,309/camera.aspect):Math.max(state.device.h+78,(state.touch?227:190)/camera.aspect)):Math.max(285,(pair?342:184)/camera.aspect)
  let center=studio?[0,-24,0]:[0,54,0],pitch=0,yaw=0,frame=span
  // A creature can be far larger than a human hand, so frame what is there.
  const odd=!studio&&!pair&&state.profiles[state.selected]?.creature
  if(odd){
   const m=state.selected==='left'?first:second,p=m.geometry.attributes.position,q=new T.Vector3(),box=new T.Box3()
   m.updateMatrixWorld()
   for(let i=0;i<p.count;i+=7)if(q.fromBufferAttribute(p,i).y>-70)box.expandByPoint(q.applyMatrix4(m.matrixWorld))
   const s=box.getSize(q);frame=Math.max(200,s.y*1.22,s.x*1.16/camera.aspect)
   center=[(box.min.x+box.max.x)/2,(box.min.y+box.max.y)/2-.03*frame,0]
  }
  if(view==='Hero'){
   pitch=12;yaw=-17*sign
   center=[0,-21,4]
  }else if(view==='Back')yaw=180
  else if(view==='Edge'){yaw=sign*(wide?49:71);pitch=wide?21:8}
  else if(view==='Touch'){
   center=[state.x*(state.device.w-5),state.y*(state.device.h-5),0]
   yaw=-sign*33;pitch=14;frame=Math.max(96,108/camera.aspect)
  }else if(view==='Pressure'&&second.visible&&studio&&!wide){
   // Aim at the actual plate so changes to pose and proportions carry over.
   const g=second.geometry,{position:p,finish:f,chart}=g.attributes
   const pt=new T.Vector3(),v=new T.Vector3()
   let n=0
   for(let i=0;i<p.count;i++)if(f.getW(i)>.5&&chart.getW(i)===1){
    pt.add(v.fromBufferAttribute(p,i));n++
   }
   second.updateMatrix()
   center=pt.divideScalar(n||1).applyMatrix4(second.matrix).toArray()
   yaw=-sign*(37+.6*(state.angle-44));pitch=31
   frame=Math.max(33,34/camera.aspect)*state.profiles[other(state.side)].size/185
  }else if(view==='Nails'||view==='Folds'){
   const mesh=state.selected==='right'?second:first
   const {position:p,finish:f,digit}=mesh.geometry.attributes
   const pt=new T.Vector3(),v=new T.Vector3()
   const nail=view==='Nails'
   let n=0
   for(let i=0;i<p.count;i++){
    if(f.data.array[i*16+11]!==2)continue
    if(nail?f.getW(i)>.5:Math.abs(digit.getY(i)+62)<7&&digit.getZ(i)<-7){
     pt.add(v.fromBufferAttribute(p,i));n++
    }
   }
   mesh.updateMatrix();center=pt.divideScalar(n||1).applyMatrix4(mesh.matrix).toArray()
   yaw=nail?side*166:side*7;pitch=nail?21:6
   frame=Math.max(nail?41:68,(nail?35:61)/camera.aspect)
  }else if(view==='Detail'){
   const mesh=state.selected==='right'?second:first
   const g=mesh.geometry,pt=new T.Vector3(),p=g.attributes.position
   const ix=g.attributes.digit,surf=g.attributes.finish
   let n=0
   for(let i=0;i<p.count;i++){
    if(ix.getY(i)<-132&&ix.getY(i)>-148&&ix.getZ(i)<-4&&g.attributes.chart.getZ(i)>.5&&g.attributes.finish.data.array[i*16+11]===1){
     pt.add(new T.Vector3().fromBufferAttribute(p,i));n++
    }
   }
   if(n)pt.divideScalar(n)
   mesh.updateMatrix();pt.applyMatrix4(mesh.matrix);center=pt.toArray()
   yaw=side*7;frame=Math.max(34,30/camera.aspect)
  }
  // Leave room for the floating camera controls above an extended tip.
  if(!studio&&!locked&&canvas.clientWidth<720&&canvas.clientHeight<540&&(view==='Front'||view==='Back')){
   const size=(pair?Math.max(state.profiles.left.size,state.profiles.right.size):state.profiles[state.selected].size)/185
   center[1]=70*size
   frame=Math.max(frame,310*size)
  }
  const target=new T.Vector3(...center)
  const distance=frame/(2*Math.tan(camera.fov*RAD/2))
  const end=new T.Vector3().setFromSphericalCoords(distance,(90-pitch)*RAD,yaw*RAD).add(target)
  anim=null
  if(immediate||matchMedia('(prefers-reduced-motion: reduce)').matches){
   applyCamera({eye:end.toArray(),target:center})
  }else{
   const a=new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target))
   const b=new T.Spherical().setFromVector3(end.sub(target))
   b.theta=a.theta+Math.atan2(Math.sin(b.theta-a.theta),Math.cos(b.theta-a.theta))
   anim={a,b,from:controls.target.clone(),to:target,time:performance.now()}
  }
 }
 // Reframe from any orbit angle using the visible surface. Whole-mesh
 // bounds include hundreds of millimetres of invisible arm on some takes.
 function frameAll(){
  anim=null
  root.updateMatrixWorld(true)
  const inv=camera.quaternion.clone().invert(),box=new T.Box3(),pt=new T.Vector3()
  for(const mesh of [first,second]){
   if(!mesh.visible)continue
   const {position:p,finish}=mesh.geometry.attributes
   for(let i=0;i<p.count;i++)if(finish.getZ(i)<state.forearm){
    box.expandByPoint(pt.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld).applyQuaternion(inv))
   }
  }
  if(phone.visible){
   const {w,h,t}=state.device,wide=state.grip==='landscape'
   for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [0,-t-4]){
    box.expandByPoint(pt.set(x*(wide?h:w),y*(wide?w:h),z).applyMatrix4(root.matrixWorld).applyQuaternion(inv))
   }
  }
  const center=box.getCenter(new T.Vector3()).applyQuaternion(camera.quaternion)
  const sz=box.getSize(pt)
  const dist=.5*sz.z+.544*Math.max(sz.x/camera.aspect,sz.y)/Math.tan(camera.fov*RAD/2)
  const eye=new T.Vector3(0,0,dist).applyQuaternion(camera.quaternion).add(center)
  state.view=''
  applyCamera({eye:eye.toArray(),target:center.toArray()})
 }
 let locked=false
 function lockSize(value){locked=value}
 function resize(){
  if(locked)return
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  const old=camera.aspect
  const [cw,ch]=state.aspect.split('/').map(Number)
  camera.aspect=cw/ch||w/h;camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  renderer.setSize(w,h,false)
  if(state.view&&Math.abs(old-camera.aspect)>.01)preset(state.view,true)
  request()
 }
 controls.addEventListener('start',()=>{anim=null})
 controls.addEventListener('change',()=>{
  // Keep enough depth precision to separate the screen, bezel and thin glass.
  camera.near=Math.max(1.5,Math.min(240,camera.position.distanceTo(controls.target)*.25))
  camera.updateProjectionMatrix()
  request()
 })
 // Redraw only the inspection side. Solid depth under the lines prevents
 // back-facing edges showing through the palm, while the phone stays opaque.
 const ink=new T.MeshStandardMaterial({color:'#0a2334',roughness:.67,
   polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1})
 const blueprint=new T.MeshBasicMaterial({color:'#81dcff',wireframe:true,
   transparent:true,opacity:.53,depthWrite:false,toneMapped:false})
 const fade={value:state.forearm}
 fadeMaterial(ink,fade);fadeMaterial(blueprint,fade)
 const overlays=[new T.Mesh(first.geometry,blueprint),new T.Mesh(second.geometry,blueprint)]
 const size=new T.Vector2()
 // Reflect the eye through the glass plane. Flipping the camera's X axis
 // preserves winding. The display shader reverses that flip at sample time.
 const mirrorCam=new T.PerspectiveCamera()
 const invertZ=new T.Matrix4().makeScale(1,1,-1),invertX=new T.Matrix4().makeScale(-1,1,1)
 const plane=[new T.Plane(new T.Vector3(0,0,1),-.025)]
 const reflectWorld=new T.Matrix4(),toLocal=new T.Matrix4(),normal=new T.Vector3()
 // Normalized channels also bound isolated bright specular samples before
 // downsampling. This avoids sparkling edges in the reflected fingernails.
 const mirror=new T.WebGLRenderTarget(1,1,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
 function reflect(){
  if(!phone.visible)return
  const display=phone.userData.display.material.userData
  root.updateWorldMatrix(true,true)
  toLocal.copy(root.matrixWorld).invert()
  normal.set(0,0,1).transformDirection(root.matrixWorld)
  plane[0].set(normal,-normal.dot(new T.Vector3().setFromMatrixPosition(root.matrixWorld))-.025)
  if(plane[0].distanceToPoint(camera.position)<=.2){
   display.mirror(null);return
  }
  camera.updateMatrixWorld()
  reflectWorld.multiplyMatrices(root.matrixWorld,invertZ).multiply(toLocal)
  mirrorCam.matrix.multiplyMatrices(reflectWorld,camera.matrixWorld).multiply(invertX)
  mirrorCam.matrix.decompose(mirrorCam.position,mirrorCam.quaternion,mirrorCam.scale)
  mirrorCam.projectionMatrix.copy(camera.projectionMatrix)
  mirrorCam.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
  renderer.getDrawingBufferSize(size)
  const ratio=Math.min(1,780/Math.max(size.x,size.y))
  mirror.setSize(Math.max(2,Math.round(size.x*ratio)),Math.max(2,Math.round(size.y*ratio)))
  const shadow=renderer.shadowMap.autoUpdate,planes=renderer.clippingPlanes
  const target=renderer.getRenderTarget(),spot=dot.visible
  try{
   phone.visible=dot.visible=false
   renderer.clippingPlanes=plane
   renderer.shadowMap.autoUpdate=false
   renderer.setRenderTarget(mirror)
   renderer.render(scene,mirrorCam)
   display.mirror(mirror.texture)
  }finally{
   renderer.setRenderTarget(target)
   renderer.clippingPlanes=planes
   renderer.shadowMap.autoUpdate=shadow
   phone.visible=true;dot.visible=spot
  }
 }
 const illuminate=createDiffusion(renderer,scene,camera,[first,second])
 const drawMap=tissueView()
 let map=0
 function surfaceView(mode){map=mode;request()}
 function draw(dt=Infinity){
  if(dt!==null)respond(dt)
  first.userData.forearm.value=second.userData.forearm.value=fade.value=state.forearm
  for(const {mesh,hair} of layers)if(mesh.visible)hair.sync()
  if(dt===null&&map&&state.mode==='hands')return drawMap(renderer,scene,camera,[first,second],map,state.forearm)
  reflect()
  illuminate(phone,dot)
  if(!state.wire||state.split<=0)return
  const hands=[first,second],materials=hands.map(m=>m.material)
  renderer.getSize(size)
  renderer.setScissor(0,0,size.x*state.split,size.y)
  renderer.setScissorTest(true)
  const shadows=renderer.shadowMap.autoUpdate
  renderer.shadowMap.autoUpdate=false
  try{
   hands.forEach((mesh,i)=>{
    overlays[i].geometry=mesh.geometry
    mesh.material=ink
    overlays[i].renderOrder=2;mesh.add(overlays[i])
   })
   renderer.render(scene,camera)
  }finally{
   hands.forEach((mesh,i)=>{mesh.material=materials[i];mesh.remove(overlays[i])})
   renderer.shadowMap.autoUpdate=shadows
   renderer.setScissorTest(false)
  }
 }
 let last=performance.now()
 function render(){
  const now=performance.now()
  if(respond(Math.min(.12,(now-last)*.001)))dirty=true
  last=now
  if(anim){
   const {a,b,from,to,time}=anim
   const u=clamp((performance.now()-time)/570,0,1),t=u*u*u*(10-15*u+6*u*u)
   controls.target.lerpVectors(from,to,t)
   const mix=k=>T.MathUtils.lerp(a[k],b[k],t)
   camera.position.setFromSphericalCoords(mix('radius'),mix('phi'),mix('theta')).add(controls.target)
   controls.update()
   dirty=true
   if(u===1)anim=null
  }
  if(dirty||texture.isVideoTexture&&!texture.image.paused){draw(null);dirty=false}
 }
 function setScreen(tex){
  if(texture!==original)texture.dispose()
  if(next&&next!==sampleNext)next.dispose()
  next=tex?null:sampleNext
  texture=tex||original;device()
 }
 function setAfter(tex){
  if(next&&next!==sampleNext)next.dispose()
  next=tex;device()
 }
 function transition(...args){phone.userData.transition(...args);request()}
 // Render a separate palm in the same calibrated view that was used for
 // detector measurements. No cropped photo data is passed to WebGL.
 // view: optional {bends, yaw, pitch} for proportion and pose checks.
 function renderFit(profile,side,back,view=null){
  const frame=document.createElement('canvas')
  frame.width=660;frame.height=850
  const sample=new T.Scene()
  sample.environment=scene.environment;sample.environmentIntensity=.5
  sample.background=new T.Color('#0d0e10')
  const light=configureLights(sample)
  const model=newHand()
  fitSafe(model,profile,p=>view?.bends?freeHand(model,p,side,'custom',view.bends):freeHand(model,p,side,'palm'))
  const blood=circulation(model)
  blood.bind(model.userData.measurements,side)
  blood.tick(Infinity)
  sample.add(model)
  const c=new T.PerspectiveCamera(24,660/850,100,1800)
  c.position.set(0,54,(back?-1:1)*285/(2*Math.tan(12*RAD)))
  if(view?.yaw||view?.pitch)c.position.sub(new T.Vector3(0,54,0)).applyAxisAngle(new T.Vector3(1,0,0),-(view.pitch||0)*RAD).applyAxisAngle(new T.Vector3(0,1,0),(view.yaw||0)*RAD).add(new T.Vector3(0,54,0))
  c.lookAt(0,54,0)
  const exposure=renderer.toneMappingExposure
  try{
   renderer.toneMappingExposure=.96
   renderer.setPixelRatio(1);renderer.setSize(660,850,false)
   renderer.render(sample,c)
   frame.getContext('2d').drawImage(canvas,0,0)
  }finally{
   renderer.toneMappingExposure=exposure
   light.key.shadow.dispose()
   light.rim.shadow.dispose()
   model.customDepthMaterial.dispose();model.geometry.dispose();model.material.forEach(m=>m.dispose())
   resize();draw()
  }
  return frame
 }
 device();update();lighting();resize();preset(state.view,true)
 new ResizeObserver(resize).observe(canvas)
 return {renderer,camera,scene,root,layers,surfaceView,setBiology,first,second,controls,lights,dot,request,draw,render,renderFit,update,touch,thumbs,device,preset,frameAll,resize,lockSize,lighting,applyCamera,cameraPose,setScreen,setAfter,transition,get balance(){return holding?.status??null},get phone(){return phone},get texture(){return texture},get next(){return next},stop(){anim=null}}
}
