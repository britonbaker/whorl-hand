import {layout} from './field-rig.js'
import {carry} from './grip-response.js'
import {readShape} from './morphology.js'
import {volumeState} from './bulk.js'
import {advance} from './recovery.js'
import {sampleLayers} from './strata.js'
import {signedDistance} from './distance.js'
import {anatomy} from './field-rig.js'
import {creature} from './creature.js'
export {tissueControls,anatomy} from './field-rig.js'
export {proportions,shapes,colors,blendShape,formProfile} from './proportions.js'
export {skinControls,skinDetails,skinForAge} from './skin-age.js'
import {boneDistance} from './bone-field.js'
// Three.js host API. Shared runtime, including the mesh and shader modules,
// is resolved relative to this file. Units are millimetres and seconds.
import {Group} from 'three'
import {loadHands,blank,newHand,aim,place,freeHand,hold} from './hands.js'
import {biology,fitBiology,applyOptics} from './biology.js'
import {fitSafe} from './limits.js'
import {groom} from './fibers.js'
import {circulation} from './circulation.js'
export {biology,fitBiology,controls} from './biology.js'

export function attachLayers(mesh){
 const hair=groom(mesh),blood=circulation(mesh)
 let side
 function bind(id){
  side=id
  const p=mesh.userData.measurements
  blood.bind(p,id);hair.bind(biology(p.biology),id)
 }
 function configure(values){
  const params=fitBiology(mesh.userData.measurements,values)
  mesh.userData.measurements.biology=params.biology
  applyOptics(mesh,params)
  bind(side)
 }
 function dispose(){
  hair.mesh.removeFromParent()
  hair.mesh.geometry.dispose();hair.mesh.material.dispose()
 }
 function tick(seconds){
  const moved=advance(mesh.geometry,seconds)
  return blood.tick(seconds)||moved
 }
 return {mesh,hair,blood,bind,configure,dispose,tick}
}
const check=(x,a,b)=>{
 if(!Number.isFinite(x)||x<a||x>b)throw RangeError('Value outside hand rig range')
 return x
}
// Five curls in 0..1, then an optional thumb spread in -1..1.
function thumbBends(v){
 if(Array.isArray(v)&&v.length===6)return [...array(v.slice(0,5),5,0,1),check(v[5],-1,1)]
 return array(v,5,0,1)
}
function array(v,n,a,b){
 if(!Array.isArray(v)||v.length!==n)throw Error('Expected '+n+' values')
 return Array.from(v,t=>check(t,a,b))
}
export async function createHand({side='right',profile={},pose='palm',options={},progress,pitch}={}){
 if(!['left','right'].includes(side))throw Error('Unknown hand')
 const p={...blank(),...structuredClone(profile),biology:biology(profile.biology)}
 if(p.coreDensity!=null){
  check(p.coreDensity,1,1.3)
  p.print??='W-0032'
 }
 if(p.ridgeSpacing!=null){
  check(p.ridgeSpacing,.7,2.5)
  p.print??='W-0032'
 }
 p.anatomy=anatomy(p.anatomy);p.scanShape=readShape(p.scanShape)
 p.creature=creature(p.creature)
 // A creature may go far outside human proportions.
 const wild=p.creature?.5:0
 check(p.size,145,225);check(p.width,.8-wild/2,1.2+wild);check(p.palm,.8-wild/2,1.2+wild);check(p.depth,.75-wild/2,1.25+wild)
 check(p.wrist,.86-wild,1.15+2*wild);check(p.trim,-1.2,1.5)
 p.digits=array(p.digits,5,.8-wild/2,1.2+4*wild);p.girth=array(p.girth,5,.84-wild,1.16+3*wild)
 await loadHands(progress)
 const root=new Group(),mesh=newHand(p.print?2:1),layer=attachLayers(mesh)
 if(pitch)mesh.userData.pitch=pitch
 root.add(mesh);mesh.name=side+' hand'
 let prints
 let active='',gone=false,currentOptions={},holding=null,intensity=0,holdOffset=null
 const live=()=>{if(gone)throw Error('Disposed hand')}
 function setPose(name,args={}){
  live()
  const grip=['classic','landscape','reach'].includes(name)
  if(!grip&&!['palm','relax','curl','custom','point'].includes(name))throw Error('Unknown pose')
  const bends=name==='custom'?thumbBends(args.bends):null
  const drive=args.drive==null?null:{deep:array(args.drive.deep??Array(5).fill(1),5,0,1.4),
   extensor:array(args.drive.extensor??Array(5).fill(0),5,0,1)}
  if(drive&&!bends)throw Error('Use a custom pose for muscle controls')
  let joint=null
  if(args.joint!=null){
   const {digit,hinge,offset}=args.joint
   if(!bends||!Number.isInteger(digit)||!Number.isInteger(hinge))throw Error('A custom joint needs integer indices')
   joint={digit:check(digit,0,4),hinge:check(hinge,1,digit?2:1),offset:check(offset,-.12,.12)}
  }
  const angle=check(args.angle??44,20,75)
  const plane=args.device??{}
  const settings={grip:name,device:{w:check(plane.w??72.7,64,83),h:check(plane.h??150.2,132,171),
   t:check(plane.t??8.25,6,12),r:check(plane.r??12.3,7,16)},
   gripPressure:check(args.pressure??.65,0,1),strength:check(args.strength??.97,0,1),
   leftThumb:check(args.thumb??6,-8,20),rightThumb:check(args.thumb??-1,-8,20),offset:check(args.offset??0,-16,16)}
  const physics=args.physics??{}
  settings.physics={mass:check(physics.mass??200,90,360),friction:check(physics.friction??.58,.12,1.2),
   motion:check(physics.motion??0,0,1)}
  mesh.visible=true
  fitSafe(mesh,p,model=>{
   if(grip)hold(mesh,model,side,settings)
   else{
    freeHand(mesh,model,side,name,bends,joint,drive)
    if(name==='point')aim(mesh,side,angle)
   }
  })
  holding=grip?carry([mesh],settings):null
  intensity=settings.physics.motion
  active=name;currentOptions=structuredClone(args)
  if(name==='point')place(mesh,0,0,0)
  layer.bind(side)
  if(!mesh.visible)throw Error('Pose blocked by contact constraints')
  return mesh.userData.poseLimited
 }
 function press(depth,x=0,y=0,shear=0){
  live()
  if(active!=='point')throw Error('Select point before pressing')
  place(mesh,check(x,-10000,10000),check(y,-10000,10000),-check(depth,-50,1),check(shear,-.43,.43))
 }
 function setMaterial(patch){
  live();layer.configure(patch) 
  p.biology=mesh.userData.measurements.biology
 }
 function update(seconds){
  live()
  if(typeof seconds!=='number'||!(seconds>=0))throw Error('Supply elapsed seconds')
  const response=holding?.step(seconds,root.quaternion,intensity)
  holdOffset=response?.motion??null
  const changed=layer.tick(seconds)||!!response?.changed
  layer.hair.sync()
  return changed
 }
 function dispose(){
  if(gone)return
  gone=true;root.removeFromParent();layer.dispose()
  mesh.geometry.dispose();mesh.customDepthMaterial.dispose()
  for(const m of mesh.material)m.dispose()
  root.remove(mesh)
 }
 try{
  let fitting
  if(p.print){
   prints=await import('./print-fit.js')
   fitting=prints.fitPrint(mesh,layout(p,side,'palm'),p.print)
   // setPose can fail synchronously while the workers are running.
   fitting.catch(()=>{})
  }
  setPose(pose,options)
  update(Infinity)
  if(fitting)await fitting
 }catch(e){dispose();throw e}
 return {root,mesh,setPose,press,setMaterial,update,dispose,
  get anatomy(){return {...p.anatomy}},
  layersAt(index){live();return sampleLayers(mesh.geometry,index)},
  volume(){live();return volumeState(mesh.geometry)},
  get ridges(){return structuredClone(mesh.userData.ridges)},
  async printReady(){live();await prints?.printReady(mesh)},
  // A different spacing grows new ridges on the current hand. No
  // geometry or contacts change. null restores the print ID's spacing.
  async setRidgeSpacing(value){
   live()
   if(!prints)throw Error('Choose a Whorl print to adjust ridge spacing')
   const spacing=value==null?undefined:check(value,.7,2.5)
   p.ridgeSpacing=spacing
   await prints.fitPrint(mesh,layout(p,side,'palm'),p.print)
  },
  async setCoreDensity(value){
   live()
   if(!prints)throw Error('Choose a Whorl print to adjust core density')
   p.coreDensity=value==null?undefined:check(value,1,1.3)
   await prints.fitPrint(mesh,layout(p,side,'palm'),p.print)
  },
  skinSlip(index){
   live()
   const v=mesh.geometry.userData.tissue.glide
   if(!Number.isInteger(index)||index<0||index>=v.length/3)throw RangeError('Invalid skin index')
   return Array.from(v.subarray(3*index,3*index+3))
  },
  get holdMotion(){live();return structuredClone(holdOffset)},
  get balance(){live();return structuredClone(holding?.status??null)},
  get contacts(){
   live()
   if(!mesh.userData.handField.grip)return []
   return mesh.userData.support.filter(c=>c.area>.05).map(c=>({
    digit:c.digit,areaMM2:c.area,depthMM:c.depth,normal:c.normal.slice()
   }))
  },
  get motor(){live();return structuredClone(mesh.userData.handField.motor)},
  get grid(){return structuredClone(mesh.geometry.userData.field)},
  setAnatomy(patch){
   live()
   const prev=p.anatomy
   anatomy(patch)
   p.anatomy=anatomy({...prev,...patch})
   try{
    const limited=setPose(active,currentOptions)
    if(prints)prints.fitPrint(mesh,layout(p,side,'palm'),p.print)
    return limited
   }
   catch(e){p.anatomy=prev;setPose(active,currentOptions);throw e}
  },
  signedDistance(point){live();return signedDistance(mesh.geometry,point)},
  // The solved field of a free pose, without building its skin.
  solve(bends){live();return layout(p,side,'custom',thumbBends(bends))},
  fieldDistance(point){
   live()
   if(!point?.isVector3||![point.x,point.y,point.z].every(Number.isFinite))throw Error('Supply a hand-local Vector3')
   return mesh.userData.handField.model.distanceWithNails(point.x,point.y,point.z)
  },
  boneDistance(point){
   live()
   if(!point?.isVector3||![point.x,point.y,point.z].every(Number.isFinite))throw Error('Expected a local Vector3')
   return Math.min(...layer.blood.bones.map(chain=>boneDistance(chain,point)))
  },
  get parameters(){return {...p.biology}},get bones(){return layer.blood.bones},get limits(){return mesh.userData.poseLimited}}
}
