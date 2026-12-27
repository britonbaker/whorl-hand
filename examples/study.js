import {still} from './still.js'
import * as T from 'three'
import {OrbitControls} from '../public/OrbitControls.js'
import {createHand} from '../public/hand-kit.js'
import {createDiffusion} from '../public/diffusion.js'

const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true})
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.toneMappingExposure=1.02
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
const scene=new T.Scene(),camera=new T.PerspectiveCamera(20,1,2,2500)
scene.background=new T.Color('#101113')
const ambient=new T.HemisphereLight(0xfff8f1,0xf5c6b9,.97),lights=[]
scene.add(ambient)
for(const [x,y,z,power,color] of [[1,1,1,1.85,0xfff6ec],[-1,.8,-1,2.4,0xf0f4ff],[1,.2,-.6,.58,0xffead6]]){
 const l=new T.DirectionalLight(color,power)
 l.position.set(300*x,300*y,300*z)
 l.castShadow=true;l.shadow.mapSize.set(1536,1536)
 Object.assign(l.shadow.camera,{left:-154,right:154,top:206,bottom:-102,near:60,far:1050})
 l.shadow.camera.updateProjectionMatrix();l.shadow.normalBias=.17;l.shadow.bias=-.0003;l.shadow.radius=3
 lights.push([l,power,l.position.clone()]);scene.add(l)
}
const display=document.querySelector('output')
const initial=location.hash==='#print'?6:0
display.textContent='Building hand…'
const hand=await createHand({side:'left',profile:{print:'W-0032'},pose:initial===6?'palm':'point'}).catch(e=>{
 display.textContent='Could not build hand'
 throw e
})
scene.add(hand.root)
// Optional front and back surface lighting. A host can also use renderer.render directly.
const draw=createDiffusion(renderer,scene,camera,[hand.mesh])
const absent={visible:false}
let dirty=true,index=0,pending=true,settled=false,changedAt=0
const orbit=new OrbitControls(camera,renderer.domElement)
orbit.addEventListener('change',()=>dirty=true)
orbit.minDistance=35;orbit.maxDistance=1400
const exposure=still(renderer,scene,camera,orbit,{key:lights[0][0]})
exposure?.autofocus(()=>{settled=false},{enabled:()=>index===6})
const colors=lights.map(([lamp])=>lamp.color.clone())
function focusPrint(){
 const d=hand.mesh.userData.handField.digits[1]
 hand.root.updateMatrixWorld(true)
 const origin=hand.mesh.localToWorld(d.base.clone())
 const y=d.forward.clone().transformDirection(hand.mesh.matrixWorld)
 const z=d.top.clone().transformDirection(hand.mesh.matrixWorld).negate()
 const x=y.clone().cross(z).normalize()
 hand.root.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,z.clone().cross(x),z)).invert()
 hand.root.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-Math.PI/3))
 orbit.target.copy(origin).addScaledVector(y,d.len*.79).addScaledVector(z,6.25*d.R).addScaledVector(x,1.13*d.R).applyQuaternion(hand.root.quaternion)
 camera.position.copy(orbit.target)
 camera.position.z+=16.4/(2*Math.tan(Math.PI/18)*Math.min(1,camera.aspect))
}
function rake(u){
 const key=lights[0][0],edge=lights[1][0]
 const angle=(24+132*u)*Math.PI/180
 key.position.copy(orbit.target).add(new T.Vector3(Math.cos(angle)*602,Math.sin(angle)*530,226))
 edge.position.copy(orbit.target).add(new T.Vector3(593,-328,-36))
 key.intensity=3.14;key.color.set('#ffe5d4')
 edge.intensity=2.41;edge.color.set('#7088ff')
 for(const lamp of [key,edge]){
  lamp.target.position.copy(orbit.target)
  lamp.target.updateMatrixWorld()
 }
 lights[2][0].intensity=0
 ambient.intensity=.32
}
const slider=document.querySelector('input'),buttons=[...document.querySelectorAll('nav button')]
const sheet=document.querySelector('#sheet'),slack=document.querySelector('#slack'),clay=document.querySelector('#clay')
const neutral=new T.MeshStandardMaterial({color:0xaaa7a4,roughness:.61})
let slackPending=false,releaseAt=null
const replay=document.querySelector('#replay')
replay.onclick=()=>{
 slider.value=100;adjust();hand.update(Infinity)
 releaseAt=performance.now()+420
}
const studies=[
 ['Compression',78,[2.5,2,6],[.65,.62,.8],43],
 ['Finger curl',49,[0,85,-6],[.12,.85,-1],48],
 ['Hair density',64,[-1,41,-14],[-.28,.4,-1],54],
 ['Cuticle width',53,[0,0,0],[0,0,1],29],
 ['Finger bend',51,[0,0,0],[0,0,1],43],
 ['Scattering',63,[0,0,0],[0,0,1],40],
 ['Light angle',63,[0,0,0],[0,0,1],16.4]
]
function select(i){
 index=i
 releaseAt=null;replay.hidden=i!==0
 sheet.hidden=i!==1&&i!==4
 const [name,value,center,v,span]=studies[i]
 slider.value=value;slider.previousElementSibling.textContent=name;slider.setAttribute('aria-label',name)
 buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)))
 hand.root.quaternion.identity()
 hand.setPose(i===0?'point':'palm')
 hand.setMaterial({density:.82,length:1,seal:1,melanin:.64,scatter:1})
 orbit.target.fromArray(center)
 const scale=Math.max(1,(i===1?1.1:.75)/camera.aspect)
 camera.position.fromArray(v).setLength(span*scale/(2*Math.tan(Math.PI/18))).add(orbit.target)
 ambient.intensity=i===5?.48:.97
 lights.forEach(([lamp,power,pos],n)=>{
  lamp.intensity=power
  lamp.position.copy(pos)
  lamp.color.copy(colors[n])
  lamp.target.position.set(0,0,0)
  lamp.target.updateMatrixWorld()
 })
 if(i===6)focusPrint()
 if(i===3){
  const tip=hand.mesh.userData.handField.digits[2]
  orbit.target.copy(tip.end).addScaledVector(tip.forward,-5.7)
  const dir=tip.top.clone().addScaledVector(tip.lateral,.41).addScaledVector(tip.forward,.28).normalize()
  camera.position.copy(orbit.target).addScaledVector(dir,span*scale/(2*Math.tan(Math.PI/18)))
 }
 if(i===5){
  const tip=hand.mesh.userData.handField.digits[2]
  orbit.target.copy(tip.end).addScaledVector(tip.forward,-6)
  const dir=tip.top.clone().negate().addScaledVector(tip.lateral,.62).normalize()
  camera.position.copy(orbit.target).addScaledVector(dir,span*scale/(2*Math.tan(Math.PI/18)))
  lights[0][0].position.copy(dir).multiplyScalar(-406).addScaledVector(tip.lateral,-78)
  lights[0][0].intensity=6.6;lights[1][0].intensity=.07;lights[2][0].intensity=.16
 }
 orbit.update();pending=dirty=true
}
function adjust(){
 const u=Number(slider.value)/100
 if(!index)hand.press(u)
 if(index===1){
  hand.setPose('custom',{bends:[.6*u,.88*u,.95*u,u,.94*u]})
  // Track the joint bisector. Rotate the study, so orbit never flips
  // when the finger rolls past the camera's vertical axis.
  const [a,b]=hand.mesh.userData.handField.digits[2].frames
  const shaft=a.dir.clone().add(b.dir).normalize()
  const dorsal=a.back.clone().add(b.back).normalize()
  const lateral=dorsal.clone().cross(shaft).normalize()
  const basis=new T.Matrix4()
  // Local X,Y,-Z correspond to lateral, shaft and dorsal respectively.
  basis.makeBasis(lateral,shaft,lateral.clone().cross(shaft))
  const q=hand.root.quaternion.setFromRotationMatrix(basis).invert()
  orbit.target.copy(b.a).applyQuaternion(q)
  const dir=new T.Vector3(.42,-.18,-1).normalize()
  camera.position.copy(orbit.target).addScaledVector(dir,136*Math.max(1,.88/camera.aspect))
  orbit.update()
 }
 if(index===2)hand.setMaterial({density:2*u,length:1.29,melanin:.84})
 if(index===3)hand.setMaterial({seal:.3+1.4*u})
 if(index===4){
  const amount=.82*u
  hand.setPose('custom',{bends:[0,amount,amount,amount*.87,amount*.78]})
  const [a,b]=hand.mesh.userData.handField.digits[2].frames
  orbit.target.copy(b.a)
  const dir=a.back.clone().add(b.back).normalize().negate().addScaledVector(b.side,.34).normalize()
  camera.position.copy(orbit.target).addScaledVector(dir,123*Math.max(1,.75/camera.aspect))
  orbit.update()
 }
 if(index===5)hand.setMaterial({scatter:1.6*u})
 if(index===6)rake(u)
 display.textContent=index===6?Math.round(24+132*u)+'°':!index?u.toFixed(2)+' mm':Math.round(100*[1,u,2*u,.3+1.4*u,u,1.6*u][index])+'%'
 dirty=true;pending=false
}
function resize(){
 renderer.setPixelRatio(Math.min(2,devicePixelRatio))
 renderer.setSize(innerWidth,innerHeight,false)
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();dirty=true
 if(index===6){hand.root.quaternion.identity();focusPrint();orbit.update();pending=true}
}
buttons.forEach((b,i)=>b.onclick=()=>select(i))
slider.oninput=()=>{releaseAt=null;pending=true}
slack.oninput=()=>{
 document.querySelector('#amount').textContent=slack.value+'%'
 slackPending=true
}
clay.onclick=()=>{
 clay.setAttribute('aria-pressed',String(clay.getAttribute('aria-pressed')!=='true'))
 dirty=true
}
addEventListener('resize',resize)
resize();select(initial)
let prev=performance.now()
renderer.setAnimationLoop(now=>{
 if(slackPending){
  hand.setAnatomy({slack:Number(slack.value)/100})
  slackPending=false
  dirty=true
 }
 if(pending)adjust()
 let step=Math.min(.14,Math.max(0,(now-prev)*.001))
 if(releaseAt!==null&&now>=releaseAt){
  if(slider.value!=='0'){slider.value=0;adjust()}
  step=(now-Math.max(prev,releaseAt))*.00025
  const ms=Math.floor((now-releaseAt)*.25)
  display.textContent=ms+' ms since release'
  if(ms>800){releaseAt=null;display.textContent='0.00 mm'}
 }
 const moved=hand.update(step)
 prev=now
 if(dirty||moved){
  changedAt=now;settled=false
  if(index===6&&exposure){
   exposure.reset();exposure.single()
  }else if(!sheet.hidden&&clay.getAttribute('aria-pressed')==='true'){
   const hidden=hand.mesh.children.filter(o=>o.visible)
   for(const o of hidden)o.visible=false
   scene.overrideMaterial=neutral
   try{renderer.render(scene,camera)}
   finally{
    scene.overrideMaterial=null
    for(const o of hidden)o.visible=true
   }
  }else draw(absent,absent)
  dirty=false
 }else if(index===6&&exposure&&!settled&&now-changedAt>90){
  settled=exposure.step('print',{samples:40,aperture:1.25,spread:120,reach:0})
 }
})
