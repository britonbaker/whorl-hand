// A transient, posed view of a form-mesh solve. Units are metres so
// the same Whorl finish and nail shaders work on an exported rig too.
import * as T from 'three'
import {finishHand} from './finish.js'
import {dorsalFolds} from './dorsal-folds.js'

export function bindForm(data,skin){
 const {poses,profile,side,buffers,groups}=data
 const scene=new T.Group(),bones=data.bones.map(name=>Object.assign(new T.Bone(),{name}))
 const poses3d=Object.fromEntries(Object.entries(poses).map(([key,frames])=>[key,frames.map(a=>({
  p:new T.Vector3().fromArray(a),q:new T.Quaternion().fromArray(a,3)
 }))]))
 bones.forEach((bone,i)=>(bones[data.parents[i]]??scene).add(bone))
 const targets=data.targets??[],fist=targets.indexOf('fist'),contact=data.contact&&fist>=0
 const channels=contact?[...targets,'release']:targets
 const weights=channels.map(()=>0)
 const thumb=bones.find(b=>b.name==='thumb_metacarpal'),point=targets.indexOf('point')
 const along=new T.Vector3(0,side==='right'?1:-1,0),turn=new T.Quaternion()
 // Round the index nail on the way in and out. The thumb starts across
 // the fingers in Point, so that transition needs more clearance.
 const sweep=w=>w[fist]**3*(1.05*(1-w[fist])+2.20*(w[point]??0))
 const begin=()=>({joints:bones.map(b=>({p:b.position.clone(),q:b.quaternion.clone()})),weights:weights.slice()})
 function pose(key,t=1,from=null){
  const frames=poses3d[key]
  if(!frames)throw RangeError('Unknown hand pose '+key)
  bones.forEach((bone,i)=>{
   const {p,q}=frames[i]
   if(from){
    bone.position.lerpVectors(from.joints[i].p,p,t)
    bone.quaternion.copy(from.joints[i].q)
    // Remove any arc captured at an interruption before interpolating.
    if(contact&&bone===thumb)bone.quaternion.premultiply(turn.setFromAxisAngle(along,-sweep(from.weights)))
    bone.quaternion.slerp(q,t)
   }
   else{bone.position.copy(p);bone.quaternion.copy(q)}
  })
  for(let i=0;i<targets.length;i++){
   const end=Number(targets[i]===key)
   weights[i]=from?T.MathUtils.lerp(from.weights[i],end,t):end
  }
  // The fingers are still travelling for most of the curl. Derive the
  // indentation from the current bend, including a reversal mid-gesture.
  if(contact){
   thumb.quaternion.premultiply(turn.setFromAxisAngle(along,sweep(weights)))
   const grip=weights[fist]
   // Three pads are already in the palm when the index is pointing.
   // Keep their contact patch loaded as the index joins or leaves them.
   const curled=grip+(weights[point]??0)
   weights[targets.length]=grip*(1-T.MathUtils.smoothstep(curled,.86,.99))
  }
  scene.updateMatrixWorld(true)
 }
 pose('open')
 const skeleton=new T.Skeleton(bones),meshes=[],attrs={}
 const corrections=channels.map(k=>new T.BufferAttribute(buffers[k]??=new Float32Array(buffers.position.length),3))
 for(const [name,size] of Object.entries({position:3,normal:3,color:4,uv:2,skinIndex:4,skinWeight:4})){
  attrs[name]=new T.BufferAttribute(buffers[name],size,name==='color')
 }
 for(const {start,count,materialIndex:i} of groups){
  const geometry=new T.BufferGeometry()
  geometry.morphTargetsRelative=true
  if(corrections.length)geometry.morphAttributes.position=corrections
  for(const [key,attr] of Object.entries(attrs))geometry.setAttribute(key,attr)
  geometry.setIndex(new T.BufferAttribute(buffers.index.subarray(start,start+count),1))
  const material=new T.MeshStandardMaterial({vertexColors:true,color:skin,roughness:i===1?.39:.55,transparent:i===2})
  material.name=['Skin','Nail','Forearm'][i]
  const m=new T.SkinnedMesh(geometry,material)
  if(corrections.length)m.morphTargetInfluences=weights
  m.name=material.name
  m.frustumCulled=false
  m.castShadow=m.receiveShadow=true
  m.bind(skeleton,new T.Matrix4())
  scene.add(m);meshes.push(m)
 }
 const rig={side,unit:'m'},mesh=meshes[0]
 const hand={scene,bones,meshes,mesh,rig}
 let finish,retired=false,token=0,tone=skin
 function tint(color){
  tone=color
  if(finish){
   const layer=finish.whorl.hands[0].tone
   layer.set(tone)
   finish.plates?.color.set(tone)
   for(const m of mesh.material)m.color.set(m.name==='Nail'?layer.nail:tone)
  }else{
   for(const m of meshes)for(const mat of [m.material].flat())mat.color.set(color)
  }
 }
 async function dress(addWhorl,opts){
  if(retired)throw Error('Disposed form')
  if(finish){finish.dispose();finish=null}
  const id=++token
  const result=await finishHand(hand,addWhorl,{roundTips:true,color:tone,print:profile.print??'W-0032',profile,...opts})
  if(retired||token!==id){result.dispose();return}
  const skin=result.surface.material
  if(result.whorl.hands[0]?.skin&&data.diagnostics?.knuckles){
   const folds=dorsalFolds(Array.isArray(skin)?skin[0]:skin,data.diagnostics,side,opts?.print??profile.print)
   const dispose=result.dispose
   result.dispose=()=>{folds.dispose();dispose()}
   result.folds=folds
   folds.set(opts?.skin?.age??0,opts?.style==='stylized')
  }
  finish=result;tint(tone)
  return result
 }
 function dispose(){
  if(retired)return
  retired=true;token++
  finish?.dispose();scene.removeFromParent()
  skeleton.dispose()
  for(const m of meshes){
   m.geometry.dispose()
   for(const mat of [m.material].flat())mat.dispose()
  }
 }
 return {hand,scene,source:data,diagnostics:data.diagnostics,profile,begin,pose,tint,dress,dispose,get finish(){return finish}}
}
