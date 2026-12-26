// Runtime for a rigged Hand Studio GLB. Five bend values, thumb to little
// finger, from 0 (flat) to 1 (fist), and an optional sixth, thumb spread
// from -1 (toward the fingers) to 1 (wide open), plus optional thumb lift,
// grip and tip bend, drive the skeleton and the corrective
// morph targets from tables baked out of the studio solver. The tables live
// in the GLB under the hand node's extras as `handRig`. Plain glTF viewers
// still get the skin, the skeleton and a baked open-and-close clip.
import {Quaternion,Vector3,BufferAttribute} from 'three'

const unit=x=>Math.max(0,Math.min(1,x))
// Knot interval and fraction for a value on a sorted knot list.
function span(knots,x){
 x=Math.max(knots[0],Math.min(knots.at(-1),x))
 let k=1
 while(k<knots.length-1&&knots[k]<x)k++
 return [k-1,k,(x-knots[k-1])/(knots[k]-knots[k-1]||1)]
}
// Piecewise-linear hat function of knot k evaluated at x.
function hat(knots,k,x){
 x=Math.max(knots[0],Math.min(knots.at(-1),x))
 const i=knots.indexOf(k),lo=knots[i-1],hi=knots[i+1]
 if(x===k)return 1
 if(x<k)return lo==null||x<=lo?0:(x-lo)/(k-lo)
 return hi==null||x>=hi?0:(hi-x)/(hi-k)
}
const pa=new Vector3(),pb=new Vector3(),qa=new Quaternion(),qb=new Quaternion(),ID=new Quaternion()
function mix(a,b,u,out){
 pa.fromArray(a,0);pb.fromArray(b,0);qa.fromArray(a,3);qb.fromArray(b,3)
 pa.lerp(pb,u);qa.slerp(qb,u)
 out[0]=pa.x;out[1]=pa.y;out[2]=pa.z;out[3]=qa.x;out[4]=qa.y;out[5]=qa.z;out[6]=qa.w
 return out
}

// Local bone transforms [px,py,pz,qx,qy,qz,qw] and morph weights for bends.
export function evaluate(rig,bends){
 const b=Array.from({length:5},(_,d)=>unit(+bends[d]||0))
 // Thumb spread, -1..1. Rigs before version 2 ignore it.
 const s=rig.spread?Math.max(-1,Math.min(1,+bends[5]||0)):0
 const fingers=(b[1]+b[2]+b[3]+b[4])/4,mean=(b[0]+4*fingers)/5
 // The thumb rests against the index and middle fingers, so those two
 // decide where it can go. Older rigs used the plain finger average.
 const near=rig.thumbDriver?rig.thumbDriver.reduce((s,w,i)=>s+w*b[i+1],0):fingers
 const local=rig.rest.map(x=>x.slice())
 const {finger,thumb}=rig
 const [r0,r1,v]=span(finger.thumb,b[0]),row=[0,0,0,0,0,0,0]
 rig.owner.forEach((d,i)=>{
  if(d<1)return
  const [k0,k1,u]=span(finger.knots,b[d])
  mix(finger.pose[r0][k0][i],finger.pose[r0][k1][i],u,row)
  mix(finger.pose[r1][k0][i],finger.pose[r1][k1][i],u,local[i])
  mix(row,local[i].slice(),v,local[i])
 })
 const [t0,t1,u]=span(thumb.t,b[0]),[f0,f1,w]=span(thumb.f,near)
 const at=(t,f)=>thumb.pose[t*thumb.f.length+f]
 const tmp=[0,0,0,0,0,0,0,0],tmp2=tmp.slice()
 thumb.bones.forEach((i,j)=>{
  mix(at(t0,f0)[j],at(t1,f0)[j],u,tmp)
  mix(at(t0,f1)[j],at(t1,f1)[j],u,tmp2)
  mix(tmp,tmp2,w,local[i])
 })
 if(s){
  // Change from spread 0 at the nearest stored extreme, as a local rigid
  // transform (rotation and translation), scaled by |s| and applied after
  // the thumb table. Interpolated over thumb curl and index bend.
  const sp=rig.spread,[a0,a1,au]=span(sp.t,b[0]),[c0,c1,cw]=span(sp.f,near),si=s<0?0:1
  const base=(t,f)=>thumb.pose[thumb.t.indexOf(sp.t[t])*thumb.f.length+thumb.f.indexOf(sp.f[f])]
  const ext=(t,f)=>sp.pose[(t*sp.f.length+f)*sp.s.length+si]
  const dq=new Quaternion(),dp=new Vector3(),q0=new Quaternion(),q1=new Quaternion(),p=new Vector3()
  const delta=(t,f,j)=>{
   const A=base(t,f)[j],E=ext(t,f)[j]
   q0.fromArray(A,3);q1.fromArray(E,3)
   const inv=q0.clone().invert()
   return {q:inv.clone().multiply(q1),p:new Vector3(E[0]-A[0],E[1]-A[1],E[2]-A[2]).applyQuaternion(inv)}
  }
  sp.bones.forEach((i,j)=>{
   const d00=delta(a0,c0,j),d10=delta(a1,c0,j),d01=delta(a0,c1,j),d11=delta(a1,c1,j)
   const qx=d00.q.clone().slerp(d10.q,au),qy=d01.q.clone().slerp(d11.q,au)
   dq.copy(qx.slerp(qy,cw))
   dp.copy(d00.p.lerp(d10.p,au)).lerp(d01.p.lerp(d11.p,au),cw)
   const m=Math.abs(s)
   dq.copy(ID.clone().slerp(dq,m));dp.multiplyScalar(m)
   const L=local[i];q0.fromArray(L,3)
   p.copy(dp).applyQuaternion(q0)
   q0.multiply(dq)
   L[0]+=p.x;L[1]+=p.y;L[2]+=p.z;L[3]=q0.x;L[4]=q0.y;L[5]=q0.z;L[6]=q0.w
  })
 }
 // Optional saddle motion in the carpal frame. The first axis is the
 // baked web spread. This transverse hinge lifts the first ray out of
 // the palm, with an axial roll carried by the metacarpal and nail.
 const mirror=rig.side==='left'?-1:1
 const lift=Math.max(-1,Math.min(1,+bends[6]||0))
 // Bakes marked `fist` already hold a closed fist with the thumb across it,
 // so grip only squeezes them. Older ones need the added wrap in full.
 const clutch=unit(+bends[7]||0)*(rig.fist?.12:1)
 const turn=(i,axis,angle,parent=false)=>{
  if(!angle)return
  const row=local[i],q=new Quaternion().fromArray(row,3),delta=new Quaternion().setFromAxisAngle(axis,angle)
  if(parent)q.premultiply(delta)
  else q.multiply(delta)
  q.normalize().toArray(row,3)
 }
 const xAxis=new Vector3(1,0,0)
 if(rig.spread&&lift){
  const base=thumb.bones[0],q=new Quaternion().fromArray(local[base],3)
  const ray=new Vector3(0,1,0).applyQuaternion(q)
  const hinge=new Vector3(ray.y,-ray.x,0).normalize()
  const excursion=lift*(.38-.22*b[0])
  turn(base,hinge,excursion,true)
  turn(base,new Vector3(0,1,0),-.48*excursion*mirror)
 }
 // IP flexion is independent of the saddle. Extension is most
 // restricted when the thumb is resting on a closed fist.
 const tip=Math.max(-1,Math.min(1,+bends[8]||0))
 if(tip&&rig.spread)turn(thumb.bones[2],xAxis,tip*(tip<0?.27:.46)*(1-.7*b[0]))
 if(clutch&&rig.spread){
  // Across-palm rotation and knuckle flexion for an opposed thumb.
  // The thumb follows the index as it vacates the outer contact plane.
  const shut=i=>{const t=unit((i-.66)/.34);return t*t*(3-2*t)}
  const wrap=clutch*shut(b[0])*shut(b[1])*shut(b[2])*unit(-s/.8)
  turn(thumb.bones[0],new Vector3(0,1,0),.035*wrap*mirror,true)
  turn(thumb.bones[0],xAxis,-.13*wrap,true)
  turn(thumb.bones[1],new Vector3(0,0,1),-.405*wrap*mirror)
  turn(thumb.bones[1],xAxis,.125*wrap)
  turn(thumb.bones[2],xAxis,.12*wrap)
  for(const [d,angles] of [[1,[.21,.25,.37]],[2,[.14,.17,.23]],[3,[.035,.05,.06]],[4,[.025,.04,.04]]]){
   const t=unit((b[d]-.66)/.34),gain=clutch*t*t*(3-2*t)
   const start=rig.bones.indexOf(['','index','middle','ring','little'][d]+'_proximal')
   if(start>0)angles.forEach((a,i)=>turn(start+i,xAxis,gain*a))
  }
 }
 // In a tight grasp, seat the opposed thumb against both supporting
 // fingers. Test short bone segments in hand coordinates (metres).
 // Rotate at the base to relieve overlap, never lengthen a phalanx.
 if(clutch>0&&b[0]>.5&&s<0&&rig.unit==='m'){
  const frames=[]
  for(let i=1;i<=12;i++){
   const p=new Vector3().fromArray(local[i]),q=new Quaternion().fromArray(local[i],3)
   if(i===1){p.set(0,0,0);q.identity()}
   else{const parent=frames[rig.parents[i]];p.applyQuaternion(parent.q).add(parent.p);q.premultiply(parent.q)}
   const v=new Vector3(0,rig.lengths[i],0).applyQuaternion(q)
   frames[i]={p,q,v,den:v.lengthSq()}
  }
  const base=frames[2].p,samples=[]
  for(const i of [3,4])for(let j=0;j<=6;j++)samples.push(frames[i].p.clone().addScaledVector(frames[i].v,j/6).sub(base))
  const p=new Vector3(),offset=new Vector3(),rot=new Quaternion()
  function distance(angle){
   let d=Infinity
   rot.setFromAxisAngle(xAxis,angle)
   for(const a of samples){
    p.copy(a).applyQuaternion(rot).add(base)
    for(const i of [6,7,8,10,11,12]){
     const {p:o,v,den}=frames[i]
     offset.copy(p).sub(o)
     offset.addScaledVector(v,-unit(offset.dot(v)/den))
     d=Math.min(d,offset.lengthSq())
    }
   }
   return Math.sqrt(d)
  }
  const goal=.0158*rig.lengths[10]/.038
  const gap=distance(0)
  if(gap<goal){
   const cap=.19*clutch*unit((b[0]-.5)*4)*unit(-s*3)
   let low=0,high=cap
   if(distance(high)>gap){
    for(let k=0;k<10;k++){
     const mid=(low+high)/2
     if(distance(mid)<goal)low=mid
     else high=mid
    }
    turn(thumb.bones[0],xAxis,high,true)
   }
  }
 }
 const weights=rig.morphs.map(m=>{
  if(m.spread!=null){
   const k=rig.morphKnots.spread
   return hat(k.s,m.spread,s)&&hat(k.t,m.self,b[0])*hat(k.f,m.fingers,near)*hat(k.s,m.spread,s)
  }
  const self=m.digit<5?b[m.digit]:rig.palmDriver==='fingers'?fingers:mean
  let v=hat(rig.morphKnots.self,m.self,self)
  if(v&&m.fingers!=null)v*=hat(rig.morphKnots.fingers,m.fingers,near)
  if(v&&m.thumb!=null)v*=hat(rig.morphKnots.thumb,m.thumb,b[0])
  return v
 })
 return {local,weights}
}

// A fan of short thenar fibres runs from the heel to the mobile
// metacarpal. Restore lost pad volume in the extended thumb silhouette.
// This additive bind-space shape rides the existing bone weights.
function thenarShape(mesh,rig){
 const geo=mesh.geometry,targets=geo.morphAttributes.position
 if(!rig.spread||!targets?.length||!geo.morphTargetsRelative)return -1
 const name='thenar_fan'
 if(mesh.morphTargetDictionary[name]!=null)return mesh.morphTargetDictionary[name]
 const p=geo.attributes.position,delta=new Float32Array(3*p.count)
 const side=rig.side==='left'?-1:1
 const size=rig.lengths[rig.bones.indexOf('middle_proximal')]/.038
 if(!(size>.5&&size<1.6))return -1
 const ease=t=>{t=unit(t);return t*t*(3-2*t)}
 for(let i=0;i<p.count;i++){
  const x=side*p.getX(i)/size,y=p.getY(i)/size,z=p.getZ(i)/size
  if(y<-.019||y>.082||x<.002)continue
  const along=(y-.026)/.047,cross=(x-.029-.28*(y-.026))/.028
  const w=Math.exp(-1.45*(along*along+cross*cross))*ease((x-.002)/.012)*ease((y+.019)/.024)*ease((.082-y)/.03)
  const palm=ease((z+.009)/.021),rim=ease((x-.015)/.022)
  delta[i*3]=side*size*.006*w*rim*(.52+.48*palm)
  delta[i*3+2]=size*.0075*w*palm
 }
 const shape=new BufferAttribute(delta,3)
 shape.name=name
 // Several material groups can share one morph attribute array.
 let index=targets.findIndex(a=>a.name===name)
 if(index<0){index=targets.length;targets.push(shape)}
 mesh.morphTargetDictionary[name]=index;mesh.morphTargetInfluences[index]=0
 return index
}

// Bind a loaded glTF scene. Returns the skinned mesh and a setter.
export function attachRig(scene){
 let mesh=null,rig=null
 scene.traverse(o=>{
  if(o.userData?.handRig&&!rig)rig=o.userData.handRig
  if(o.isSkinnedMesh&&!mesh)mesh=o
 })
 if(!mesh||!rig)throw Error('Not a rigged Hand Studio GLB')
 const bones=rig.bones.map(name=>{
  const bone=mesh.skeleton.bones.find(b=>b.name===name)
  if(!bone)throw Error('Missing bone '+name)
  return bone
 })
 const meshes=[]
 scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o)})
 const pads=meshes.map(m=>thenarShape(m,rig))
 const index=rig.morphs.map(m=>mesh.morphTargetDictionary?.[m.name]??-1)
 let current=[0,0,0,0,0]
 function setBends(next){
  current=Array.from({length:5},(_,d)=>unit(+next[d]||0))
  if(rig.spread)current.push(Math.max(-1,Math.min(1,+next[5]||0)))
  if(rig.spread&&next.length>6)current.push(Math.max(-1,Math.min(1,+next[6]||0)),unit(+next[7]||0),Math.max(-1,Math.min(1,+next[8]||0)))
  const {local,weights}=evaluate(rig,current)
  bones.forEach((bone,i)=>{
   const p=local[i]
   bone.position.set(p[0],p[1],p[2]);bone.quaternion.set(p[3],p[4],p[5],p[6])
  })
  const fill=unit((current[5]||0)*1.3)*unit(1.3-current[0]*1.6)
  meshes.forEach((m,j)=>{if(pads[j]>=0)m.morphTargetInfluences[pads[j]]=fill})
  for(const m of meshes)index.forEach((k,i)=>{if(k>=0)m.morphTargetInfluences[k]=weights[i]})
 }
 setBends(current)
 return {mesh,meshes,rig,bones,setBends,get bends(){return current.slice()}}
}
