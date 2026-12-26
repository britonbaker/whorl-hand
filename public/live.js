// Live view of a rigged hand. Five bends drive bones and corrective morph
// targets every frame. The camera mode reads 21 hand landmarks per frame
// and turns them into the same five bends plus a wrist pose. Touch adds
// soft flesh under the skin (WebGPU) that dents where something presses.
import * as T from 'three'
import {GLTFLoader} from './GLTFLoader.js'
import {MeshoptDecoder} from './meshopt_decoder.module.js'
import {OrbitControls} from './OrbitControls.js'
import {environment,configureLights} from './light-rig.js'
import {attachRig,evaluate} from './rigged-hand.js'
import {icons} from './icons.js'

const $=id=>document.getElementById(id)
const svg=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`
for(const b of document.querySelectorAll('[data-icon]'))b.insertAdjacentHTML('afterbegin',svg(b.dataset.icon))

// Renderer and stage.
const canvas=$('view')
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'})
renderer.setPixelRatio(Math.min(devicePixelRatio,2))
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.toneMappingExposure=.96
renderer.outputColorSpace=T.SRGBColorSpace
// The studio's lights, in metres: a dim softbox environment, a warm key and
// a cool rim that both cast soft shadows, and a low warm fill. The bright
// room environment used before flattened the skin to one pale tone.
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
const scene=new T.Scene()
scene.environment=environment(renderer)
scene.environmentIntensity=.39
const camera=new T.PerspectiveCamera(28,1,.01,10)
const HOME=new T.Vector3(.05,.11,.62),AIM=new T.Vector3(0,.075,0)
camera.position.copy(HOME)
const controls=new OrbitControls(camera,canvas)
controls.target.copy(AIM);controls.enableDamping=true;controls.minDistance=.18;controls.maxDistance=1.6
controls.update()
const {key,rim}=configureLights(scene,{unit:.001,maps:[2048,1536]})
// pivot: wrist placement and orientation. flip: mirror for the other side.
const pivot=new T.Group(),flip=new T.Group()
pivot.add(flip);scene.add(pivot)

const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
let hand=null,glbBytes=null,source='template'
const state={side:'right',bends:[0,0,0,0,0,0,0,0,0],extra:[0,0,0,0],scene:null,baked:{},template:null}

// Skin scatters light under the surface: a lit edge does not end in a hard
// terminator but bleeds red into the shadow, and thin parts (fingertips,
// the web, the rim of a finger) glow when light comes from behind. Add both
// to the physical material's direct light, per directional light. Nails
// keep the plain material.
const SCATTER=`
#if NUM_DIR_LIGHTS>0
{
 vec3 sssN=normalize(normal),sssV=normalize(vViewPosition),sss=vec3(0.);
 for(int i=0;i<NUM_DIR_LIGHTS;i++){
  vec3 L=directionalLights[i].direction,C=directionalLights[i].color;
  float nl=dot(sssN,L);
  // Wrapped diffuse minus the Lambert term the material already has, tinted
  // toward blood and confined to the shadow side of the terminator.
  float lit=max(0.,nl),shade=1.-smoothstep(-.1,.45,nl);
  float wrapR=(max(0.,(nl+.5)/1.5)-lit)*shade,wrapG=(max(0.,(nl+.2)/1.2)-lit)*shade;
  sss+=C*vec3(wrapR,.55*wrapG,.4*wrapG);
  // Back light through thin edges, strongest where the view grazes them.
  float edge=pow(1.-abs(dot(sssN,-sssV)),2.);
  float back=pow(max(0.,dot(sssV,L)),3.);
  sss+=C*vec3(1.,.3,.18)*edge*back*.45;
 }
 reflectedLight.directDiffuse+=sss*diffuseColor.rgb*skinScatter;
}
#endif
`
// Skin surface detail in the rest pose, so it stays on the skin as the hand
// moves: pores and a fine crosshatch break up the CG-smooth highlight, and a
// slow mottle varies the tone. Both fade out where a pixel covers more than
// a pore, so a distant hand does not shimmer. The baked knuckle tint is
// halved: on its own it read as a pink patch over each joint.
const DETAIL_PARS=`
varying vec3 vRest;
float skinHash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float skinNoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(skinHash(i),skinHash(i+vec3(1,0,0)),f.x),mix(skinHash(i+vec3(0,1,0)),skinHash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(skinHash(i+vec3(0,0,1)),skinHash(i+vec3(1,0,1)),f.x),mix(skinHash(i+vec3(0,1,1)),skinHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float skinRelief(vec3 p,float fade){
 // Metres. Pores about 0.35 mm, finer grain 0.15 mm, crosshatch 1 mm.
 float pores=1.-smoothstep(.55,.85,skinNoise(p*2900.));
 float grain=skinNoise(p*6500.)-.5;
 float hatch=abs(sin(dot(p,vec3(2400.,1700.,900.))+2.*skinNoise(p*500.)))+abs(sin(dot(p,vec3(-1500.,2600.,700.))+2.*skinNoise(p*530.)));
 return fade*(-.6*pores+.35*grain-.25*hatch)*2.2e-5;
}
vec3 skinBump(vec3 pos,vec3 n,float h){
 vec3 sx=dFdx(pos),sy=dFdy(pos),r1=cross(sy,n),r2=cross(n,sx);
 float det=dot(sx,r1);
 vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
 return normalize(abs(det)*n-g);
}
`
const DETAIL_COLOR=`
{
 vec3 vc=vColor.rgb,soft=vec3(dot(vc,vec3(.3,.59,.11)));
 diffuseColor.rgb*=mix(vec3(1.),mix(soft,vc,.45)/max(vc,vec3(.001)),skinDetail);
 float mottle=skinNoise(vRest*90.)-.5,blush=skinNoise(vRest*35.+7.)-.5;
 diffuseColor.rgb*=1.+skinDetail*(.07*mottle*vec3(1.,1.08,1.12)+.09*blush*vec3(.25,-.35,-.4));
}
`
const DETAIL_NORMAL=`
{
 float footprint=length(fwidth(vRest))*2900.;
 float fade=skinDetail*(1.-smoothstep(.35,1.1,footprint));
 if(fade>0.)normal=skinBump(-vViewPosition,normal,skinRelief(vRest,fade));
}
`
function skinMaterial(old){
 // A soft, slightly translucent skin read without the studio's full shader.
 const nail=/nail/i.test(old.name)
 const m=new T.MeshPhysicalMaterial({color:old.color,vertexColors:true,roughness:nail?Math.max(.3,old.roughness*.7):Math.max(.5,old.roughness),
  sheen:nail?0:.25,sheenRoughness:.6,sheenColor:new T.Color(0xffb59a),clearcoat:nail?.35:.04,clearcoatRoughness:nail?.25:.55,
  specularIntensity:nail?.7:.5,transparent:old.transparent,depthWrite:!old.transparent})
 m.name=old.name
 if(!nail){
  m.userData.scatter={value:.8}
  m.userData.detail={value:1}
  m.onBeforeCompile=s=>{
   s.uniforms.skinScatter=m.userData.scatter
   s.uniforms.skinDetail=m.userData.detail
   s.vertexShader=s.vertexShader
    .replace('#include <common>','#include <common>\nvarying vec3 vRest;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nvRest=position;')
   s.fragmentShader=s.fragmentShader
    .replace('#include <common>','#include <common>\nuniform float skinScatter,skinDetail;'+DETAIL_PARS)
    .replace('#include <color_fragment>','#include <color_fragment>\n'+DETAIL_COLOR)
    .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+DETAIL_NORMAL)
    .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+SCATTER)
  }
  m.customProgramCacheKey=()=>'hand-skin'
 }
 return m
}

// The studio's own skin and nail shaders on the rig. A rig baked from a
// studio hand keeps that hand's vertex order, so the same hand is rebuilt
// once off screen (about a second), checked vertex by vertex against the
// rig's rest pose, and its skin attributes (pigment, tissue depth, crease
// and joint masks, ridge charts, nail charts) are copied onto the rig with
// its materials. The studio works in millimetres, so the view position the
// shaders see is scaled to millimetres; only directional, hemisphere and
// environment light reach the hand, which do not depend on that distance.
// Anything that does not match (another GLB, an edited mesh) keeps the
// simpler skin above.
// WebGL allows 16 vertex inputs. A skinned mesh uses five and the flesh two
// more, so pigment, joint fit and the three motion scalars are read from a
// float texture by vertex index (three texels per vertex) instead.
const STUDIO_ATTRS=['uv','flow','strata','digit','palm','finish','skinRestUV','skinMasks','chart']
const EXTRA_W=2048
let studioSkin=null
async function upgradeSkin(target,profile){
 const {createHand}=await import('./hand-kit.js')
 const h=await createHand({profile:profile??{},side:target.rigSide,pose:'palm'})
 let keep=false
 try{
  if(target!==hand)return false
  const sm=h.mesh,g=sm.geometry
  sm.updateMatrix()
  const geo=target.mesh.geometry,P=geo.attributes.position,Q=g.attributes.position
  if(!Q||P.count!==Q.count)return false
  const m=new T.Matrix4().makeScale(.001,.001,.001).multiply(sm.matrix),v=new T.Vector3(),w=new T.Vector3()
  let worst=0
  for(let i=0;i<P.count;i+=97){
   v.fromBufferAttribute(Q,i).applyMatrix4(m);w.fromBufferAttribute(P,i)
   worst=Math.max(worst,v.distanceTo(w))
  }
  if(worst>2e-4)return false
  for(const name of STUDIO_ATTRS)if(!g.attributes[name])return false
  for(const name of ['pigment','jointFit','flexion','load','web'])if(!g.attributes[name])return false
  const rows=Math.ceil(3*P.count/EXTRA_W),data=new Float32Array(4*EXTRA_W*rows)
  const {pigment,jointFit,flexion,load,web}=g.attributes
  for(let i=0;i<P.count;i++){
   const o=12*i
   data[o]=pigment.getX(i);data[o+1]=pigment.getY(i);data[o+2]=pigment.getZ(i)
   data[o+4]=jointFit.getX(i);data[o+5]=jointFit.getY(i);data[o+6]=jointFit.getZ(i)
   data[o+8]=flexion.getX(i);data[o+9]=load.getX(i);data[o+10]=web.getX(i)
  }
  const extra=new T.DataTexture(data,EXTRA_W,rows,T.RGBAFormat,T.FloatType)
  extra.magFilter=extra.minFilter=T.NearestFilter;extra.needsUpdate=true
  const [skin,nail,sleeve]=sm.material
  const metric=mat=>{
   const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
   mat.onBeforeCompile=function(sh,r){
    compile.call(this,sh,r)
    sh.vertexShader=sh.vertexShader.replace('vViewPosition = - mvPosition.xyz;','vViewPosition = - mvPosition.xyz*1000.;')
     .replace('attribute vec3 pigment;','uniform sampler2D skinExtra;\nvec4 skinFetch(int k){int t=3*gl_VertexID+k;return texelFetch(skinExtra,ivec2(t%2048,t/2048),0);}')
     .replace('attribute vec3 jointFit;','').replace('attribute float flexion,load,web;','')
     .replace('pigmentation=pigment;','pigmentation=skinFetch(0).xyz;').replace('jointFitV=jointFit;','jointFitV=skinFetch(1).xyz;')
     .replace('flexV=flexion;','flexV=skinFetch(2).x;').replace('pressureV=load;webV=web;','pressureV=skinFetch(2).y;webV=skinFetch(2).z;')
    // The studio views a hand from a few framed angles. Here the camera can
    // look along any edge, where the fine relief turns a normal away from
    // the eye and the direct specular term runs away to white. Keep shading
    // normals facing the eye and give the direct highlight a ceiling.
    sh.fragmentShader=sh.fragmentShader
     .replace('#include <lights_fragment_begin>','{vec3 eye=normalize(vViewPosition);float facing=dot(normal,eye);if(facing<.08)normal=normalize(normal+(.08-facing)*eye);}\n#include <lights_fragment_begin>')
     .replace('#include <aomap_fragment>','reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(.85));\n#include <aomap_fragment>')
    sh.uniforms.skinExtra={value:extra}
   }
   mat.customProgramCacheKey=()=>key+'-metres'
   mat.needsUpdate=true
   return mat
  }
  const pick={Skin:metric(skin),Nail:metric(nail),Forearm:metric(sleeve)}
  target.root.traverse(o=>{
   if(!o.isMesh)return
   for(const name of STUDIO_ATTRS)o.geometry.setAttribute(name,g.attributes[name])
   // Vertex colour only carried the export's basic tint and forearm fade.
   o.geometry.deleteAttribute('color')
   const old=o.material,next=pick[old.name]
   if(!next)return
   o.material=next;old.dispose()
  })
  skin.addEventListener('dispose',()=>extra.dispose())
  studioSkin={h,materials:[skin,nail,sleeve]}
  keep=true
  return true
 }finally{if(!keep)h.dispose()}
}
function dropStudioSkin(){
 if(!studioSkin)return
 // The materials now belong to the rig being replaced, which disposes them.
 const {h}=studioSkin;studioSkin=null
 h.mesh.material=[];h.dispose()
}
async function show(bytes,{side,origin,label,profile}){
 const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
 const rigged=attachRig(gltf.scene)
 gltf.scene.traverse(o=>{
  if(!o.isMesh)return
  o.frustumCulled=false
  o.castShadow=o.receiveShadow=true
  o.material=Array.isArray(o.material)?o.material.map(skinMaterial):skinMaterial(o.material)
 })
 if(hand){flip.remove(hand.root);hand.root.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}})}
 dropStudioSkin()
 hand={...rigged,root:gltf.scene,rigSide:rigged.rig.side??'right'}
 flip.add(gltf.scene)
 glbBytes=bytes;source=origin
 let tris=0
 gltf.scene.traverse(o=>{if(o.isMesh)tris+=o.geometry.index.count/3})
 $('tris').textContent=Math.round(tris/1000)+'k'
 $('who').textContent=label
 calibrate()
 setSide(side,false)
 hand.setBends(state.bends)
 flesh?.dispose();flesh=null;fleshing=null
 const target=hand
 skinning=upgradeSkin(target,profile).catch(e=>{console.warn('Studio skin unavailable',e);return false}).then(ok=>{
  if(target!==hand)return ok
  $('who').title=ok?'Studio skin':'Basic skin'
  if(touchOn&&!flesh&&!fleshing)fleshing=startFlesh()
  return ok
 })
}
let skinning=null

// Side. A rig of the other side is mirrored until a matching one exists.
function setSide(side,rebuild=true){
 state.side=side
 for(const b of document.querySelectorAll('[data-side]'))b.setAttribute('aria-pressed',b.dataset.side===side)
 const scan=state.scene?.state?.profiles?.[side]
 if(rebuild&&scan&&scan.source!=='Template'&&source!=='file'){bakeScene(state.scene,side);return}
 if(!hand)return
 flip.scale.x=hand.rigSide===side?1:-1
}
for(const b of document.querySelectorAll('[data-side]'))b.onclick=()=>{stopTracking();exitOverlay();setSide(b.dataset.side)}

// Bend dials and poses.
const NAMES=['Thumb','Index','Middle','Ring','Little','Spread','Lift','Grip','Tip']
const dials=NAMES.map((name,d)=>{
 const wrap=document.createElement('div');wrap.className='dial'
 wrap.innerHTML=`<label for="b${d}">${name}<output id="o${d}">0</output></label><input id="b${d}" type="range" min="${d===5||d===6||d===8?-1:0}" max="1" step=".01" value="0"${d===5?' title="Thumb spread: toward the fingers (left) or wide open (right)"':''}>`
 $('dials').append(wrap)
 const input=wrap.querySelector('input')
 if(d>=6)input.title=['Lift the thumb out of the palm plane','Close the fingertips and wrap the opposed thumb','Bend the end joint of the thumb'][d-6]
 input.oninput=()=>{stopMotion();state.bends[d]=+input.value;apply()}
 return input
})
const POSES={Open:[0,0,0,0,0,0,0,0],Relax:[.22,.26,.32,.38,.44,0,0,0],Point:[.85,0,1,1,1,0,0,0],Fist:[1,1,1,1,1,-.8,0,1],'Thumbs up':[.18,1,1,1,1,.84,.17,1],Wave:null}
for(const target of Object.values(POSES))if(target)target.push(0)
let motion=null
function stopMotion(){motion=null;for(const b of $('poses').children)b.setAttribute('aria-pressed',false)}
for(const [name,target] of Object.entries(POSES)){
 const b=document.createElement('button');b.textContent=name
 b.onclick=()=>{
  stopTracking();exitOverlay()
  const from=state.bends.slice(),start=performance.now()
  const roll=name==='Thumbs up'?(state.side==='left'?-1:1)*1.23:0
  const startRoll=pivot.rotation.z
  motion=target?{from,target,start,startRoll,roll}:{wave:true,start,startRoll,roll}
  for(const x of $('poses').children)x.setAttribute('aria-pressed',x===b)
 }
 $('poses').append(b)
}
function unitProgress(value){const t=Math.max(0,Math.min(1,value));return t*t*(3-2*t)}
function stepMotion(now){
 if(!motion)return
 const uRoll=unitProgress((now-motion.start)/420)
 pivot.rotation.z=motion.startRoll+(motion.roll-motion.startRoll)*uRoll
 if(motion.wave){
  const t=(now-motion.start)/1000
  state.bends=[4.5,0,1,2,3].map(lag=>.5-.5*Math.cos(Math.max(0,t*2.1-lag*.35)))
  state.bends.push(-.5+.5*Math.cos(t*2.1),0,0,0)
 }else{
  const u=Math.min(1,(now-motion.start)/420),e=u<.5?2*u*u:1-(-2*u+2)**2/2
  state.bends=motion.from.map((v,d)=>v+(motion.target[d]-v)*e)
  if(u>=1){motion=null}
 }
 apply()
}
let poseCost=0
function apply(){
 if(!hand)return
 const t=performance.now()
 hand.setBends(state.bends)
 if(state.extra.some(Boolean)){
  const local=extraPose(hand.bones.map(b=>[0,0,0,...b.quaternion.toArray()]),state.extra)
  EXTRA_BONES().forEach(i=>hand.bones[i].quaternion.fromArray(local[i],3))
 }
 poseCost=poseCost*.9+(performance.now()-t)*.1
 state.bends.forEach((v,d)=>{if(document.activeElement!==dials[d])dials[d].value=v;$('o'+d).textContent=v.toFixed(2)})
}

// Hand landmarks to bends. Each measure is computed the same way on the
// rig's own bend tables, then matched, so no constants need tuning.
const tmpM=new T.Matrix4(),tmpQ=new T.Quaternion(),tmpV=new T.Vector3(),ONE=new T.Vector3(1,1,1)
function worldPose(local,parents){
 const out=[]
 local.forEach((p,i)=>{
  const m=new T.Matrix4().compose(tmpV.set(p[0],p[1],p[2]),tmpQ.set(p[3],p[4],p[5],p[6]),ONE)
  out[i]=parents[i]<0?m:out[parents[i]].clone().multiply(m)
 })
 return out.map(m=>({p:new T.Vector3().setFromMatrixPosition(m),y:new T.Vector3().setFromMatrixColumn(m,1).normalize()}))
}
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,a.clone().normalize().dot(b.clone().normalize()))))
let curves=null
const B=name=>hand.rig.bones.indexOf(name)
function calibrate(){
 const rig=hand.rig,P=rig.parents
 const fingers=['index','middle','ring','little']
 const samples=Array.from({length:33},(_,k)=>k/32)
 curves={b:samples,finger:fingers.map(()=>[])}
 for(const b of samples){
  const w=worldPose(evaluate(rig,[0,b,b,b,b]).local,P)
  fingers.forEach((f,j)=>{
   const pr=w[B(f+'_proximal')],mi=w[B(f+'_middle')]
   curves.finger[j].push(angle(w[B('hand')].y,pr.y)+angle(pr.y,mi.y))
  })
 }
}
function thumbMeasures(w){
 const rig=hand.rig
 const me=w[B('thumb_metacarpal')],pr=w[B('thumb_proximal')],di=w[B('thumb_distal')]
 const tip=di.p.clone().addScaledVector(di.y,rig.lengths?.[B('thumb_distal')]??.024)
 const ii=w[B('index_proximal')].p,li=w[B('little_proximal')].p
 return {flex:angle(me.y,pr.y)+angle(pr.y,di.y),reach:tip.distanceTo(li)/ii.distanceTo(li)}
}
function nearest(curve,samples,value){
 let best=0,err=Infinity
 curve.forEach((v,k)=>{const e=Math.abs(v-value);if(e<err){err=e;best=k}})
 // Refine linearly against the neighbour on the side of the value.
 const k=best,n=curve[k+1]!=null&&(value-curve[k])*(curve[k+1]-curve[k])>0?k+1:curve[k-1]!=null?k-1:k
 if(n===k||curve[n]===curve[k])return samples[k]
 const u=Math.max(0,Math.min(1,(value-curve[k])/(curve[n]-curve[k])))
 return samples[k]+(samples[n]-samples[k])*u
}
const L=a=>new T.Vector3(a.x,-a.y,-a.z)
function landmarkBends(world){
 const p=world.map(L)
 const seg=(a,b)=>p[b].clone().sub(p[a])
 const palmY=seg(0,9)
 const out=[0,0,0,0,0]
 ;[[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]].forEach(([m,a,b],j)=>{
  // Only the first two joints: the end joint of the index opens a little as
  // the thumb closes over it, so with it the total stops rising in a fist.
  const flex=angle(palmY,seg(m,a))+angle(seg(m,a),seg(a,b))
  out[j+1]=nearest(curves.finger[j],curves.b,flex)
 })
 const flex=angle(seg(1,2),seg(2,3))+angle(seg(2,3),seg(3,4))
 const reach=p[4].distanceTo(p[17])/p[5].distanceTo(p[17])
 // The thumb table depends on the index bend, so match on that slice.
 let best=0,err=Infinity
 for(let k=0;k<=16;k++){
  const t=k/16,m=thumbMeasures(worldPose(evaluate(hand.rig,[t,out[1],out[2],out[3],out[4]]).local,hand.rig.parents))
  const e=((m.reach-reach)/.6)**2+.35*((m.flex-flex)/1.2)**2
  if(e<err){err=e;best=t}
 }
 out[0]=best
 out[5]=out[6]=out[7]=out[8]=0
 return out
}
// Left or right from geometry. With X from little to index knuckle and Y
// from wrist to middle knuckle, X×Y points out of the palm of a right hand
// and out of the back of a left one. Fingers curl toward the palm, so the
// fingertips tell the two apart. A flat hand keeps the last answer.
let handed='right'
function chirality(world){
 const p=world.map(L)
 const X=p[5].clone().sub(p[17]),Y=p[9].clone().sub(p[0]),Z=X.cross(Y).normalize()
 let s=0
 for(const [m,t] of [[5,8],[9,12],[13,16],[17,20],[2,4]])s+=p[t].clone().sub(p[m]).dot(Z)/p[t].distanceTo(p[m])
 if(Math.abs(s)>.35)handed=s>0?'right':'left'
 return handed
}

// Overlay on a real hand. The tracker gives 21 landmarks in the image and
// the same 21 in metres. The rig is posed and placed so its joints land on
// the image landmarks: a rigid pose, five bends, thumb spread and finger
// spread, solved by damped least squares with the bends held near their
// angle-matched values.
const FINGERS=['index','middle','ring','little']
// Finger spread for the overlay fit: a sideways swing of each finger at its
// knuckle, about the bone's own palm normal. It moves bones only, without
// corrective shapes, so the fit keeps it small. Thumb spread is a real rig
// control (the sixth bend) with its own shapes.
const EXTRA_BONES=()=>FINGERS.map(f=>B(f+'_proximal'))
const AZ=new T.Vector3(0,0,1),eq=new T.Quaternion()
function extraPose(local,x){
 if(!x?.some(Boolean))return local
 const out=local.slice(),ids=EXTRA_BONES()
 ids.forEach((i,k)=>{
  const q=new T.Quaternion(local[i][3],local[i][4],local[i][5],local[i][6])
  q.multiply(eq.setFromAxisAngle(AZ,x[k]))
  out[i]=[local[i][0],local[i][1],local[i][2],q.x,q.y,q.z,q.w]
 })
 return out
}
function rigJoints(bends,extra){
 const rig=hand.rig,w=worldPose(extraPose(evaluate(rig,bends).local,extra),rig.parents)
 const at=n=>w[B(n)].p,tip=n=>w[B(n)].p.clone().addScaledVector(w[B(n)].y,rig.lengths[B(n)])
 const pts=[at('hand'),at('thumb_metacarpal'),at('thumb_proximal'),at('thumb_distal'),tip('thumb_distal')]
 for(const f of FINGERS)pts.push(at(f+'_proximal'),at(f+'_middle'),at(f+'_distal'),tip(f+'_distal'))
 return pts
}
// Rig space to pivot space, including the mirror for the other side.
function rigToPivot(){
 pivot.updateMatrixWorld(true)
 return new T.Matrix4().copy(pivot.matrixWorld).invert().multiply(hand.bones[0].parent.matrixWorld)
}
// Rotation taking points a onto b (Horn's quaternion method).
function align(a,b,w){
 const S=[[0,0,0],[0,0,0],[0,0,0]]
 a.forEach((p,i)=>{const P=[p.x,p.y,p.z],Q=[b[i].x,b[i].y,b[i].z];for(let r=0;r<3;r++)for(let c=0;c<3;c++)S[r][c]+=w[i]*P[r]*Q[c]})
 const [[xx,xy,xz],[yx,yy,yz],[zx,zy,zz]]=S
 const N=[[xx+yy+zz,yz-zy,zx-xz,xy-yx],[yz-zy,xx-yy-zz,xy+yx,zx+xz],[zx-xz,xy+yx,-xx+yy-zz,yz+zy],[xy-yx,zx+xz,yz+zy,-xx-yy+zz]]
 const c=N.flat().reduce((s,v)=>s+Math.abs(v),0)
 let v=[1,.1,.1,.1]
 for(let k=0;k<200;k++){
  const n=N.map((row,r)=>row.reduce((s,x,j)=>s+x*v[j],0)+c*v[r])
  const l=Math.hypot(...n);v=n.map(x=>x/l)
 }
 return new T.Quaternion(v[1],v[2],v[3],v[0]).normalize()
}
function solveLinear(A,b){
 const n=b.length,M=A.map((r,i)=>[...r,b[i]])
 for(let c=0;c<n;c++){
  let p=c
  for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r
  ;[M[c],M[p]]=[M[p],M[c]]
  const d=M[c][c]||1e-12
  for(let r=0;r<n;r++){if(r===c)continue;const f=M[r][c]/d;if(f)for(let k=c;k<=n;k++)M[r][k]-=f*M[c][k]}
 }
 return M.map((r,i)=>r[n]/(r[i]||1e-12))
}
const spin=(w,q)=>{const a=Math.hypot(w[0],w[1],w[2]);return a<1e-12?q.clone():new T.Quaternion().setFromAxisAngle(new T.Vector3(w[0]/a,w[1]/a,w[2]/a),a).multiply(q).normalize()}
const PRIOR=.15,SPREAD_PRIOR=.05,EXTRA_PRIOR=.1,EXTRA_LIMIT=.35
function fitOverlay(lm,world,iw,ih,fov,warm,iterations=10,locked=false){
 // Start the image fit inside the legacy pose family, then release the
 // additional joints. Reject a refinement that worsens landmark distance.
 if(!warm&&!locked){
  const prior=fitOverlay(lm,world,iw,ih,fov,null,iterations,true)
  const next=fitOverlay(lm,world,iw,ih,fov,prior,Math.min(iterations,18))
  let best=next.error<prior.error?next:prior
  if(iterations>20){
   // A second start helps escape the spread stop in folded poses.
   const wide=fitOverlay(lm,world,iw,ih,fov,{...prior,b:[...prior.b.slice(0,6),0,.9,0]},20)
   if(wide.error<best.error)best=wide
  }
  return best
 }
 const fy=ih/2/Math.tan(fov*Math.PI/360),cx=iw/2,cy=ih/2
 const P=lm.map(p=>[p.x*iw,p.y*ih])
 const span=Math.hypot(P[9][0]-P[0][0],P[9][1]-P[0][1])||1
 const b0=landmarkBends(world),A=rigToPivot()
 const joints=(b,x)=>rigJoints(b,x).map(p=>p.applyMatrix4(A))
 let st
 if(warm){st={...warm,b:warm.b.slice(),x:warm.x.slice()}}
 else{
  // Start from the metric landmarks: scale, rotation, then a depth that
  // matches the hand's size in the image.
  const W=world.map(L),J=joints(b0,null)
  const k=W[0].distanceTo(W[9])/J[0].distanceTo(J[9])
  const mean=v=>v.reduce((s,p)=>s.add(p),new T.Vector3()).multiplyScalar(1/v.length)
  const Js=J.map(p=>p.clone().multiplyScalar(k)),m=mean(Js),mw=mean(W)
  const wt=J.map((_,i)=>[0,1,5,9,13,17].includes(i)?3:1)
  const q=align(Js.map(p=>p.clone().sub(m)),W.map(p=>p.clone().sub(mw)),wt)
  const R=Js.map(p=>p.clone().sub(m).applyQuaternion(q))
  const c2=P.reduce((s,p)=>[s[0]+p[0]/21,s[1]+p[1]/21],[0,0])
  const s3=R.reduce((s,p)=>s+Math.hypot(p.x,p.y),0)/21,s2=P.reduce((s,p)=>s+Math.hypot(p[0]-c2[0],p[1]-c2[1]),0)/21
  const d=fy*s3/s2
  st={k,m,q,T:new T.Vector3((c2[0]-cx)*d/fy,-(c2[1]-cy)*d/fy,-d),b:b0.slice(),x:[0,0,0,0]}
 }
 function residuals(s,J){
  const out=[]
  for(let i=0;i<21;i++){
   const X=J[i].clone().multiplyScalar(s.k).sub(s.m).applyQuaternion(s.q).add(s.T),z=Math.max(.02,-X.z)
   out.push((cx+fy*X.x/z-P[i][0])/span,(cy-fy*X.y/z-P[i][1])/span)
  }
  s.b.forEach((v,d)=>out.push((d<5?PRIOR:SPREAD_PRIOR)*(v-b0[d])))
  s.x.forEach(v=>out.push(EXTRA_PRIOR*v))
  return out
 }
 const cost=r=>r.reduce((s,v)=>s+v*v,0)
 let J=joints(st.b,st.x),r=residuals(st,J),E=cost(r),mu=1e-3
 for(let it=0;it<iterations;it++){
  const cols=[]
  for(let j=0;j<19;j++){
   if(locked&&(j>=12&&j<=14)){cols.push(r.map(()=>0));continue}
   const s={...st,b:st.b.slice(),x:st.x.slice(),T:st.T.clone()}
   let e=1e-4,Jj=J
   if(j<3){const w=[0,0,0];w[j]=e;s.q=spin(w,st.q)}
   else if(j<6){s.T.setComponent(j-3,st.T.getComponent(j-3)+e)}
   else if(j<15){e=st.b[j-6]>.99?-2e-3:2e-3;s.b[j-6]+=e;Jj=joints(s.b,s.x)}
   else{e=1e-3;s.x[j-15]+=e;Jj=joints(s.b,s.x)}
   const rj=residuals(s,Jj)
   cols.push(rj.map((v,i)=>(v-r[i])/e))
  }
  const H=cols.map(a=>cols.map(b=>a.reduce((s,v,i)=>s+v*b[i],0))),g=cols.map(a=>a.reduce((s,v,i)=>s+v*r[i],0))
  let accepted=false
  for(let tries=0;tries<12&&!accepted;tries++){
   const Hd=H.map((row,i)=>row.map((v,j)=>i===j?v*(1+mu)+1e-9:v))
   const dx=solveLinear(Hd,g.map(v=>-v))
   const s={...st,q:spin(dx.slice(0,3),st.q),T:st.T.clone().add(new T.Vector3(dx[3],dx[4],dx[5])),b:st.b.map((v,d)=>Math.max(d<5||d===7?0:-1,Math.min(1,v+dx[6+d]))),x:st.x.map((v,k)=>Math.max(-EXTRA_LIMIT,Math.min(EXTRA_LIMIT,v+dx[15+k])))}
   const Jn=joints(s.b,s.x),rn=residuals(s,Jn),En=cost(rn)
   if(En<E){st=s;J=Jn;r=rn;E=En;mu=Math.max(1e-7,mu/3);accepted=true}else mu*=4
  }
  if(!accepted)break
 }
 // Joint error in the image, as a share of palm length (wrist to middle knuckle).
 const proj=J.map(p=>{const X=p.clone().multiplyScalar(st.k).sub(st.m).applyQuaternion(st.q).add(st.T),z=Math.max(.02,-X.z);return [cx+fy*X.x/z,cy-fy*X.y/z]})
 const errs=proj.map((p,i)=>Math.hypot(p[0]-P[i][0],p[1]-P[i][1])/span)
 return {...st,error:errs.reduce((s,v)=>s+v,0)/21,errs,proj,marks:P,b0,fov,iw,ih}
}

// Overlay display. The image fills the window (cover for the camera,
// contain for a photo) and the 3D camera is cut to the same rectangle.
let overlay=null
const video=$('video'),photo=$('photo'),marks=$('marks')
function overlayRect(){
 if(!overlay)return null
 const W=innerWidth,H=innerHeight,{iw,ih}=overlay
 const s=overlay.mode==='camera'?Math.max(W/iw,H/ih):Math.min(W/iw,H/ih)
 const dw=iw*s,dh=ih*s
 return {ox:(W-dw)/2,oy:(H-dh)/2,dw,dh,s}
}
function layoutCamera(){
 const W=innerWidth,H=innerHeight
 if(!overlay){camera.clearViewOffset();camera.fov=28;camera.aspect=W/H;camera.updateProjectionMatrix();return}
 const r=overlayRect()
 camera.fov=overlay.fov;camera.aspect=r.dw/r.dh
 camera.setViewOffset(r.dw,r.dh,-r.ox,-r.oy,W,H)
 camera.position.set(0,0,0);camera.quaternion.identity()
 camera.updateProjectionMatrix()
 marks.width=Math.round(W*devicePixelRatio);marks.height=Math.round(H*devicePixelRatio)
}
function enterOverlay(mode,iw,ih,fov){
 if(touchOn)setTouch(false)
 overlay={mode,iw,ih,fov,fit:null,warm:null}
 document.body.classList.add('overlay')
 document.body.classList.toggle('mirror',mode==='camera')
 document.body.classList.toggle('tracking',mode==='camera')
 controls.enabled=false
 layoutCamera()
}
function exitOverlay(){
 if(!overlay)return
 overlay=null;state.extra=[0,0,0,0];apply()
 document.body.classList.remove('overlay','mirror','tracking','photo')
 photo.removeAttribute('src')
 controls.enabled=true
 pivot.position.set(0,0,0);pivot.quaternion.identity();pivot.scale.setScalar(1)
 layoutCamera()
 camera.position.copy(HOME);controls.target.copy(AIM);controls.update()
 drawMarks()
}
function placeHand(f,smooth){
 const q=f.q,pos=f.T.clone().sub(f.m.clone().applyQuaternion(f.q))
 if(!smooth){smoothQ.copy(q);smoothP.copy(pos)}else{smoothQ.slerp(q,.45);smoothP.lerp(pos,.45)}
 pivot.quaternion.copy(smoothQ);pivot.position.copy(smoothP);pivot.scale.setScalar(f.k)
}
function showFit(f,side){
 $('camNote').textContent=(side==='right'?'Right':'Left')+' hand fitted.'
 $('fitErr').textContent=(f.error*100).toFixed(1)+'%'
 drawMarks()
}
let showJoints=true
function drawMarks(){
 const g=marks.getContext('2d')
 g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,marks.width,marks.height)
 const f=overlay?.fit
 if(!f||!showJoints)return
 const r=overlayRect(),k=devicePixelRatio,sc=r.dw/f.iw
 const at=p=>[(r.ox+p[0]*sc)*k,(r.oy+p[1]*sc)*k]
 g.lineWidth=1.5*k
 g.strokeStyle='#ffb35c'
 f.marks.forEach((p,i)=>{const a=at(p),b=at(f.proj[i]);g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke()})
 for(const [list,fill] of [[f.marks,'#ffffff'],[f.proj,'#7ff0cf']])list.forEach(p=>{
  const [x,y]=at(p);g.beginPath();g.arc(x,y,3.2*k,0,7);g.fillStyle=fill;g.fill();g.strokeStyle='#000000aa';g.lineWidth=1*k;g.stroke()
 })
}
$('opacity').oninput=e=>{canvas.style.opacity=e.target.value}
$('joints').onclick=()=>{showJoints=!showJoints;$('joints').setAttribute('aria-pressed',showJoints);drawMarks()}
$('closeOverlay').onclick=()=>{stopTracking();exitOverlay()}
addEventListener('keydown',e=>{if(e.key==='Escape'&&overlay){stopTracking();exitOverlay()}})

// Landmark detection, one detector per running mode.
const detectors={}
async function detector(mode){
 if(!detectors[mode]){
  const {HandLandmarker,FilesetResolver}=await import('./vision_bundle.mjs')
  const wasm=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm')
  detectors[mode]=await HandLandmarker.createFromOptions(wasm,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',delegate:mode==='VIDEO'?'GPU':'CPU'},
   numHands:mode==='VIDEO'?1:2,runningMode:mode,minHandDetectionConfidence:.5,minTrackingConfidence:.5})
 }
 return detectors[mode]
}
// Left or right. The tracker's own label reads the hand's appearance
// (nails, knuckles, palm lines), which tells a flat palm from a flat back of
// the other hand; geometry cannot. On raw, unmirrored frames its label is
// the true side. When it is unsure, fall back to the fingertip curl.
function sideOf(r,i){
 const h=r.handedness?.[i]?.[0]
 return h&&h.score>=.8?h.categoryName.toLowerCase():chirality(r.worldLandmarks[i])
}
// The largest hand in the picture.
function largest(r){
 let best=-1,area=0
 r.landmarks.forEach((l,i)=>{
  const xs=l.map(p=>p.x),ys=l.map(p=>p.y),a=(Math.max(...xs)-Math.min(...xs))*(Math.max(...ys)-Math.min(...ys))
  if(a>area){area=a;best=i}
 })
 return best
}

// A still photograph.
async function overlayPhoto(blob){
 stopMotion();stopTracking()
 const url=URL.createObjectURL(blob)
 try{
  photo.src=url;await photo.decode()
  const r=(await detector('IMAGE')).detect(photo)
  if(!r.landmarks?.length){toast('No hand found','Use a photo with one hand clearly in view.',null,true);return null}
  const i=largest(r),side=sideOf(r,i)
  setSide(side,!!state.baked[side])
  enterOverlay('photo',photo.naturalWidth,photo.naturalHeight,40)
  document.body.classList.add('photo')
  const f=fitOverlay(r.landmarks[i],r.worldLandmarks[i],photo.naturalWidth,photo.naturalHeight,40,null,40)
  overlay.fit=f
  state.bends=f.b.slice();state.extra=f.x.slice();apply()
  placeHand(f,false)
  showFit(f,side)
  return {error:f.error,errs:f.errs,bends:f.b,extra:f.x,angleBends:f.b0,side,hands:r.landmarks.length}
 }finally{URL.revokeObjectURL(url)}
}

// Camera tracking.
let stream=null,tracking=false,lastVideo=-1,sideVotes=0,seen=0
async function startTracking(){
 stopMotion()
 $('camera').disabled=true
 try{
  toast('Starting the camera','Loading the hand tracker. Frames stay on this device.',null)
  await detector('VIDEO')
  stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720},facingMode:'user'},audio:false})
  video.srcObject=stream;await video.play()
  tracking=true
  enterOverlay('camera',video.videoWidth,video.videoHeight,50)
  $('camera').setAttribute('aria-pressed',true)
  $('camNote').textContent='Hold one hand up to the camera.'
  hideToast()
 }catch(e){
  console.error(e)
  toast('Camera unavailable',e.name==='NotAllowedError'?'Allow camera access for this page, then try again.':e.message,null,true)
 }finally{$('camera').disabled=false}
}
function stopTracking(){
 if(!tracking)return
 tracking=false;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null
 $('camera').setAttribute('aria-pressed',false)
 exitOverlay()
}
$('camera').onclick=()=>tracking?stopTracking():startTracking()
const smoothQ=new T.Quaternion(),smoothP=new T.Vector3()
function track(now){
 if(!tracking||!hand||video.readyState<2||video.currentTime===lastVideo)return
 lastVideo=video.currentTime
 const r=detectors.VIDEO.detectForVideo(video,now)
 if(!r.landmarks?.length){$('camNote').textContent='Hold one hand up to the camera.';seen=0;overlay.warm=null;overlay.fit=null;drawMarks();return}
 seen++
 const userSide=sideOf(r,0)
 sideVotes=userSide===state.side?0:sideVotes+1
 if(sideVotes>8){sideVotes=0;setSide(userSide,!!state.baked[userSide]);overlay.warm=null}
 if(video.videoWidth!==overlay.iw||video.videoHeight!==overlay.ih){overlay.iw=video.videoWidth;overlay.ih=video.videoHeight;layoutCamera()}
 const f=fitOverlay(r.landmarks[0],r.worldLandmarks[0],overlay.iw,overlay.ih,overlay.fov,overlay.warm,overlay.warm?4:12)
 overlay.warm=f;overlay.fit=f
 const a=seen<3?1:.5
 state.bends=state.bends.map((v,d)=>v+(f.b[d]-v)*a)
 state.extra=state.extra.map((v,d)=>v+(f.x[d]-v)*a)
 apply()
 placeHand(f,seen>=3)
 showFit(f,userSide)
}

// Files: a rigged GLB shows at once. A scene bakes the scanned hand here.
async function openFile(file){
 if(!file)return
 if(file.type.startsWith('image/')){overlayPhoto(file);return}
 const bytes=new Uint8Array(await file.arrayBuffer())
 const magic=new TextDecoder().decode(bytes.subarray(0,4))
 if(magic==='glTF'){
  state.scene=null
  await show(bytes,{side:state.side,origin:'file',label:file.name.replace(/\.glb$/i,'')}).catch(e=>toast('Not a rigged hand',e.message,null,true))
  return
 }
 let data
 try{data=JSON.parse(new TextDecoder().decode(bytes))}catch{toast('Unreadable file','Choose a photo of a hand, a rigged GLB or a Hand Studio scene.',null,true);return}
 receiveScene(data)
}
function receiveScene(data){
 const profiles=data.state?.profiles
 if(!profiles?.left&&!profiles?.right){toast('No hands in this file','Choose a Hand Studio scene with a scanned hand.',null,true);return}
 const scanned=['left','right'].filter(s=>profiles[s]&&profiles[s].source!=='Template')
 if(!scanned.length){toast('Template hands','This scene has no scanned hand yet. Scan your hands in the studio first.',null,true);return}
 state.scene=data;state.baked={}
 const sel=data.state.selected
 const side=scanned.includes(sel)?sel:scanned.includes(state.side)?state.side:scanned[0]
 bakeScene(data,side)
}
let baking=null
async function bakeScene(data,side){
 if(state.baked[side]){
  await show(state.baked[side],{side,origin:'scan',label:'Your '+side+' hand',profile:data.state.profiles[side]})
  return
 }
 baking?.abort()
 const ctl=baking=new AbortController()
 toast('Rigging your '+side+' hand','The studio solver poses your hand about 80 times to learn how its skin moves. This takes a minute or two.',0)
 try{
  const [{createHand},{bakeRig},{writeRigGLB}]=await Promise.all([import('./hand-kit.js'),import('./rig-bake.js'),import('./rig-glb.js')])
  const profile=data.state.profiles[side]
  const h=await createHand({profile,side,pose:'palm'})
  try{
   const baked=await bakeRig(h,{progress:p=>toastProgress(p),signal:ctl.signal})
   const bytes=writeRigGLB(baked,{forearm:data.state?.forearm??102})
   state.baked[side]=bytes
   await show(bytes,{side,origin:'scan',label:'Your '+side+' hand',profile})
  }finally{h.dispose()}
  hideToast()
 }catch(e){
  if(e.name==='AbortError'){hideToast();return}
  console.error(e)
  toast('Could not rig this hand',e.message,null,true)
 }finally{if(baking===ctl)baking=null}
}
$('open').onclick=()=>$('file').click()
$('file').onchange=e=>{openFile(e.target.files[0]);e.target.value=''}
addEventListener('dragover',e=>{e.preventDefault();document.body.classList.add('dragging')})
addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('dragging')})
addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('dragging');openFile(e.dataTransfer.files[0])})
$('save').onclick=()=>{
 if(!glbBytes)return
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([glbBytes],{type:'model/gltf-binary'}))
 a.download=(source==='scan'?'My '+state.side+' hand':'Hand Studio hand')+' rigged.glb'
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
// The studio can hand over its current scene without a file.
addEventListener('message',e=>{
 if(e.origin!==location.origin||e.data?.type!=='hand-studio-scene')return
 receiveScene(e.data.scene)
})

// Status card.
function toast(title,text,progress,dismiss=false){
 $('toastTitle').textContent=title;$('toastText').textContent=text
 $('toastBar').parentElement.style.display=progress==null?'none':'block'
 if(progress!=null)$('toastBar').style.width=(progress*100).toFixed(1)+'%'
 $('toastCancel').textContent=dismiss?'Close':'Cancel'
 $('toastCancel').style.display=dismiss||baking||progress!=null?'':'none'
 $('toast').classList.add('show')
}
function toastProgress(p){$('toastBar').style.width=(p*100).toFixed(1)+'%'}
function hideToast(){$('toast').classList.remove('show')}
$('toastCancel').onclick=()=>{baking?.abort();hideToast()}

// Touch. A coarse cage of soft flesh fills the hand (flesh.js, TinyNeDO on
// WebGPU). Press on the hand to push a ball into it: the skin dents under the
// ball, bulges around it, follows it as it slides and springs back when it
// lets go. Each contact also goes out as a 'hand-contact' event on window
// (part, depth, estimated force, point), ready for haptics or game logic.
let flesh=null,fleshing=null,touchOn=false,lastFlesh=0,padLocal=null,samples=null
const probe={on:false,pointer:null,bone:null,local:new T.Vector3(),normal:new T.Vector3(),depth:-.004,target:-.004,
 radius:.011,centre:new T.Vector3(),last:new T.Vector3(),demo:null,aim:null}
// A clear glass ball, so the dent shows through it.
const ball=new T.Mesh(new T.SphereGeometry(1,48,32),new T.MeshPhysicalMaterial({color:0xeef6ff,roughness:.08,metalness:0,clearcoat:1,clearcoatRoughness:.05,
 transparent:true,opacity:.28,depthWrite:false,specularIntensity:1}))
ball.renderOrder=2;ball.visible=false;scene.add(ball)
let ballShown=true
async function setTouch(on){
 touchOn=on
 $('touch').setAttribute('aria-pressed',on)
 document.body.classList.toggle('touching',on)
 if(!on){probe.on=false;probe.demo=null;probe.pointer=null;ball.visible=false;$('demo').setAttribute('aria-pressed',false)
  if(flesh)flesh.touch([]);return}
 stopTracking();exitOverlay()
 if(!flesh&&!fleshing)fleshing=startFlesh()
 await fleshing
}
async function startFlesh(){
 if(!hand)return
 // Patch the materials the hand will keep, after any studio skin swap.
 await skinning
 if(!hand)return
 $('touchNote').textContent='Building the flesh…'
 const target=hand
 const {attachFlesh}=await import('./flesh.js')
 const rig=target.rig,t0=performance.now()
 const f=await attachFlesh({mesh:target.mesh,meshes:target.meshes,lengths:Object.fromEntries(rig.bones.map((n,i)=>[n,rig.lengths?.[i]??0])),
  onContact:report,onStatus:s=>{if(s.state==='fallback')$('touchNote').textContent='Soft flesh needs WebGPU. '+(s.reason||'')}})
 if(target!==hand){f.dispose();return}
 fleshing=null
 if(!f.active){f.dispose();return}
 flesh=f
 const c=f.cage.stats
 $('fleshMeta').textContent=`${c.nodes.toLocaleString()} flesh nodes · ${c.tets.toLocaleString()} cells · built in ${Math.round(performance.now()-t0)} ms`
 $('touchNote').textContent='Press on the hand and hold. Drag to slide.'
 // Palm normal in each bone's own frame, read in the open pose, so pads
 // and palm can be found in any pose.
 const keep=state.bends.slice()
 hand.setBends([0,0,0,0,0,0]);scene.updateMatrixWorld(true)
 const w=n=>hand.bones[B(n)].getWorldPosition(new T.Vector3())
 const n=w('index_proximal').sub(w('little_proximal')).cross(w('middle_proximal').sub(w('hand'))).normalize()
 n.multiplyScalar((hand.rigSide==='right'?1:-1)*Math.sign(flip.scale.x))
 padLocal=hand.bones.map(b=>n.clone().transformDirection(b.matrixWorld.clone().invert()))
 hand.setBends(keep);apply()
 // Every sixth vertex of the hand, for picking.
 const P=hand.mesh.geometry.attributes.position,list=[]
 for(let v=0;v<P.count;v+=6)if(f.cage.vertNodes[4*v]>=0)list.push(v)
 samples=Uint32Array.from(list)
}
// Skinned world position and normal of a drawn vertex (bones only).
const skinM=[],sp=new T.Vector3(),sn=new T.Vector3(),sq=new T.Vector3()
function skinMatrices(){
 const m=hand.mesh
 m.skeleton.bones.forEach((b,i)=>{(skinM[i]??=new T.Matrix4()).multiplyMatrices(b.matrixWorld,m.skeleton.boneInverses[i]).multiply(m.bindMatrix)})
}
function skinned(v,out,normal){
 const g=hand.mesh.geometry,SI=g.attributes.skinIndex,SW=g.attributes.skinWeight
 out.set(0,0,0);normal?.set(0,0,0)
 sp.fromBufferAttribute(g.attributes.position,v)
 if(normal)sn.fromBufferAttribute(g.attributes.normal,v)
 for(let c=0;c<4;c++){
  const w=SW.getComponent(v,c);if(!w)continue
  const M=skinM[SI.getComponent(v,c)]
  out.addScaledVector(sq.copy(sp).applyMatrix4(M),w)
  if(normal)normal.addScaledVector(sq.copy(sn).transformDirection(M),w)
 }
 normal?.normalize()
 return out
}
function pickRay(ray){
 if(!samples)return null
 scene.updateMatrixWorld(true);skinMatrices()
 let best=null,bestT=Infinity
 const p=new T.Vector3(),o=ray.origin,d=ray.direction
 for(const v of samples){
  skinned(v,p)
  const t=p.clone().sub(o).dot(d);if(t<0||t>bestT)continue
  if(p.distanceToSquared(o)-t*t<.0025**2){bestT=t;best=v}
 }
 if(best==null)return null
 const point=new T.Vector3(),normal=new T.Vector3()
 skinned(best,point,normal)
 if(normal.dot(d)>0)normal.negate()
 const g=hand.mesh.geometry,SI=g.attributes.skinIndex,SW=g.attributes.skinWeight
 let top=0,tw=-1;for(let c=0;c<4;c++)if(SW.getComponent(best,c)>tw){tw=SW.getComponent(best,c);top=SI.getComponent(best,c)}
 return {point,normal,bone:hand.mesh.skeleton.bones[top]}
}
const caster=new T.Raycaster()
function pickAt(x,y){
 caster.setFromCamera(new T.Vector2(x/innerWidth*2-1,-(y/innerHeight)*2+1),camera)
 return pickRay(caster.ray)
}
function grab(hit,keep){
 probe.bone=hit.bone
 probe.local.copy(hit.bone.worldToLocal(hit.point.clone()))
 probe.normal.copy(hit.normal).transformDirection(hit.bone.matrixWorld.clone().invert())
 probe.on=true
 if(!keep){probe.depth=-.004;stepBall(true)}
}
// A spot on the palm or a finger pad, pressed along its normal.
function spot(at,slide=0){
 const name=at==='palm'?'hand':at+'_distal',i=B(name),bone=hand.bones[i]
 scene.updateMatrixWorld(true)
 const n=padLocal[i].clone().transformDirection(bone.matrixWorld)
 let base
 if(at==='palm')base=bone.getWorldPosition(new T.Vector3()).lerp(hand.bones[B('middle_proximal')].getWorldPosition(new T.Vector3()),.55)
 else base=bone.localToWorld(new T.Vector3(0,(hand.rig.lengths?.[i]??.02)*.55,0))
 const along=at==='palm'?hand.bones[B('index_proximal')].getWorldPosition(new T.Vector3()).sub(hand.bones[B('little_proximal')].getWorldPosition(new T.Vector3())).normalize()
  :new T.Vector3().setFromMatrixColumn(bone.matrixWorld,1).normalize()
 base.addScaledVector(along,slide)
 return pickRay(new T.Ray(base.clone().addScaledVector(n,.06),n.clone().negate()))
}
function stepBall(force){
 if(!probe.on||!probe.bone){ball.visible=false;return}
 const k=probe.pointer!=null||probe.demo||probe.aim?.25:.2
 probe.depth+=(probe.target-probe.depth)*(force?1:k)
 const p=probe.bone.localToWorld(probe.local.clone()),n=probe.normal.clone().transformDirection(probe.bone.matrixWorld)
 probe.last.copy(probe.centre)
 probe.centre.copy(p).addScaledVector(n,probe.radius-probe.depth)
 if(force)probe.last.copy(probe.centre)
 ball.position.copy(probe.centre);ball.scale.setScalar(probe.radius);ball.visible=ballShown
 if(probe.pointer==null&&!probe.demo&&!probe.aim&&probe.depth<-.0035){probe.on=false;ball.visible=false}
}
// The demo presses the palm and three pads in turn, slides, and lets go.
const DEMO=['palm','index','middle','thumb']
function stepDemo(now){
 const d=probe.demo;if(!d)return
 // A frame's own time can lie just before the click that started this.
 const t=Math.max(0,now-d.start)/1000,k=Math.floor(t/4.2),u=t-k*4.2,at=DEMO[k%DEMO.length]
 const slide=u<2.3?0:Math.min(1,(u-2.3)/.8)*(at==='palm'?.012:.004)
 const hit=spot(at,slide);if(!hit)return
 grab(hit,k===d.k&&u>.05);d.k=k
 probe.target=u<.5?-.004+u/.5*.004:u<3.2?.0065:-.005
}
function report(contacts){
 let top=null,force=0
 for(const c of contacts){force+=c.force;if(!top||c.depth>top.depth)top=c}
 $('dent').textContent=top?(top.depth*1000).toFixed(1):'0.0'
 $('dentPart').textContent=top?(top.part==='palm'||top.part==='thumb'?top.part:top.part+' finger'):'no contact'
 $('force').textContent=force.toFixed(2)
 dispatchEvent(new CustomEvent('hand-contact',{detail:{side:state.side,contacts}}))
}
function stepTouch(now){
 if(!touchOn||!flesh)return
 stepDemo(now)
 stepBall(false)
 scene.updateMatrixWorld(true)
 const c=probe.centre,dt=Math.max(1/240,(now-(probe.t??now))/1000)
 const vel=probe.prev?c.clone().sub(probe.prev).divideScalar(dt):new T.Vector3()
 probe.prev=c.clone();probe.t=now
 flesh.touch(probe.on?[{a:c.toArray(),radius:probe.radius,vel:vel.toArray()}]:[])
 if(now-lastFlesh<32)return
 lastFlesh=now
 flesh.step()
 $('fleshMeta').textContent=`${flesh.cage.stats.nodes.toLocaleString()} flesh nodes · `+(flesh.quiet?'at rest':`step ${flesh.stepMs.toFixed(1)} ms · ${Math.round(1000/Math.max(32,flesh.stepMs))} Hz`)
}
canvas.addEventListener('pointerdown',e=>{
 if(!touchOn||!flesh||e.button!==0)return
 const hit=pickAt(e.clientX,e.clientY);if(!hit)return
 e.stopImmediatePropagation();e.preventDefault()
 canvas.setPointerCapture(e.pointerId)
 probe.demo=null;probe.aim=null;$('demo').setAttribute('aria-pressed',false)
 probe.pointer=e.pointerId;grab(hit,false);probe.target=.0065
},{capture:true})
canvas.addEventListener('pointermove',e=>{
 if(probe.pointer!==e.pointerId)return
 e.stopImmediatePropagation()
 const hit=pickAt(e.clientX,e.clientY);if(hit)grab(hit,true)
},{capture:true})
const letGo=e=>{if(probe.pointer!==e.pointerId)return;e.stopImmediatePropagation();probe.pointer=null;probe.target=-.005}
canvas.addEventListener('pointerup',letGo,{capture:true})
canvas.addEventListener('pointercancel',letGo,{capture:true})
$('touch').onclick=()=>setTouch(!touchOn)
$('closeTouch').onclick=()=>setTouch(false)
$('demo').onclick=()=>{
 if(!flesh)return
 const on=!probe.demo
 probe.demo=on?{start:performance.now(),k:-1}:null;probe.aim=null
 if(!on)probe.target=-.005
 $('demo').setAttribute('aria-pressed',on)
}
addEventListener('keydown',e=>{if(e.key==='Escape'&&touchOn)setTouch(false)})

// Frame loop.
function resize(){
 const w=innerWidth,h=innerHeight
 renderer.setSize(w,h,false)
 layoutCamera();drawMarks()
}
addEventListener('resize',resize);resize()
let frames=0,since=performance.now()
renderer.setAnimationLoop(now=>{
 stepMotion(now)
 track(now)
 stepTouch(now)
 if(!overlay)controls.update()
 renderer.render(scene,camera)
 frames++
 if(now-since>500){
  $('fps').textContent=Math.round(frames*1000/(now-since))
  $('cost').textContent=poseCost.toFixed(2)
  frames=0;since=now
 }
})

// Start with the template rig, then tell an opener we can take a scene.
fetch('rigs/hand.glb').then(r=>{if(!r.ok)throw Error('Missing template rig');return r.arrayBuffer()})
 .then(buf=>show(new Uint8Array(buf),{side:'right',origin:'template',label:'Template hand'}))
 .then(()=>{opener?.postMessage({type:'hand-studio-live-ready'},location.origin)})
 .catch(e=>{console.error(e);toast('Template rig missing','Open a rigged GLB or a Hand Studio scene to begin.',null,true)})

// Test hook: landmarks the tracker would see for a rig pose, in MediaPipe's
// world convention, and the bends recovered from them.
export function roundTrip(bends){
 return landmarkBends(rigJoints(bends).map(p=>({x:p.x,y:-p.y,z:-p.z})))
}
export function rigSide(bends){
 return chirality(rigJoints(bends).map(p=>({x:p.x,y:-p.y,z:-p.z})))
}
// Screen positions of the rendered knuckles next to the fitted ones, to
// prove the 3D view and the fit agree.
export function overlayProbe(){
 const f=overlay?.fit
 if(!f)return null
 scene.updateMatrixWorld(true);camera.updateMatrixWorld(true)
 const r=overlayRect(),sc=r.dw/f.iw,W=innerWidth,H=innerHeight
 const names=['hand','thumb_metacarpal','thumb_proximal','thumb_distal',null,...FINGERS.flatMap(n=>[n+'_proximal',n+'_middle',n+'_distal',null])]
 let worst=0
 names.forEach((n,i)=>{
  if(!n)return
  const v=hand.bones[B(n)].getWorldPosition(new T.Vector3()).project(camera)
  const x=(v.x+1)/2*W,y=(1-v.y)/2*H,ex=r.ox+f.proj[i][0]*sc,ey=r.oy+f.proj[i][1]*sc
  worst=Math.max(worst,Math.hypot(x-ex,y-ey))
 })
 return {worst}
}
export async function overlayStill(source){
 return overlayPhoto(source instanceof Blob?source:await fetch(source).then(r=>r.blob()))
}
export const handedness=world=>chirality(world)
// Test hook: the tracker's raw landmarks for a still, for proportion checks.
export async function landmarksOf(blob){
 const url=URL.createObjectURL(blob)
 try{
  const img=new Image();img.src=url;await img.decode()
  const r=(await detector('IMAGE')).detect(img)
  return {width:img.naturalWidth,height:img.naturalHeight,landmarks:r.landmarks,world:r.worldLandmarks,handedness:r.handedness?.map(h=>h[0]?.categoryName)}
 }finally{URL.revokeObjectURL(url)}
}
// Test hooks for the flesh: turn it on, hold the ball at a spot (palm or a
// finger pad) at a depth and slide, and read the solver's state.
export async function touch(on=true){await setTouch(on);return fleshProbe()}
export function touchAt(at,depth=.0065,slide=0){
 probe.demo=null
 if(!at){probe.aim=null;probe.target=-.005;return null}
 const hit=spot(at,slide);if(!hit)return null
 probe.aim={at,slide};grab(hit,probe.on&&probe.bone===hit.bone);probe.target=depth
 return hit.point.toArray()
}
export function fleshProbe(){
 if(!flesh)return {active:false,reason:fleshing?'building':null}
 const s=flesh.state,cage=flesh.cage
 // Dent at the ball and away from it: nodes within 2 cm of the ball's
 // surface, and the rest.
 let near=0,far=0,centroid=[0,0,0],w=0
 const c=probe.centre,inv=hand.mesh.matrixWorld.clone().invert(),local=c.clone().applyMatrix4(inv)
 for(let n=0;n<cage.stats.nodes;n++){
  const m=Math.hypot(s.delta[3*n],s.delta[3*n+1],s.delta[3*n+2]);if(!m)continue
  const d=Math.hypot(s.kin[3*n]-local.x,s.kin[3*n+1]-local.y,s.kin[3*n+2]-local.z)-probe.radius
  if(!probe.on||d>.02)far=Math.max(far,m);else near=Math.max(near,m)
  const p=new T.Vector3(s.kin[3*n],s.kin[3*n+1],s.kin[3*n+2]).applyMatrix4(hand.mesh.matrixWorld)
  centroid[0]+=p.x*m;centroid[1]+=p.y*m;centroid[2]+=p.z*m;w+=m
 }
 return {active:flesh.active,reason:flesh.reason,readbacks:flesh.readbacks,stepMs:flesh.stepMs,cpuMs:flesh.cpuMs,stats:cage.stats,
  maxDent:s.maxDent,near,far,centroid:w?centroid.map(x=>x/w):null,contacts:s.contacts,ball:probe.on?probe.centre.toArray():null,depth:probe.depth}
}
export function view(position,target){camera.position.fromArray(position);controls.target.fromArray(target);controls.update()}
export function showBall(v){ballShown=v;ball.visible=v&&probe.on}
export function dentCheck(){
 scene.updateMatrixWorld(true);skinMatrices()
 const cage=flesh.cage,D=flesh.state.delta,c=probe.centre,turn=new T.Matrix3().setFromMatrix4(hand.mesh.matrixWorld)
 const P=hand.mesh.geometry.attributes.position,p=new T.Vector3(),d=new T.Vector3()
 let n=0,before=Infinity,after=Infinity,moved=0,inside0=0,inside1=0
 for(let v=0;v<P.count;v++){
  const a=cage.vertNodes[4*v];if(a<0)continue
  skinned(v,p);const r=p.distanceTo(c);if(r>.02)continue
  const b=[cage.vertBary[3*v],cage.vertBary[3*v+1],cage.vertBary[3*v+2]];b.push(1-b[0]-b[1]-b[2])
  d.set(0,0,0);for(let k=0;k<4;k++){const nn=cage.vertNodes[4*v+k];d.x+=b[k]*D[3*nn];d.y+=b[k]*D[3*nn+1];d.z+=b[k]*D[3*nn+2]}
  d.applyMatrix3(turn)
  const r1=p.clone().add(d).distanceTo(c)
  n++;before=Math.min(before,r);after=Math.min(after,r1);moved=Math.max(moved,d.length())
  if(r<probe.radius)inside0++;if(r1<probe.radius-.0005)inside1++
 }
 return {n,radius:probe.radius,before,after,moved,inside0,inside1}
}
export function dentBins(){
 const s=flesh.state,cage=flesh.cage,c=probe.centre.clone().applyMatrix4(hand.mesh.matrixWorld.clone().invert())
 const bins=[0,0,0,0,0]
 for(let n=0;n<cage.stats.nodes;n++){
  const m=Math.hypot(s.delta[3*n],s.delta[3*n+1],s.delta[3*n+2]);if(!m)continue
  const d=Math.hypot(s.kin[3*n]-c.x,s.kin[3*n+1]-c.y,s.kin[3*n+2]-c.z)-probe.radius
  const k=d<.01?0:d<.02?1:d<.03?2:d<.05?3:4
  bins[k]=Math.max(bins[k],m)
 }
 return bins.map(x=>+(x*1000).toFixed(3))
}
// Test hooks: the loaded hand and the stage, for look-development scripts,
// and whether the studio skin was adopted.
export const stageParts=()=>({hand,scene,camera,renderer,key,rim})
export async function skinReady(){return {studio:!!(await skinning)}}
