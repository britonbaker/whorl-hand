// Bake a rigged hand from a createHand() instance. The hand is posed many
// times through the studio solver: once per bend step for the skeleton
// tables and once per corrective knot for the morph targets. Millimetres in
// the hand's local frame, before its mirror. The writer converts both.
import * as T from 'three'
import {BONES,PARENTS,FIRST,pivots,boneFrames,skinWeights,skinParts,correction,meshEdges,digitMasks,localPose} from './rig.js'
import {evaluate} from './rigged-hand.js'

const FINGER_KNOTS=Array.from({length:17},(_,k)=>k/16)
const SWING=Array.from({length:25},(_,k)=>.625+.375*k/(25-1))
const THUMB_T=[0,.125,.25,.375,.5,...SWING]
// Finer near the fist, where the thumb lifts and crosses the fingers.
const THUMB_F=[0,.25,.5,...SWING]
const SELF_ALL=[0,.25,.5,.75,.8125,.875,1]
const FINGERS_ALL=[0,.5,.875,1]
// Thumb spread (bends[5], -1..1), the second axis at the thumb base. Bone
// poses at the extremes are stored over thumb curl and index bend; the
// runtime applies the change from spread 0 on top of the thumb table.
// Corrective shapes for spread hold only what the other shapes miss there.
const SPREAD={t:[0,.25,.5,.75,1],f:[0,1],s:[-1,1]}
const SPREAD_MORPH={t:[0,.5,.75,1],f:[0,1],s:[-1,0,1]}
const owner=BONES.map((name,i)=>i<2?-1:name.startsWith('thumb')?0:Math.floor((i-5)/4)+1)
const pack=p=>[p.position.x,p.position.y,p.position.z,p.quaternion.x,p.quaternion.y,p.quaternion.z,p.quaternion.w]
const handFrame=c=>new T.Matrix4().makeBasis(c.cross,c.long,c.up).setPosition(c.wrist)

// World frames from local poses, as the runtime composes them.
const world=local=>{
 const out=[]
 local.forEach((p,i)=>{
  const m=new T.Matrix4().compose(new T.Vector3(p[0],p[1],p[2]),new T.Quaternion(p[3],p[4],p[5],p[6]),new T.Vector3(1,1,1))
  out[i]=PARENTS[i]<0?m:out[PARENTS[i]].clone().multiply(m)
 })
 return out
}
const pause=()=>new Promise(r=>setTimeout(r,0))

export async function bakeRig(h,{progress=()=>{},signal,loose=false}={}){
 // A loose bake stops its shapes at a relaxed curl. No fist, a fifth the size.
 const SELF=loose?[0,.25,.5]:SELF_ALL,FINGERS=loose?[0,.5]:FINGERS_ALL
 // Finger tables and finger morphs are baked twice, thumb open and thumb
 // closed, and mixed by the thumb's bend. A thumb pressing a finger in a
 // fist then shapes that finger only when the thumb is actually there.
 const THUMB=[0,1]
 h.setPose('palm')
 const mesh=h.mesh,g=mesh.geometry,c0=mesh.userData.handField
 const rest=g.attributes.position.array.slice(),n=rest.length/3
 const normals=g.attributes.normal.array.slice()
 const skinCount=g.userData.field.skinCount
 const field0=c0.model.distanceWithNails
 const target=new Float32Array(skinCount)
 for(let i=0;i<skinCount;i++)target[i]=field0(rest[3*i],rest[3*i+1],rest[3*i+2])
 // Snapshot what the writer needs from the rest pose before reposing.
 // The matrix is only refreshed by a render, so compose it here. The right
 // hand is the left geometry under a mirror.
 mesh.updateMatrix()
 const restMesh={geometry:g.clone(),material:mesh.material,matrix:mesh.matrix.clone(),side:mesh.name}
 const solved=new Map()
 // Each solve or correction blocks for about a second. Yield between them
 // so a page can paint progress and cancel.
 const keys=new Set()
 for(const t of THUMB)for(const b of FINGER_KNOTS)keys.add([t,b,b,b,b].join(','))
 for(const t of THUMB_T)for(const f of THUMB_F)keys.add([t,f,f,f,f].join(','))
 for(const t of SPREAD.t)for(const f of SPREAD.f)for(const s of SPREAD.s)keys.add([t,f,f,f,f,s].join(','))
 const spreadFixes=SPREAD_MORPH.t.length*SPREAD_MORPH.f.length*SPREAD.s.length
 const fixes=2*SELF.length-1+SELF.length*FINGERS.length-1+spreadFixes
 const total=keys.size+2*fixes
 let done=0
 const step=async(k=1)=>{
  progress(Math.min(1,(done+=k)/total))
  await pause()
  if(signal?.aborted)throw new DOMException('Bake cancelled','AbortError')
 }
 const solve=async bends=>{
  const key=bends.join(',')
  if(!solved.has(key)){
   const c=h.solve(bends)
   solved.set(key,{c,field:c.model.distanceWithNails})
   await step()
  }
  return solved.get(key)
 }
 // Thumb pivot from bending the thumb alone and from closing the whole hand
 // just past half way. Past that the thumb lifts over the fingers, which
 // pulls the estimate off the joint.
 const H0=handFrame(c0)
 const roots=[]
 for(const b of [[.25,0,0,0,0],[.5,0,0,0,0],[.75,0,0,0,0],[.25,.25,.25,.25,.25],[.5,.5,.5,.5,.5],Array(5).fill(.6)]){
  const {c}=await solve(b)
  roots.push(c.chains[0].nodes[0].clone().applyMatrix4(handFrame(c).invert()).applyMatrix4(H0))
 }
 const carpal=pivots(c0,roots)
 const R=boneFrames(c0,carpal)
 const skin=skinWeights(g,c0,R)
 const parts=skinParts(rest,skinCount,c0.model),own=c=>i=>c.model.distanceOf(parts[i])
 const edges=meshEdges(g),masks=digitMasks(skin,n)
 const rigData={version:2,side:mesh.name.startsWith('left')?'left':'right',bones:BONES,owner,palmDriver:'fingers',fist:1,thumbDriver:[1,0,0,0],
  rest:localPose(R).map(pack),
  finger:{knots:FINGER_KNOTS,thumb:THUMB,pose:[]},
  thumb:{t:THUMB_T,f:THUMB_F,bones:[FIRST[0],FIRST[0]+1,FIRST[0]+2],pose:[]},
  spread:{...SPREAD,bones:[FIRST[0],FIRST[0]+1,FIRST[0]+2],pose:[]},
  morphKnots:{self:SELF,fingers:FINGERS,thumb:THUMB,spread:SPREAD_MORPH},morphs:[]}
 // Segment lengths let a host place fingertips without the mesh.
 rigData.lengths=BONES.map((_,i)=>{
  if(i===0)return c0.wrist.distanceTo(c0.fore[1])
  if(i===1)return 0
  const d=owner[i],first=FIRST[d],chain=c0.chains[d]
  return i===first?chain.nodes[0].distanceTo(new T.Vector3().setFromMatrixPosition(R[first])):chain.lengths[i-first-1]
 })
 for(const t of THUMB){
  const row=[]
  for(const b of FINGER_KNOTS){
   const {c}=await solve([t,b,b,b,b])
   row.push(localPose(boneFrames(c,carpal)).map(pack))
  }
  rigData.finger.pose.push(row)
 }
 for(const t of THUMB_T)for(const f of THUMB_F){
  const {c}=await solve([t,f,f,f,f])
  const local=localPose(boneFrames(c,carpal))
  rigData.thumb.pose.push(rigData.thumb.bones.map(i=>pack(local[i])))
 }
 for(const t of SPREAD.t)for(const f of SPREAD.f)for(const s of SPREAD.s){
  const {c}=await solve([t,f,f,f,f,s])
  const local=localPose(boneFrames(c,carpal))
  rigData.spread.pose.push(rigData.spread.bones.map(i=>pack(local[i])))
 }
 // Corrective targets. Each is masked to one region so regions mix freely.
 const deltas=[]
 const solveFix=async bends=>{
  const {c,field}=await solve(bends)
  const D=correction(rest,skin,R,boneFrames(c,carpal),skinCount,field,target,{edges,normals,own:own(c)})
  await step(2)
  return D
 }
 const masked=(D,m)=>{
  const out=new Float32Array(D.length)
  let any=0
  for(let i=0;i<n;i++)if(m[i]>.002)for(let j=0;j<3;j++){out[3*i+j]=D[3*i+j]*m[i];any=1}
  return any?out:null
 }
 const cache=new Map()
 const fix=async bends=>{const k=bends.join(',');if(!cache.has(k))cache.set(k,await solveFix(bends));return cache.get(k)}
 for(const t of THUMB)for(const s of SELF){
  // With the fingers open, a moving thumb still pulls the palm and web.
  if(!t&&!s)continue
  const D=await fix([t,s,s,s,s])
  // The palm takes the fingers' share here. What the thumb does to it comes
  // with the thumb's own shapes, which follow its bend closely: a shape for a
  // closed thumb, mixed in by the bend alone, dents the mound of an open one.
  for(let d=1;d<=(t?4:5);d++){
   const m=masked(D,masks[d])
   if(m){deltas.push(m);rigData.morphs.push({name:(d<5?['','index','middle','ring','little'][d]:'palm')+'_'+s+'_t'+t,digit:d,self:s,fingers:null,thumb:d<5?t:null})}
  }
 }
 for(const s of SELF)for(const f of FINGERS){
  if(!s&&!f)continue
  const D=await fix([s,f,f,f,f]),open=f&&s?await fix([0,f,f,f,f]):null
  const m=masked(D,masks[0])
  if(m&&s)for(let i=0;i<n;i++)if(masks[5][i]>.002)for(let j=3*i;j<3*i+3;j++)m[j]+=(D[j]-(open?open[j]:0))*masks[5][i]
  if(m){deltas.push(m);rigData.morphs.push({name:'thumb_'+s+'_'+f,digit:0,self:s,fingers:f})}
 }
 // Spread residuals: the full correction at a spread pose, less what the
 // existing shapes already supply there. At spread 0 they weigh nothing.
 // Measured against the bones the runtime will produce, not the solver's,
 // because the finger tables were baked at spread 0 and a thumb leaving or
 // entering a fist moves the curled fingers slightly.
 const base=rigData.morphs.length
 for(const t of loose?[]:SPREAD_MORPH.t)for(const f of SPREAD_MORPH.f)for(const s of SPREAD.s){
  const {c,field}=await solve([t,f,f,f,f,s])
  const posed=world(evaluate(rigData,[t,f,f,f,f,s]).local)
  const D=correction(rest,skin,R,posed,skinCount,field,target,{edges,normals,own:own(c)})
  await step(2)
  const {weights}=evaluate(rigData,[t,f,f,f,f,0])
  const res=D.slice()
  weights.slice(0,base).forEach((w,k)=>{if(w)for(let j=0;j<res.length;j++)res[j]-=w*deltas[k][j]})
  // The thumb and palm only. In a fist the thumb also dents the index, and
  // that dent, mixed in at half curl, pushed skin through the index nail.
  for(let i=0;i<n;i++){
   let own=1;for(let k=4*i;k<4*i+4;k++)if(skin.index[k]>4&&(skin.index[k]-5)%4)own-=skin.weight[k]
   if(own<1)for(let j=3*i;j<3*i+3;j++)res[j]*=own
  }
  let any=0
  for(let i=0;i<n;i++){
   if(Math.hypot(res[3*i],res[3*i+1],res[3*i+2])<.01){res[3*i]=res[3*i+1]=res[3*i+2]=0}else any=1
  }
  if(any){deltas.push(res);rigData.morphs.push({name:'spread_'+t+'_'+f+'_'+s,digit:0,self:t,fingers:f,spread:s})}
 }
 h.setPose('palm')
 progress(1)
 rigData.parents=PARENTS
 if(c0.missing.length)rigData.missing=c0.missing.map(d=>['thumb','index','middle','ring','little'][d])
 if(c0.profile.creature)rigData.tip=c0.profile.creature.tip
 return {rest,skin,frames:R,rig:rigData,deltas,restMesh,skinCount,carpal}
}
