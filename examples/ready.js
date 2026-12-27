import {travel} from './travel.js'
import {still} from './still.js'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {loadHand, finishHand} from 'whorl-hand'
import {environment, configureLights} from '../public/light-rig.js'

const whorlReady=import('whorl-three')
const $ = s => document.querySelector(s)
const $$ = s => document.querySelectorAll(s)
const status = $('output'), root = document.documentElement
const canvas = $('canvas'), renderer = new T.WebGLRenderer({canvas, antialias:true, alpha:true})
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.toneMapping = T.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.04
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFShadowMap
renderer.shadowMap.autoUpdate = false
const scene = new T.Scene()
scene.environment = environment(renderer)
scene.environmentIntensity = .37
const lights = configureLights(scene, {unit:.001, maps:[2048,1536]})
const camera = new T.PerspectiveCamera(23,1,.002,4)
const orbit = new OrbitControls(camera,canvas)
orbit.enableDamping = true
orbit.enablePan = false
orbit.minDistance = .023
orbit.maxDistance = 1.45
const {key,rim,fill,bounce} = lights
const exposure = still(renderer,scene,camera,orbit,lights)
let changedAt=0, settled=false
let skinColor=$('[data-color][aria-pressed=true]').dataset.color
const stage = new T.Group()
scene.add(stage)
const motion = travel(camera,orbit,stage,scene,renderer,lights)
function lightFor(view){
  const print=view==='print',nail=view==='nail'
  key.position.set(-.42,.49,.395)
  rim.position.set(.42,.29,-.21)
  key.color.set(print?'#ffe3d1':'#fff2e3')
  rim.color.set(print?'#577aff':'#bed4ff')
  const deep=1-T.MathUtils.smoothstep(new T.Color(skinColor).r,.08,.72)
  key.intensity=print?3.12+1.94*deep:nail?2.03:2.13+.31*deep
  rim.intensity=print?2.4+.88*deep:nail?2.28:2.86
  fill.intensity=print?0:.40
  bounce.intensity=print?0:.36
  scene.environmentIntensity=print?.082:nail?.39:.35
  renderer.toneMappingExposure=print?1.075:.98
  for(const l of [key,rim]){
    l.target.position.set(0,.068,0)
    l.target.updateMatrixWorld()
  }
}

let hand, finish, view = 'hand', to = [0,0,0,0,0,0], dirty = true
const pose = to.slice(), plain = $('[data-skin="plain"]')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
exposure?.autofocus(()=>{
  settled=false
  root.dataset.settled='no'
},{enabled:()=>!!finish&&!motion.running})
function select(button) {
  for (const b of button.parentNode.children) b.setAttribute('aria-pressed', String(b===button))
}
function whole(values){
  const closed=T.MathUtils.smoothstep(Math.min(...values.slice(1,5)),0,.97)
  const height=Math.max((innerHeight<490?.33:innerWidth<656?.334:.29)*(1-.27*closed),(.183-.052*closed)/camera.aspect)
  return {
    aim:new T.Vector3(.019*(1-closed),.087-.032*closed,.004+.021*closed),
    distance:height/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))
  }
}
function followPose(before){
  const a=whole(before),b=whole(pose)
  camera.position.sub(orbit.target).multiplyScalar(b.distance/a.distance)
  orbit.target.sub(a.aim).add(b.aim)
  camera.position.add(orbit.target)
}
function frame(animate=false) {
  const from=animate&&!reduced.matches?motion.read():null
  motion.cancel()
  orbit.enableDamping=false
  orbit.update()
  orbit.enableDamping=true
  // Use the same orbit controller after changing the up vector.
  // OrbitControls stores a basis in its constructor, so keep +Y up and
  // supply the roll on the hand's parent for the macro views.
  const aspect = camera.aspect
  stage.quaternion.identity()
  stage.updateMatrixWorld(true)
  const close = view !== 'hand'
  lightFor(view)
  if (!close) {
    const {aim,distance}=whole(to)
    orbit.target.copy(aim)
    camera.position.copy(aim).addScaledVector(new T.Vector3(.12,.07,1).normalize(),distance)
  } else if (view==='palm'){
    const at=finish.whorl.hands[0].at('palm')
    orbit.target.copy(at.position).addScaledVector(at.up,6*at.mm)
    const distance=78*at.mm/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2))*Math.min(1,aspect))
    camera.position.copy(orbit.target).addScaledVector(new T.Vector3(.25,-.02,1).normalize(),distance)
    key.position.set(-.41,.32,.16)
    key.intensity=3.36
  } else {
    const tip=finish.whorl.hands[0].at('index')
    const print=view==='print'
    const z=tip.normal.clone().multiplyScalar(print?1:-1)
    const x=tip.up.clone().cross(z).normalize()
    const y=z.clone().cross(x)
    const basis=new T.Matrix4().makeBasis(x,y,z)
    const tipCenter=tip.position.clone()
      .addScaledVector(tip.normal, print?0:-12*tip.mm)
      .addScaledVector(tip.up,print?-.8*tip.mm:-1.5*tip.mm)
    stage.quaternion.setFromRotationMatrix(basis).invert()
    stage.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),print?-Math.PI/3:-.55))
    const center=tipCenter.applyQuaternion(stage.quaternion)
    const shortSide=print ? 15.6 : 26
    const distance=shortSide*tip.mm/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2))*Math.min(1,aspect))
    orbit.target.copy(center)
    camera.position.copy(center).add(new T.Vector3(0,0,distance))
    if(print)for (const [lamp,v] of [[key,[-.465,.48,.2]],[rim,[.6,-.35,-.02]]]){
      lamp.position.copy(center).add(new T.Vector3(...v))
      lamp.target.position.copy(center);lamp.target.updateMatrixWorld()
    }
  }
  camera.lookAt(orbit.target)
  orbit.update()
  if(from)motion.start(from)
  renderer.shadowMap.needsUpdate=true
  dirty = true
}
function resize(){
  renderer.setSize(innerWidth,innerHeight,false)
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  if (hand) frame()
}
new ResizeObserver(resize).observe(document.body)
resize()
orbit.addEventListener('change',()=>{dirty=true})
let previous=0
function tick(t){
  const dt=Math.min(.08,Math.max(0,(t-previous)/1000))
  previous=t
  const posing=pose.some((v,i)=>v!==to[i])
  if (posing) {
    const before=pose.slice()
    const k = reduced.matches ? 1 : 1-Math.exp(-dt*11)
    for(let i=0;i<pose.length;i++) pose[i] = Math.abs(pose[i]-to[i])<.0004 ? to[i] : T.MathUtils.lerp(pose[i],to[i],k)
    hand.setBends(pose)
    if(view==='hand'&&!motion.running)followPose(before)
    hand.scene.updateMatrixWorld(true)
    finish?.update()
    renderer.shadowMap.needsUpdate=true
    dirty=true
  }
  if (motion.advance(t)) {
    renderer.shadowMap.needsUpdate=true
    dirty=true
  }
  orbit.update()
  if (dirty) {
    exposure?.reset()
    settled=false
    changedAt=t
    root.dataset.settled='no'
    if(exposure)exposure.single()
    else renderer.render(scene,camera)
    dirty=false
    root.dataset.pose=pose.join(',')
  } else if (finish && !settled && t-changedAt>105) {
    settled=!exposure||exposure.step(view)
    if(settled) root.dataset.settled='yes'
  }
}
function showView(button) {
  view=button.dataset.view
  if(view!=='hand'){
    // Frame the open fingertip, then let the hand open as we move in.
    const open=$('[data-to]')
    select(open)
    to=open.dataset.to.split(',').map(Number)
    if(reduced.matches)pose.splice(0,pose.length,...to)
    hand.setBends(to)
    hand.scene.updateMatrixWorld(true)
    finish.update()
  }
  select(button)
  frame(true)
  if(view!=='hand'&&pose.some((v,i)=>v!==to[i])){
    hand.setBends(pose)
    hand.scene.updateMatrixWorld(true)
    finish.update()
  }
}
async function start(){
  performance.mark('rig-start')
  hand=await loadHand()
  performance.mark('rig-loaded')
  stage.add(hand.scene)
  for(const m of hand.meshes) m.castShadow=m.receiveShadow=true
  frame()
  for(const b of $$('[data-view]')) b.onclick=()=>showView(b)
  for(const b of $$('[data-to]')) b.onclick=()=>{
    to=b.dataset.to.split(',').map(Number)
    if(view!=='hand') showView($('[data-view="hand"]'))
    else if(motion.running)frame(true)
    select(b)
  }
  let wantsSkin=true
  for(const b of $$('[data-skin]')) b.onclick=()=>{
    wantsSkin=b!==plain
    if(finish) finish.enabled=wantsSkin
    select(b)
    renderer.shadowMap.needsUpdate=true
    dirty=true
  }
  status.textContent='Growing fingerprints…'
  renderer.setAnimationLoop(tick)
  const {addWhorl}=await whorlReady
  performance.mark('skin-start')
  const built=await finishHand(hand,addWhorl,{
    roundTips:true,roundJoints:true,color:skinColor,print:'W-0032',
    skin:{glow:.5,redness:.64,shine:.54,depth:1.16,dryness:.4,age:.44},
    creases:{carvedDepth:.68},
    ridges:{height:.91,scatter:.9,thickness:.7}
  })
  performance.mark('skin-ready')
  built.enabled=false
  status.textContent='Lighting skin…'
  try {
    if(exposure)await exposure.compile(built.surface)
    else await renderer.compileAsync(built.surface,camera,scene)
  } catch(e) {
    built.dispose()
    throw e
  }
  performance.mark('skin-compiled')
  finish=built
  function tint() {
    const {tone}=finish.whorl.hands[0]
    tone.set(skinColor)
    finish.plates?.color.set(skinColor)
    for(const m of hand.mesh.material) m.color.set(m.name==='Nail'?tone.nail:skinColor)
  }
  tint()
  for (const b of $$('[data-color]')) {
    b.disabled=false
    b.onclick=()=>{
      select(b)
      skinColor=b.dataset.color
      tint()
      if(motion.running){frame(true);return}
      const old=motion.read()
      lightFor(view)
      if (view==='print'||view==='palm') {
        for (const [j,l] of [key,rim].entries()){
          l.position.copy(old.lighting[j].at)
          l.target.position.copy(old.lighting[j].target)
          l.target.updateMatrixWorld()
        }
        if (view==='palm') key.intensity=3.36
      }
      renderer.shadowMap.needsUpdate=true
      dirty=true
    }
  }
  const skin=$('[data-skin="whorl"]')
  skin.disabled=false
  for(const b of $$('[data-view]')) b.disabled=false
  finish.enabled=wantsSkin
  select(wantsSkin?skin:plain)
  renderer.shadowMap.needsUpdate=true
  dirty=true
  tick(performance.now())
  status.textContent=finish.whorl.notes.join(' ')
  performance.mark('skin-shown')
  root.dataset.ready='yes'
}
start().catch(e=>{
  console.error(e)
  status.textContent=hand ? 'Plain hand only. '+e.message : 'Could not load the hand. '+e.message
  root.dataset.ready='error'
})
