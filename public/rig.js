// Rigged export. The studio rebuilds the skin for every pose. This module
// freezes one rest mesh, binds it to a 21-bone skeleton taken from the same
// joint frames the field uses, and poses it by linear blend skinning, so a
// host can animate the scanned hand at display rate.
// Units are the hand's local millimetres until a caller rescales the root.
import * as T from 'three'

export const BONES=['forearm','hand',
 'thumb_metacarpal','thumb_proximal','thumb_distal',
 ...['index','middle','ring','little'].flatMap(n=>[n+'_metacarpal',n+'_proximal',n+'_middle',n+'_distal'])]
// Parent of each bone, -1 for the root.
export const PARENTS=BONES.map((name,i)=>i===0?-1:i===1?0:name.endsWith('_metacarpal')?1:i-1)
// First bone of each digit, thumb to little.
export const FIRST=[2,5,9,13,17]

const v=()=>new T.Vector3()
const unit=x=>Math.max(0,Math.min(1,x))
const ramp=(a,b,x)=>{const t=unit((x-a)/(b-a));return t*t*(3-2*t)}

function frameOf(origin,y,xHint){
 const Y=y.clone().normalize()
 const X=xHint.clone().addScaledVector(Y,-xHint.dot(Y)).normalize()
 const Z=v().crossVectors(X,Y)
 return new T.Matrix4().makeBasis(X,Y,Z).setPosition(origin)
}
function handFrame(c){return frameOf(c.wrist,c.long,c.cross)}

// Carpal pivots in the hand frame. Finger metacarpals hinge near the base
// of the palm column. The thumb metacarpal pivots at the trapezium, found
// where the thumb root keeps a constant distance as the thumb opposes.
export function pivots(c,samples=[]){
 const inv=handFrame(c).invert()
 const local=p=>p.clone().applyMatrix4(inv)
 const out=[]
 const roots=[c.chains[0].nodes[0],...samples].map(local)
 let p=local(c.palm[0][0]).add(new T.Vector3(-2,-4,4))
 if(roots.length>2){
  // Minimise the spread of distances, regularised toward the palm base.
  const guess=p.clone()
  for(let it=0;it<400;it++){
   const r=roots.map(q=>q.distanceTo(p)),m=r.reduce((a,b)=>a+b)/r.length
   const g=v()
   roots.forEach((q,i)=>g.addScaledVector(p.clone().sub(q).divideScalar(r[i]||1),2*(r[i]-m)))
   g.addScaledVector(p.clone().sub(guess),.02)
   p.addScaledVector(g,-.5)
  }
 }
 out.push(p)
 for(let i=0;i<4;i++){
  const base=local(c.palm[c.columns?.[i]??i][0])
  base.z=local(c.chains[i+1].nodes[0]).z
  out.push(base)
 }
 // How the thumb's hand bone lies at rest, to tell its swing from its roll.
 const turn=new T.Matrix4().extractRotation(inv),thumb=c.digits.find(q=>!q.d)
 out.thumb={along:local(c.chains[0].nodes[0]).sub(p).normalize(),side:thumb.frames[0].side.clone().applyMatrix4(turn)}
 return out
}

// World matrices of every bone in mesh-local space for one solved pose.
// Share of the thumb's roll that its hand bone takes.
const ROLL=.2
export function boneFrames(c,carpal){
 const H=handFrame(c),across=c.cross
 const frames=Array(BONES.length)
 frames[1]=H
 const back=c.fore[1]
 frames[0]=frameOf(back,c.wrist.clone().sub(back),across)
 for(const digit of c.digits){
  const d=digit.d,first=FIRST[d],nodes=digit.nodes
  const pivot=carpal[d].clone().applyMatrix4(H)
  // A finger swings around its knuckle, and the metacarpal stays with that.
  const toRoot=(digit.knuckle??nodes[0]).clone().sub(pivot)
  // The thumb metacarpal takes part of the thumb's roll and the first link the
  // rest. All of it at the wrist wrings the mound of a thumb that crosses the
  // fingers. Fingers keep the palm roll.
  let side=across
  if(!d){
   side=digit.frames[0].side
   if(carpal.thumb){
    const along=toRoot.clone().normalize(),from=carpal.thumb.along.clone().transformDirection(H)
    const still=carpal.thumb.side.clone().transformDirection(H).applyQuaternion(new T.Quaternion().setFromUnitVectors(from,along))
    const flat=x=>x.clone().addScaledVector(along,-x.dot(along)).normalize()
    const a=flat(still),b=flat(side),roll=Math.atan2(v().crossVectors(a,b).dot(along),a.dot(b))
    side=a.applyAxisAngle(along,roll*ROLL)
   }
  }
  frames[first]=frameOf(pivot,toRoot,side)
  digit.frames.forEach((f,k)=>{frames[first+1+k]=frameOf(nodes[k],f.dir,f.side)})
 }
 return frames
}

// Segment end points used for weighting, in the rest pose.
function segments(c,frames){
 const out=[]
 const seg=(bone,a,b,r)=>out.push({bone,a,b,r})
 seg(0,c.fore[1],c.wrist,22)
 for(const digit of c.digits){
  // The bones of a missing finger stay, but hold no skin.
  if(digit.missing)continue
  const d=digit.d,first=FIRST[d]
  const pivot=v().setFromMatrixPosition(frames[first])
  seg(first,pivot,digit.nodes[0],d?8:11)
  digit.frames.forEach((f,k)=>seg(first+1+k,f.a,f.b,digit.R*7))
 }
 return out
}

function capsule(p,a,b){
 const ab=v().subVectors(b,a),t=unit(v().subVectors(p,a).dot(ab)/ab.lengthSq())
 return {d:p.distanceTo(a.clone().addScaledVector(ab,t)),t}
}

// Linear blend weights. Each vertex starts on its nearest bone, restricted to
// the digit the surface chart assigned it, then the weights diffuse over the
// mesh graph so every joint gets a soft band. Bands never cross between two
// digits that do not share skin. Four influences per vertex.
export function skinWeights(g,c,frames,{passes=48,thenar=.6,heel=[-25,35],knuckle=[[12,8],[12,8,5]],inside=true,fade=[-40,-12],edge=[.2,.8],web=[.2,1],wrist}={}){
 const P=g.attributes.position,n=P.count
 const chart=g.attributes.chart,digitAttr=g.attributes.digit
 const segs=segments(c,frames)
 const nb=BONES.length
 const W=new Float32Array(n*nb)
 const p=v()
 const H=frames[1],inv=H.clone().invert()
 const mount0=segs.find(s=>s.bone===FIRST[0]),axis=mount0?v().subVectors(mount0.b,mount0.a).normalize():v()
 const roots=c.chains.map(q=>q.nodes[0].clone().applyMatrix4(inv).y)
 // Where the skin hands over from one link to the next, from the knuckle out.
 const hinge=c.digits.filter(b=>!b.missing).flatMap(({d,top})=>knuckle[d?1:0].map((half,k)=>{
  const f=FIRST[d]+k,dir=m=>v().setFromMatrixColumn(m,1).normalize()
  return {f,at:v().setFromMatrixPosition(frames[f+1]),along:dir(frames[f]).add(dir(frames[f+1])).normalize(),half,palm:inside&&k?top.clone().negate():null}
 }))
 for(let i=0;i<n;i++){
  p.fromBufferAttribute(P,i)
  const owner=chart?chart.getW(i):-1,member=digitAttr?digitAttr.getW(i):0
  const along=p.clone().applyMatrix4(inv).y
  let bone=1,near=Infinity,mount=Infinity,ray=FIRST[0]
  for(const s of segs){
   const d=s.bone<2?-1:BONES[s.bone].startsWith('thumb')?0:Math.floor((s.bone-5)/4)+1
   // A vertex charted on a finger only binds within that finger.
   if(owner>=0&&member>.5&&d!==owner&&!(owner===1&&!d&&s.bone<FIRST[0]+2))continue
   const q=capsule(p,s.a,s.b)
   const score=q.d/s.r
   if(!d){if(score<mount){mount=score;ray=s.bone}}
   else if(score<near){near=score;bone=s.bone}
  }
  // The palm body follows the hand bone. Metacarpals take the knuckle
  // region and the thenar so that cupping and opposition carry the skin.
  // The thumb's metacarpal swings far across the palm. Its share fades over a
  // wide band, or the thenar skin would fold over the palm instead of
  // gathering. Skin behind the pivot stays with the hand and wrist.
  const palm=bone===0||BONES[bone].endsWith('_metacarpal')
  const past=mount0?v().subVectors(p,mount0.a).dot(axis):0
  // Towards the fingers the share runs out before their first links begin.
  // An abrupt end there tears the skin when the thumb spreads.
  let lead=0
  if(mount<Infinity){
   const share=near===Infinity?1:ramp(-thenar,thenar,(near-mount)/(near+mount)),d=bone<2?0:Math.floor((bone-5)/4)+1
   const reach=!d?0:palm?ramp(fade[0],fade[1],along-roots[d]):1
   lead=share*(owner===1?1-ramp(web[0],web[1],member):1)*(palm?ramp(heel[0],heel[1],past):1)*(1-reach*(1-ramp(edge[0],edge[1],share)))
  }
  if(lead)W[i*nb+ray]=lead
  if(lead===1)continue
  if(BONES[bone].endsWith('_metacarpal')){
   const d=FIRST.indexOf(bone)
   const root=c.chains[d].nodes[0].clone().applyMatrix4(inv)
   const share=(1-lead)*ramp(root.y-34,root.y-8,along)
   W[i*nb+bone]=share;W[i*nb+1]+=1-lead-share
  }else if(bone===0){
   const share=(1-lead)*ramp(6,-14,along)
   W[i*nb]=share;W[i*nb+1]+=1-lead-share
  }else W[i*nb+bone]=1-lead
  // For poses with wrist extension, blend from forearm to palm in
  // hand-space millimetres. Preserve all metacarpal and thumb weights.
  if(wrist){
   const o=i*nb,total=W[o]+W[o+1],amount=ramp(wrist[1],wrist[0],along)
   W[o]=total*amount;W[o+1]=total*(1-amount)
  }
 }
 // A band as wide as the joint lets the skin inside a bend gather. A
 // narrow one folds it back over itself.
 for(const {f,at,along,half,palm} of hinge)if(half)for(let i=0;i<n;i++){
  const o=i*nb,sum=W[o+f]+W[o+f+1];if(!sum)continue
  p.fromBufferAttribute(P,i).sub(at)
  // Past the first knuckle only the inside needs it. Skin over the back of a
  // bend stretches, and a wide band there leaves ridges.
  const own=W[o+f+1]/sum,share=own+(ramp(-half,half,p.dot(along))-own)*(palm?ramp(-2,5,p.dot(palm)):1)
  W[o+f]=sum*(1-share);W[o+f+1]=sum*share
 }
 if(g.index&&passes){
  // Diffuse along mesh edges. Each pass averages a vertex with its ring.
  const I=g.index.array,adj=new Map()
  const deg=new Uint16Array(n)
  const edges=[]
  for(let k=0;k<I.length;k+=3)for(let e=0;e<3;e++){
   const a=I[k+e],b=I[k+(e+1)%3]
   if(a<b){edges.push(a,b);deg[a]++;deg[b]++}
  }
  const E=new Uint32Array(edges)
  const next=new Float32Array(W.length)
  for(let pass=0;pass<passes;pass++){
   next.set(W)
   for(let k=0;k<E.length;k+=2){
    const a=E[k]*nb,b=E[k+1]*nb
    for(let j=0;j<nb;j++){const t=W[b+j]-W[a+j];next[a+j]+=t*.5/deg[E[k]];next[b+j]-=t*.5/deg[E[k+1]]}
   }
   W.set(next)
  }
 }
 const index=new Uint16Array(n*4),weight=new Float32Array(n*4)
 const pick=[0,0,0,0],val=[0,0,0,0]
 for(let i=0;i<n;i++){
  val.fill(-1);pick.fill(0)
  for(let j=0;j<nb;j++){
   const w=W[i*nb+j]
   if(w<=val[3])continue
   let s=3
   while(s>0&&w>val[s-1]){val[s]=val[s-1];pick[s]=pick[s-1];s--}
   val[s]=w;pick[s]=j
  }
  let sum=0
  for(let s=0;s<4;s++){if(val[s]<.004)val[s]=0;sum+=val[s]}
  for(let s=0;s<4;s++){index[i*4+s]=pick[s];weight[i*4+s]=sum?val[s]/sum:+(s===0)}
 }
 return {index,weight}
}

// Pose the rest positions on the CPU. Used by checks and by the exporter's
// preview. GPU skinning in three.js computes the same sum.
export function poseSkin(rest,skin,restFrames,posedFrames,out=new Float32Array(rest.length)){
 const M=posedFrames.map((m,i)=>m.clone().multiply(restFrames[i].clone().invert()).elements)
 const {index,weight}=skin
 for(let i=0,n=rest.length/3;i<n;i++){
  const x=rest[3*i],y=rest[3*i+1],z=rest[3*i+2]
  let X=0,Y=0,Z=0
  for(let s=0;s<4;s++){
   const w=weight[4*i+s];if(!w)continue
   const e=M[index[4*i+s]]
   X+=w*(e[0]*x+e[4]*y+e[8]*z+e[12])
   Y+=w*(e[1]*x+e[5]*y+e[9]*z+e[13])
   Z+=w*(e[2]*x+e[6]*y+e[10]*z+e[14])
  }
  out[3*i]=X;out[3*i+1]=Y;out[3*i+2]=Z
 }
 return out
}

// Pose-space correction. Skinning alone cannot raise the thenar or reshape a
// flexed knuckle. Walk each skinned skin vertex along the gradient of the
// solved field until it sits at the same signed distance it had at rest, so
// fold relief survives, then carry the offset back into bind space where a
// morph target lives. Nail plates stay rigid on their distal bones.
// Skin of the palm that the bones leave deep inside the hand, as at the base
// of a thumb across the fingers, has no nearest side: neighbours settle on
// opposite walls and the skin tears. Find where neighbours part or bunch up,
// carry the movement of the sound skin around it smoothly across, and settle
// again from there. Fingers are left alone; their folds are meant to close.
function mendTears(move,{rest,pos,skin,count,edges,rounds,settle,apart=2.5,tight=.25,grow=35}){
 const free=new Uint8Array(count),hurt=new Uint8Array(count)
 for(let i=0;i<count;i++){
  let link=0
  for(let s=0;s<4;s++){const b=skin.index[4*i+s];if(b>FIRST[0]+1&&!FIRST.includes(b))link+=skin.weight[4*i+s]}
  free[i]=+(link<.3)
 }
 const at=(i,j)=>pos[3*i+j]+move[3*i+j]
 let any=0
 for(let k=0;k<edges.length;k+=2){
  const a=edges[k],b=edges[k+1]
  if(!(a<count&&b<count&&free[a]&&free[b]))continue
  let r=0,l=0
  for(let j=0;j<3;j++){r+=(rest[3*a+j]-rest[3*b+j])**2;l+=(at(a,j)-at(b,j))**2}
  if(r<1e-6)continue
  const ratio=Math.sqrt(l/r)
  if(ratio>apart||ratio<tight)hurt[a]=hurt[b]=any=1
 }
 if(!any)return 0
 // A lone pinched edge is noise. A tear has many hurt neighbours.
 for(let pass=0;pass<grow;pass++){
  const was=hurt.slice()
  for(let k=0;k<edges.length;k+=2){
   const a=edges[k],b=edges[k+1]
   if(a<count&&b<count&&was[a]!==was[b]){if(free[a])hurt[a]=1;if(free[b])hurt[b]=1}
  }
 }
 const near=[];for(let k=0;k<edges.length;k+=2)if(edges[k]<count&&edges[k+1]<count&&(hurt[edges[k]]||hurt[edges[k+1]]))near.push(edges[k],edges[k+1])
 const deg=new Uint16Array(count),sum=new Float32Array(3*count),list=[]
 for(const i of near)deg[i]++
 for(let i=0;i<count;i++)if(hurt[i])list.push(i)
 for(const passes of rounds){
  for(let pass=0;pass<passes;pass++){
   for(const i of list)sum[3*i]=sum[3*i+1]=sum[3*i+2]=0
   for(let k=0;k<near.length;k+=2){
    const a=3*near[k],b=3*near[k+1]
    for(let j=0;j<3;j++){sum[a+j]+=move[b+j];sum[b+j]+=move[a+j]}
   }
   for(const i of list)for(let j=0;j<3;j++)move[3*i+j]=sum[3*i+j]/deg[i]
  }
  for(const i of list){
   const p=settle(i,at(i,0),at(i,1),at(i,2))
   move[3*i]=p.x-pos[3*i];move[3*i+1]=p.y-pos[3*i+1];move[3*i+2]=p.z-pos[3*i+2]
  }
 }
 return list.length
}
// Which parts of the hand shape each skin vertex at rest, as a mask for
// distanceOf. A part is left out where it is far away and changes nothing.
export function skinParts(rest,count,model,far=12){
 const full=model.distanceOf(63),alone=[0,1,2,3,4,5].map(k=>model.distanceOf(1<<k)),out=new Uint8Array(count)
 for(let i=0;i<count;i++){
  const x=rest[3*i],y=rest[3*i+1],z=rest[3*i+2],f=full(x,y,z)
  let mask=63
  for(let k=0;k<6;k++)if(alone[k](x,y,z)>far&&Math.abs(model.distanceOf(mask&~(1<<k))(x,y,z)-f)<.01)mask&=~(1<<k)
  out[i]=mask
 }
 return out
}
export function correction(rest,skin,restFrames,posedFrames,count,distance,target,{iterations=8,smooth=4,limit=20,edges=null,normals=null,facing=-.2,snug=.35,mend=[1000,300,60],rings=6,own=null}={}){
 // own(i) is the field of the parts that vertex i belongs to.
 const whole=distance
 const pos=poseSkin(rest,skin,restFrames,posedFrames)
 const M=posedFrames.map((m,i)=>m.clone().multiply(restFrames[i].clone().invert()).elements)
 const n=rest.length/3,out=new Float32Array(rest.length)
 const e=.12,A=new T.Matrix3(),q=new T.Vector3(),nrm=new T.Vector3()
 const grad=(x,y,z)=>q.set(
  (distance(x+e,y,z)-distance(x-e,y,z))/(2*e),
  (distance(x,y+e,z)-distance(x,y-e,z))/(2*e),
  (distance(x,y,z+e)-distance(x,y,z-e))/(2*e))
 // In a tight fold the skin of both links lands on one surface and would
 // flicker. Past the plane that halves the joint, skin is hidden in the fold.
 // Tuck it under the link it has crossed onto.
 const folds=[]
 for(let i=3;i<BONES.length;i++){
  // The thumb never bends that far. Tucking its skin would only open a crack.
  const k=PARENTS[i];if(k<2||i<FIRST[1])continue
  const at=m=>new T.Vector3().setFromMatrixPosition(m),dir=m=>new T.Vector3().setFromMatrixColumn(m,1).normalize()
  const u=dir(posedFrames[k]),v=dir(posedFrames[i]),bend=ramp(.9,1.3,u.angleTo(v))
  if(bend)folds.push({i,k,bend,p:at(posedFrames[i]),mid:u.clone().add(v).normalize(),into:v.clone().sub(u).normalize(),p0:at(restFrames[i]),d0:dir(restFrames[i]).add(dir(restFrames[k])).normalize()})
 }
 const tuck=new Float32Array(rest.length),P=new T.Vector3()
 const a=new Float64Array(9)
 // Step a point onto the surface, along the field's slope.
 const settle=(i,x,y,z)=>{
  distance=own?own(i):whole
  for(let it=0;it<iterations;it++){
   const f=distance(x,y,z)-target[i]
   if(Math.abs(f)<.01)break
   const g=grad(x,y,z),g2=g.lengthSq()
   if(!(g2>.05))break
   let s=f/g2
   const step=Math.abs(s)*Math.sqrt(g2)
   if(step>3)s*=3/step
   x-=s*g.x;y-=s*g.y;z-=s*g.z
  }
  return P.set(x,y,z)
 }
 const move=new Float32Array(3*count),rough=new Uint8Array(n)
 for(let i=0;i<count;i++){
  const p=settle(i,pos[3*i],pos[3*i+1],pos[3*i+2])
  move[3*i]=p.x-pos[3*i];move[3*i+1]=p.y-pos[3*i+1];move[3*i+2]=p.z-pos[3*i+2]
 }
 if(edges&&mend)mendTears(move,{rest,pos,skin,count,edges,rounds:mend,settle})
 for(let i=0;i<count;i++){
  distance=own?own(i):whole
  a.fill(0)
  for(let s=0;s<4;s++){
   const w=skin.weight[4*i+s];if(!w)continue
   const m=M[skin.index[4*i+s]]
   a[0]+=w*m[0];a[1]+=w*m[1];a[2]+=w*m[2];a[3]+=w*m[4];a[4]+=w*m[5];a[5]+=w*m[6];a[6]+=w*m[8];a[7]+=w*m[9];a[8]+=w*m[10]
  }
  A.set(a[0],a[3],a[6],a[1],a[4],a[7],a[2],a[5],a[8])
  const x0=pos[3*i],y0=pos[3*i+1],z0=pos[3*i+2]
  let dx=move[3*i],dy=move[3*i+1],dz=move[3*i+2]
  const x=x0+dx,y=y0+dy,z=z0+dz
  const len=Math.hypot(dx,dy,dz)
  // Skin buried under another part, such as palm under a pressed fingertip,
  // would surface on the wrong side of that part. Its skinned normal and the
  // field normal where it lands then disagree. Leave it on the bones.
  if(normals&&len>1){
   nrm.fromArray(normals,3*i).applyMatrix3(A).normalize()
   let on=0;for(let s=0;s<4;s++){const b=skin.index[4*i+s];if(b>FIRST[0]&&b<FIRST[1])on+=skin.weight[4*i+s]}
   if(grad(x,y,z).normalize().dot(nrm)<facing+(snug-facing)*unit(on*8)){rough[i]=1;continue}
  }
  if(len>limit){rough[i]=1;dx*=limit/len;dy*=limit/len;dz*=limit/len}
  // Invert the blended linear part to express the offset in bind space.
  A.invert()
  const d=new T.Vector3(dx,dy,dz).applyMatrix3(A)
  out[3*i]=d.x;out[3*i+1]=d.y;out[3*i+2]=d.z
  let sink=0
  for(const o of folds){
   let w=0;for(let s=0;s<4;s++){const b=skin.index[4*i+s];if(b===o.i||b===o.k)w+=skin.weight[4*i+s]}
   if(w<.5)continue
   P.set(x0+dx,y0+dy,z0+dz).sub(o.p)
   const side=P.dot(o.mid),inner=ramp(0,3,P.dot(o.into))
   if(!inner)continue
   const own=P.fromArray(rest,3*i).sub(o.p0).dot(o.d0)
   if(own*side<0)sink=Math.max(sink,o.bend*inner*Math.min(1.2,.6*Math.min(Math.abs(side),Math.abs(own))))
  }
  if(sink){rough[i]=1;grad(x0+dx,y0+dy,z0+dz).normalize().multiplyScalar(-sink).applyMatrix3(A).toArray(tuck,3*i)}
 }
 if(edges&&smooth){
  // Light Jacobi passes even out the edges of folds, where skin was left on
  // the bones or tucked, or neighbours parted. Only there: elsewhere the
  // points already sit on the surface, and averaging over uneven neighbours
  // would print the mesh's grid on the skin.
  for(let k=0;k<edges.length;k+=2){
   const a=edges[k],b=edges[k+1];if(!(a<count&&b<count))continue
   let r=0,l=0
   for(let j=0;j<3;j++){r+=(rest[3*a+j]-rest[3*b+j])**2;l+=(pos[3*a+j]+move[3*a+j]-pos[3*b+j]-move[3*b+j])**2}
   if(l>6.25*r&&l>.25)rough[a]=rough[b]=1
  }
  const soft=new Float32Array(n);for(let i=0;i<count;i++)soft[i]=rough[i]
  for(let ring=1;ring<rings;ring++){
   const was=soft.slice(),share=1-ring/rings
   for(let k=0;k<edges.length;k+=2){const a=edges[k],b=edges[k+1];if(was[a]&&!was[b])soft[b]=Math.max(soft[b],share);else if(was[b]&&!was[a])soft[a]=Math.max(soft[a],share)}
  }
  const deg=new Uint16Array(n),sum=new Float32Array(rest.length)
  for(let k=0;k<edges.length;k+=2){deg[edges[k]]++;deg[edges[k+1]]++}
  for(let pass=0;pass<smooth;pass++){
   sum.fill(0)
   for(let k=0;k<edges.length;k+=2){
    const a=3*edges[k],b=3*edges[k+1]
    for(let j=0;j<3;j++){sum[a+j]+=out[b+j];sum[b+j]+=out[a+j]}
   }
   for(let i=0;i<count;i++)if(deg[i]&&soft[i])for(let j=0;j<3;j++)out[3*i+j]+=.5*soft[i]*(sum[3*i+j]/deg[i]-out[3*i+j])
  }
 }
 for(let j=0;j<3*count;j++)out[j]+=tuck[j]
 return out
}

export function meshEdges(g){
 const I=g.index.array,edges=[]
 for(let k=0;k<I.length;k+=3)for(let e=0;e<3;e++){
  const a=I[k+e],b=I[k+(e+1)%3]
  if(a<b)edges.push(a,b)
 }
 return new Uint32Array(edges)
}

// How much of each vertex follows digit d (its metacarpal and phalanges).
// The remainder belongs to the hand and forearm. The masks sum to one.
export function digitMasks(skin,n){
 const masks=Array.from({length:6},()=>new Float32Array(n))
 const owner=BONES.map((name,i)=>i<2?5:name.startsWith('thumb')?0:Math.floor((i-5)/4)+1)
 for(let i=0;i<n;i++)for(let s=0;s<4;s++)masks[owner[skin.index[4*i+s]]][i]+=skin.weight[4*i+s]
 return masks
}

// Bone hierarchy for three.js. Local transforms follow from world frames.
export function skeletonFrom(frames){
 const bones=BONES.map(name=>Object.assign(new T.Bone(),{name}))
 bones.forEach((b,i)=>{
  const parent=PARENTS[i]
  const local=parent<0?frames[i].clone():frames[parent].clone().invert().multiply(frames[i])
  local.decompose(b.position,b.quaternion,b.scale)
  b.scale.set(1,1,1)
  if(parent>=0)bones[parent].add(b)
 })
 return bones
}

// Local quaternions and positions that move a skeleton built from rest
// frames into a solved pose. Used for baked clips.
export function localPose(frames){
 return frames.map((m,i)=>{
  const parent=PARENTS[i]
  const local=parent<0?m.clone():frames[parent].clone().invert().multiply(m)
  const position=v(),quaternion=new T.Quaternion(),scale=v()
  local.decompose(position,quaternion,scale)
  return {position,quaternion}
 })
}
