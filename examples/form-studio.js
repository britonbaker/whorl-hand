import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {environment,configureLights} from '../public/light-rig.js'
import {still} from './still.js'
export {cartoonSpacing,cartoonCore,finishOptions,finishSkin} from '../src/form-skin.js'
const V=(...x)=>new T.Vector3(...x),rad=Math.PI/180
export const backdrops={
 ink:'radial-gradient(ellipse at 48% 34%,#11294a 0%,#091b33 44%,#03101d 78%,#020b14 100%)',
 clay:'radial-gradient(ellipse at 45% 40%,#ede4dd,#d8cfcb 69%,#c4b9b6)',
 studio:'radial-gradient(ellipse at 47% 42%,#201c22,#100d13 75%,#09080b)'
}
export function studio(canvas,{onMove=()=>{},preserve=false,maps=[2048,1536]}={}){
 const r=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:preserve})
 r.setClearColor(0,0);r.toneMapping=T.ACESFilmicToneMapping
 r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap;r.shadowMap.autoUpdate=false
 const scene=new T.Scene(),stage=new T.Group(),cam=new T.PerspectiveCamera(23,1,.002,4)
 scene.add(stage);scene.environment=environment(r)
 const lights=configureLights(scene,{unit:.001,maps})
 const {key,rim,fill,bounce}=lights
 const high=new T.DirectionalLight(0xffe9db,0)
 scene.add(high,high.target)
 const orbit=new OrbitControls(cam,canvas)
 orbit.enableDamping=false;orbit.enablePan=true;orbit.minDistance=.018;orbit.maxDistance=1.38
 orbit.addEventListener('change',onMove)
 const stills=still(r,scene,cam,orbit,lights)
 function resize(w,h,ratio=1){
  r.setPixelRatio(ratio);r.setSize(w,h,false)
  cam.aspect=w/h;cam.updateProjectionMatrix()
 }
 function light(name,color,view,config={}){
  const aim=orbit.target,night=name==='ink',clay=name==='clay',macro=view==='print',nail=view==='nail'
  const deep=1-T.MathUtils.smoothstep(new T.Color(color).r,.08,.73)
  const set=(l,xyz,tint,power)=>{
   l.position.copy(aim).add(V(...xyz))
   l.color.set(tint);l.intensity=power;l.target.position.copy(aim);l.target.updateMatrixWorld()
  }
  if(macro&&night){
   set(key,[-.465,.48,.2],'#ffe3d1',3.1+1.96*deep)
   set(rim,[.6,-.35,-.02],'#577aff',2.38+.9*deep)
   fill.intensity=bounce.intensity=high.intensity=0
   scene.environmentIntensity=.082
   r.toneMappingExposure=1.075
  }else if(macro){
   set(key,clay?[-.33,.41,.27]:[.39,.31,.14],clay?'#ffe2c7':'#fff5ea',2.78+1.7*deep)
   set(rim,clay?[.42,.09,-.28]:[-.37,.19,-.27],clay?'#ffccaa':'#c7e0ff',1.72+.91*deep)
   set(fill,[.01,-.12,.47],'#ffe6d4',.21)
   bounce.intensity=.1;high.intensity=0
   scene.environmentIntensity=clay?.32:.19
   r.toneMappingExposure=clay?.99:1.05
  }else if(night){
   set(key,config.key??[-.36,.34,.3],'#ffead5',(config.power??2.18)+1.8*deep)
   set(rim,config.rim??[.41,.12,-.24],'#d7e5fc',config.edge??2.32)
   set(fill,[.05,-.18,.52],'#ffede2',.23)
   set(high,[-.22,.38,-.33],'#ffebe1',config.high??1.82)
   bounce.intensity=.13
   scene.environmentIntensity=config.room??(.21+.09*deep)
   r.toneMappingExposure=config.exposure??(.94+.15*deep)
  }else{
   set(key,clay?[-.42,.35,.45]:[-.42,.49,.395],clay?'#ffe9d2':'#fff2e3',clay?2.1:nail?2.03:2.13+.31*deep)
   set(rim,[.42,.29,-.265],clay?'#ffd9bd':'#bed4ff',clay?2.2:nail?2.28:2.86)
   set(fill,[.32,-.03,.36],'#ffe2d5',.40)
   bounce.intensity=.36;high.intensity=0
   scene.environmentIntensity=clay?.49:nail?.39:.35
   r.toneMappingExposure=clay?1.02:.98
  }
  canvas.style.background=backdrops[name]
  r.shadowMap.needsUpdate=true;stills?.reset()
 }
 function frame(model,o){
  const {view='portrait',pose='reach',color='#5a3626',lighting='ink'}=o
  stage.quaternion.identity();stage.updateMatrixWorld(true)
  const aspect=cam.aspect,side=model.hand.rig.side==='left'?-1:1
  const closed=pose==='fist'
  const layer=model.finish?.whorl.hands[0]
  let center,span
  if((view==='print'||view==='nail')&&layer){
   const tip=layer.at('index'),print=view==='print'
   const z=tip.normal.clone().multiplyScalar(print?1:-1),x=tip.up.clone().cross(z).normalize(),y=z.clone().cross(x)
   const matrix=new T.Matrix4().makeBasis(x,y,z)
   stage.quaternion.setFromRotationMatrix(matrix).invert()
   stage.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(V(0,0,1),side*(print?-Math.PI/3:-.55)))
   center=tip.position.clone().addScaledVector(tip.normal,print?0:-11.8*tip.mm*model.diagnostics.radius[1])
    .addScaledVector(tip.up,print?-.8*tip.mm:-1.5*tip.mm).applyQuaternion(stage.quaternion)
   span=(o.span??(print?20.8:27))*tip.mm/Math.min(1,aspect)
  }else if(view==='knuckles'&&model.diagnostics?.knuckles){
   // Follow the bases of the first three fingers. Stay focused on the
   // back surface as the palm widens or changes handedness.
   const {knuckles,span:breadth}=model.diagnostics
   const a=V(...knuckles[1][0]),b=V(...knuckles[3][0])
   stage.rotation.set(-13*rad,165*side*rad,-14*side*rad,'ZXY')
   center=a.lerp(b,.49).add(V(0,-.006,-.009)).applyQuaternion(stage.quaternion)
   span=(o.span??(30+.94*breadth))*.001/Math.min(1,aspect)
  }else if(view==='palm'&&layer){
   const at=layer.at('palm')
   center=at.position.clone().addScaledVector(at.up,9*at.mm)
   span=(o.span??104)*at.mm/Math.min(1,aspect)
  }else{
   const hero=view==='portrait'
   const turn=o.turn??(hero?122:view==='back'?188:6)
   const tilt=o.tilt??(hero?0:3),roll=o.roll??(hero?22.25:0)
   stage.rotation.set(tilt*rad,turn*side*rad,roll*rad*side,'ZXY')
   const soft=model.profile.anatomy.film
   const center0=o.aim??(hero?[4,closed?40:46,0]:closed?[1+9*soft,51,20]:[17+5*soft,83,4])
   center=V(...center0).multiplyScalar(.001);center.x*=side;center.applyQuaternion(stage.quaternion)
   if(o.offset)center.add(V(...o.offset).multiplyScalar(.001))
   span=(o.span??(hero?(closed?221:279):closed?214:269))*.001/Math.min(1,aspect/(hero?.71+.16*soft:.67+.18*soft))
  }
  stage.updateMatrixWorld(true)
  const scale=Math.tan(rad*cam.fov/2)
  let distance=span/(2*scale)
  if(o.safeFrame&&['portrait','hand','back'].includes(view)){
   // On a short canvas the same physical framing can put the fingertips
   // behind the header. Only back away if the posed hand needs room.
   // Exclude the forearm, which is meant to continue out of frame.
   const {top,sides}=o.safeFrame,xRoom=scale*aspect*(1-2*sides),yRoom=scale*(1-2*top)
   const skin=model.hand.mesh,P=skin.geometry.attributes.position,point=V()
   const step=Math.max(1,Math.floor(P.count/5000))
   for(let i=0;i<P.count;i+=step){
    if(P.getY(i)<0)continue
    skin.getVertexPosition(i,point).applyMatrix4(skin.matrixWorld).sub(center)
    distance=Math.max(distance,point.z+Math.max(Math.abs(point.x)/xRoom,point.y/yRoom))
   }
  }
  orbit.target.copy(center);cam.position.copy(center).add(V(0,0,distance))
  cam.lookAt(center);cam.updateMatrixWorld();orbit.update()
  light(lighting,color,view,o)
 }
 function draw(view,k=0,extra={}){
  r.shadowMap.needsUpdate=true
  if(!stills){r.render(scene,cam);return true}
  if(!k){stills.single();return true}
  const shot=view==='portrait'?'hand':view==='back'?'hand':view
  return stills.step(shot,{samples:k,grain:.013,...(view==='portrait'?{aperture:.004,spread:.17,reach:.015,grain:.045}:{}),...extra})
 }
 return {renderer:r,scene,stage,camera:cam,orbit,lights,stills,frame,resize,light,draw}
}
