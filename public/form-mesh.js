// Build a preview rig from the current signed distance field. This module
// runs in a worker. All poses share one neutral contour, weights and bones.
import * as T from 'three'
import {layout,tuneLazy} from './field-rig.js'
import {freeHand,blank,newHand} from './hands.js'
import {BONES,PARENTS,FIRST,pivots,boneFrames,skinWeights,localPose,meshEdges,skinParts,correction} from './rig.js'
import {exportSkin} from './bridge.js'
import {contour} from './volume.js'
import {nailField} from './plate.js'

const gestures={
 open:[0,0,0,0,0,0],relax:[.22,.26,.32,.38,.44,0],
 point:[.85,0,1,1,1,0],fist:[1,1,1,1,1,-.8]
}
const RAD=Math.PI/180
// The four angles in each row are the three joint bends and finger
// spread of the original studio Reach, before adapting to this rig.
const flourish=[[-4,8,12,-14],[-4,8,4,2],[12,18,10,0],[20,24,14,-1],[8,18,12,-6]]
function reachPose(rest,side){
 const handed=side==='right'?1:-1,frames=[]
 for(const [i,row] of rest.entries()){
  const m=new T.Matrix4().compose(new T.Vector3().fromArray(row),new T.Quaternion().fromArray(row,3),new T.Vector3(1,1,1))
  if(i) m.premultiply(frames[PARENTS[i]])
  frames.push(m)
 }
 const out=rest.map(row=>row.slice())
 // Convert a bend about a hand-space hinge into the local frame of
 // each bone. Mirroring a pose reverses spread and wrist deviation.
 function move(index,spin){
  const frame=new T.Quaternion().setFromRotationMatrix(frames[index])
  const q=new T.Quaternion().fromArray(rest[index],3)
  q.multiply(frame.clone().invert()).multiply(spin).multiply(frame).normalize().toArray(out[index],3)
 }
 const rot=(a,d)=>new T.Quaternion().setFromAxisAngle(a,RAD*d)
 move(1,rot(new T.Vector3(1,0,0),-22).multiply(rot(new T.Vector3(0,0,1),-4*handed)))
 for(const [d,row] of flourish.entries()){
  const i=FIRST[d]+Number(d>0)
  const along=new T.Vector3().setFromMatrixColumn(frames[i],1).normalize()
  const face=d?new T.Vector3(0,0,1):new T.Vector3(-.62*handed,.38,.69).normalize()
  const across=along.cross(face).normalize()
  move(i,rot(face,handed*row[3]).multiply(rot(across,row[0])))
  move(i+1,rot(across,row[1]));move(i+2,rot(across,row[2]))
 }
 // The SDF starts with a different resting fan. Ease the wrist and
 // separate the ring and little fingertips in the three-quarter view.
 const adjustments=[[1,3.5,0,-1],[6,-.6,3,-1],[10,1.25,0,-1],[11,-3],[12,-3],
  [14,-3,0,1],[15,-2],[16,-2],[18,2,4,-1]]
 for(const [i,x,y=0,z=0] of adjustments){
  const extra=new T.Quaternion().setFromEuler(new T.Euler(RAD*x,RAD*handed*y,RAD*handed*z))
  new T.Quaternion().fromArray(out[i],3).multiply(extra).normalize().toArray(out[i],3)
 }
 return out
}
// A coarse contour gives immediate feedback while editing proportions.
// It uses the same field, pivots, mirroring and pose as the final mesh.
function draftSurface(field,pitch){
 const {points,faces}=contour(field.model,pitch*field.scale,null,false)
 const g=new T.BufferGeometry(),color=new Uint8Array(points.length/3*4).fill(255)
 for(let i=0;i<points.length/3;i++){
  color[4*i+3]=Math.round(255*T.MathUtils.smoothstep(points[3*i+1],-156,-98))
 }
 g.setIndex(faces)
 g.setAttribute('position',new T.Float32BufferAttribute(points,3))
 g.setAttribute('color',new T.BufferAttribute(color,4,true))
 g.setAttribute('uv',new T.BufferAttribute(new Float32Array(points.length/3*2),2))
 g.computeVertexNormals()
 g.addGroup(0,faces.length,0)
 g.userData.field={skinCount:points.length/3,pitch:pitch*field.scale}
 return g
}
// Fold repair can bridge a contact hollow at the base of the thumb.
// Check the final skin against the distal pads and rigid nails in posed
// millimetres. Keep both corrections in bind space, off the render loop.
function finishContact(delta,rest,skin,base,posed,count,field){
 const {model,scale,chains,digits}=field
 const release=new Float32Array(delta.length)
 const transforms=posed.map((m,i)=>m.clone().multiply(base[i].clone().invert()))
 const probes=chains.slice(1).map(({nodes},i)=>({
  tip:nodes[3],bed:digits[i+1],r2:(14*digits[i+1].R)**2,at:model.distanceOf(2<<i)
 }))
 const M=new T.Matrix4(),A=new T.Matrix3(),p=new T.Vector3(),dir=new T.Vector3(),dp=new T.Vector3()
 const eps=.63*scale,metacarpals=FIRST.slice(1)
 const normal=(f,{x,y,z})=>dir.set(
  f(x+eps,y,z)-f(x-eps,y,z),f(x,y+eps,z)-f(x,y-eps,z),f(x,y,z+eps)-f(x,y,z-eps)
 ).normalize()
 for(let i=0;i<count;i++){
  // Restrict movement to the palm, thumb mound and metacarpals.
  let w=0,thenar=0
  for(let k=i*4;k<i*4+4;k++){
   const b=skin.index[k]
   if(b<FIRST[0]+2||metacarpals.includes(b))w+=skin.weight[k]
   if(b===FIRST[0]||b===FIRST[0]+1)thenar+=skin.weight[k]
  }
  if(w<.02)continue
  const e=M.elements
  e.fill(0)
  for(let k=i*4;k<i*4+4;k++)if(skin.weight[k]){
   const a=transforms[skin.index[k]].elements
   for(let j=0;j<16;j++)e[j]+=skin.weight[k]*a[j]
  }
  p.fromArray(rest,3*i).add(dp.fromArray(delta,3*i)).applyMatrix4(M)
  let best=4*scale,f,nail
  for(const {tip,r2,at,bed} of probes){
   if(p.distanceToSquared(tip)>r2)continue
   const d=at(p.x,p.y,p.z)
   if(d<best){best=d;f=at;nail=bed}
  }
  if(!f)continue
  const influence=T.MathUtils.smoothstep(w,.02,.72)
  // Reserve a little more room at the web where the index nail
  // passes through an oblique fold. The plate itself stays rigid.
  const edge=nail.bare?0:1-T.MathUtils.smoothstep(nailField(nail,p.x,p.y,p.z),.85*scale,3*scale)
  const room=(.67+.48*edge+1.10*T.MathUtils.smoothstep(thenar,.03,.55))*scale
  A.setFromMatrix4(M).invert()
  if(best<room){
   const amount=Math.min(room-best,3.2*scale)*influence
   p.add(normal(f,p).multiplyScalar(amount))
   dp.add(dir.applyMatrix3(A)).toArray(delta,3*i)
  }
  // The pose above is the fully loaded endpoint used by game exports.
  // Undo just its local indentation until the fingertips arrive.
  const depth=-model.freePalm(p.x,p.y,p.z)
  if(depth<=0)continue
  const u=influence*(1-T.MathUtils.smoothstep(best,scale,4*scale))
  normal(model.freePalm,p).multiplyScalar(u*Math.min(depth,2.8*scale)).applyMatrix3(A).toArray(release,3*i)
 }
 return release
}
export function solveForm({profile,side='right',pitch=1.34,draft=false,correct=!draft},progress=()=>{},onContour){
 const p={...blank(),...profile}
 const mesh=draft?null:newHand(2)
 try{
  progress('surface')
  if(mesh){
   mesh.userData.pitch=pitch
   freeHand(mesh,p,side,'palm')
  }
  const field=mesh?mesh.userData.handField:layout(p,side,'palm')
  const g=mesh?mesh.geometry:draftSurface(field,pitch)
  const flat=mesh?exportSkin(mesh,135):g
  const flip=field.flip,mirror=new T.Matrix4().makeScale(flip,1,1)
  progress('skeleton')
  const cases={open:field}
  tuneLazy(true)
  try{
   for(const [name,values] of Object.entries(gestures)){
    if(name!=='open')cases[name]=layout(p,side,'custom',values)
   }
  }finally{tuneLazy(false)}
  const carpal=pivots(field,[cases.relax,cases.point].map(c=>c.chains[0].nodes[0]))
  const base=boneFrames(field,carpal),poses={}
  for(const [name,c] of Object.entries(cases)){
   const frames=(c===field?base:boneFrames(c,carpal)).map(m=>mirror.clone().multiply(m).multiply(mirror))
   poses[name]=localPose(frames).map(({position,quaternion})=>[...position.multiplyScalar(.001).toArray(),...quaternion.toArray()])
  }
  poses.reach=reachPose(poses.open,side)
  const weights=skinWeights(g,field,base,{passes:draft?4:Math.max(16,Math.round(48/(pitch*pitch))),wrist:[-43,40],inside:false,knuckle:[[12,8],[12,11,8]]})
  const {position,normal,uv,color}=flat.attributes
  const pos=position.array.slice(),nor=normal.array.slice(),idx=flat.index.array.slice()
  const {skinCount,vessels}=g.userData.field
  const changes={},targets=correct&&!draft?['fist','point','relax']:[]
  const wrist=field.wrist.clone(),axis=field.long.clone(),across=field.cross.clone()
  const widths=[-40,-20,0,25,55,69].map(y=>{
   const v=new T.Vector3()
   let lo=Infinity,hi=-Infinity
   for(let i=0;i<skinCount;i++){
    v.fromBufferAttribute(position,i).sub(wrist)
    if(Math.abs(v.dot(axis)-y)>1.5)continue
    const x=v.dot(across);lo=Math.min(lo,x);hi=Math.max(hi,x)
   }
   return [y,+(hi-lo).toFixed(2)]
  })
  for(let i=0;i<pos.length;i+=3){
   pos[i]*=flip*.001;pos[i+1]*=.001;pos[i+2]*=.001
   nor[i]*=flip
   // The tissue solver and the Whorl tone layer both model the same
   // blood flow. Keep the material's own pigment and a little of the
   // contact tint, without doubling the red at joints and on the palm.
   const mix=.53*(1-field.profile.anatomy.film),j=i/3*4,C=color.array
   for(let k=j;k<j+3;k++)C[k]=Math.round(255+(C[k]-255)*mix)
   // A broad, translucent tint centred on the raised path. Take out a
   // little more red than green. The viewer still lights the surface.
   const vein=vessels?.[i/3]
   if(vein){
    const v=vein*(1-.72*field.profile.anatomy.film)
    C[j]=Math.round(C[j]*(1-.224*v))
    C[j+1]=Math.round(C[j+1]*(1-.092*v))
    C[j+2]=Math.round(C[j+2]*(1-.032*v))
   }
   // Reserve the fade for the far end of the forearm, below a bent wrist.
   C[j+3]=Math.round(255*(1-(1-C[j+3]/255)**3))
  }
  if(flip<0)for(let i=0;i<idx.length;i+=3){const t=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=t}
  const groups=flat.groups.filter(q=>q.count).sort((a,b)=>a.materialIndex-b.materialIndex)
  const knuckles=field.digits.map(q=>q.nodes.map(n=>[flip*n.x*.001,n.y*.001,n.z*.001]))
  const diagnostics={widths,knuckles,span:field.chains[1].nodes[0].distanceTo(field.chains[4].nodes[0]),
   radius:field.digits.map(d=>d.R),count:position.count,pitch:g.userData.field.pitch}
  const result={side,profile,poses,groups,bones:BONES,parents:PARENTS,diagnostics,targets,
   contact:targets.includes('fist')&&!!cases.fist.model.freePalm,
   buffers:{position:pos,normal:nor,uv:uv.array,color:color.array,skinIndex:weights.index,skinWeight:weights.weight,index:idx}}
  // The worker can send an interactive base as soon as it has
  // weights. Fit the skin and the high-flexion poses in parallel.
  onContour?.(result)
  if(targets.length){
   const pos=position.array,nor=normal.array
   // Recover skin volume lost to linear blending at the curled joints.
   // Project against the posed signed field only on a vertex's own
   // parts. A finger touching the palm must not become part of it.
   const edges=meshEdges(g),parts=skinParts(pos,skinCount,field.model)
   const target=new Float32Array(skinCount)
   for(let i=0;i<skinCount;i++)target[i]=field.model.distanceWithNails(pos[3*i],pos[3*i+1],pos[3*i+2])
   for(const key of targets){
    progress(key)
    const c=cases[key],posed=boneFrames(c,carpal)
    const delta=correction(pos,weights,base,posed,skinCount,c.model.distanceWithNails,target,{
     edges,normals:nor,own:i=>c.model.distanceOf(parts[i]),mend:[140,54,18]
    })
    if(key==='fist'&&result.contact){
     const release=finishContact(delta,pos,weights,base,posed,skinCount,c)
     for(let i=0;i<release.length;i++)release[i]*=i%3===0?flip*.001:.001
     changes.release=release
    }
    for(let i=0;i<delta.length;i++)delta[i]*=i%3===0?flip*.001:.001
    changes[key]=delta
   }
  }
  Object.assign(result.buffers,changes)
  return result
 }finally{
  if(mesh){
   mesh.geometry.dispose()
   mesh.customDepthMaterial.dispose()
   for(const m of mesh.material)m.dispose()
  }
 }
}
