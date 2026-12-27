import {Matrix3,Matrix4,Vector3,MathUtils} from 'three'

// Compute a small adjustment in the closed pose. Only the backs and sides of
// the hinges between finger segments move. The palm, webs and fingertips stay
// with the original skinning. Return the adjustment to the bind frame once.
export function jointOffsets(hand, surface) {
  const g=surface.geometry
  const {position,normal,skinIndex,skinWeight}=g.attributes
  const {rig}=hand
  const count=position.count, smooth=MathUtils.smoothstep
  const root=hand.scene??hand.mesh.parent
  if(!root||!normal||!skinIndex||!skinWeight||!rig.spread||rig.unit!=='m'||!g.morphTargetsRelative)return
  if(position.itemSize!==3||normal.itemSize!==3||position.isInterleavedBufferAttribute||
     normal.isInterleavedBufferAttribute||position.normalized||normal.normalized)return
  const radius=.0045,depth=.94,shade=.84
  const rest=surface.skeleton.boneInverses.map(m=>m.clone().multiply(surface.bindMatrix).invert())
  const slots=surface.skeleton.bones.map((bone,i)=>{
    const m=/^(index|middle|ring|little)_(proximal|middle|distal)$/.exec(bone.name)
    if(!m)return null
    return {finger:['','index','middle','ring','little'].indexOf(m[1]),
      back:new Vector3(0,0,-1).transformDirection(rest[i])}
  })
  const p=new Vector3(),q=new Vector3(),r=new Vector3(),u=new Vector3(),v=new Vector3()
  const zone=new Float32Array(count), owners=new Uint8Array(count), vertices=[]
  const halo=new Uint8Array(count)
  for(let i=0;i<count;i++){
    const a=slots[skinIndex.getX(i)],b=slots[skinIndex.getY(i)]
    if(!a)continue
    owners[i]=a.finger
    if(a.finger!==b?.finger)continue
    const back=p.fromBufferAttribute(normal,i).dot(a.back)
    const mask=smooth(Math.min(skinWeight.getX(i),skinWeight.getY(i)),.004,.075)*smooth(back,-.33,.30)
    if(!mask)continue
    vertices.push(i)
    zone[i]=mask
  }
  if(!vertices.length)return
  const faces=[],src=g.index.array
  for(let k=0;k<src.length;k+=3){
    const i=src[k],j=src[k+1],l=src[k+2]
    if(owners[i]&&owners[i]===owners[j]&&owners[i]===owners[l]){
      faces.push(i,j,l)
      halo[i]=halo[j]=halo[l]=1
    }
  }
  const P=new Float32Array(3*count),base=hand.bends
  const matrices=[]
  try{
    hand.setBends([1,1,1,1,1,-.8])
    root.updateWorldMatrix(true,true)
    surface.updateMatrixWorld()
    for(let i=0;i<count;i++)if(halo[i])surface.getVertexPosition(i,p).toArray(P,3*i)
    surface.skeleton.bones.forEach((bone,i)=>{
      const mat=new Matrix4().multiplyMatrices(bone.matrixWorld,surface.skeleton.boneInverses[i])
      matrices.push(new Matrix3().setFromMatrix4(mat.premultiply(surface.bindMatrixInverse).multiply(surface.bindMatrix)))
    })
  }finally{
    hand.setBends(base)
    root.updateWorldMatrix(true,true)
    surface.updateMatrixWorld()
  }
  // Use actual area in the bent pose. A uniform average over vertices
  // follows the regular mesh sampling and pinches stretched triangles.
  // Accumulate the centroids and oriented areas of nearby triangles
  // on this finger only. Adjacent fingers can touch during a grasp.
  const cells=new Map(), step=1/radius
  const cell=(d,x,y,z)=>d*2**27+Math.floor(x*step)+512*Math.floor(y*step)+262144*Math.floor(z*step)
  for(let k=0;k<faces.length;k+=3) {
    const a=faces[k]
    p.fromArray(P,3*a)
    q.fromArray(P,3*faces[k+1]).sub(p)
    r.fromArray(P,3*faces[k+2]).sub(p)
    p.addScaledVector(q,1/3).addScaledVector(r,1/3)
    q.cross(r)
    const area=q.length()
    if(area<1e-11)continue
    const key=cell(owners[a],p.x,p.y,p.z)
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push(p.x,p.y,p.z,q.x,q.y,q.z,area)
  }
  const avg=new Vector3(),axis=new Vector3(),grid=[]
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let l=-1;l<=1;l++)grid.push(i+j*512+l*262144)
  const inv=new Matrix3(),data=Array.from({length:5},()=>[])
  for(const i of vertices) {
    const k=i*3,A=inv.elements
    A.fill(0)
    for(let j=0;j<4;j++){
      const weight=skinWeight.getComponent(i,j)
      if(!weight)continue
      const m=matrices[skinIndex.getComponent(i,j)].elements
      for(let l=0;l<9;l++)A[l]+=weight*m[l]
    }
    if(inv.determinant()<.05)continue
    u.fromBufferAttribute(normal,i)
    axis.copy(u).applyMatrix3(inv).normalize()
    p.fromArray(P,k)
    const key=cell(owners[i],p.x,p.y,p.z)
    avg.set(0,0,0)
    v.set(0,0,0)
    let weight=0
    for(const off of grid){
      const f=cells.get(key+off)
      if(!f)continue
      for(let j=0;j<f.length;j+=7){
        const dx=f[j]-p.x,dy=f[j+1]-p.y,dz=f[j+2]-p.z
        const t=1-(dx*dx+dy*dy+dz*dz)*step*step
        if(t<=0)continue
        const w=t*t
        if(axis.x*f[j+3]+axis.y*f[j+4]+axis.z*f[j+5]<=.1*f[j+6])continue
        const a=w*f[j+6]
        avg.x+=a*dx;avg.y+=a*dy;avg.z+=a*dz
        weight+=a
        v.x+=w*f[j+3];v.y+=w*f[j+4];v.z+=w*f[j+5]
      }
    }
    if(weight<1e-10)continue
    v.normalize()
    // Keep a little curvature instead of shrinking the entire knuckle.
    // Cap the correction on the outside of a joint at 0.70 mm.
    const move=avg.dot(v)/weight
    inv.invert()
    p.copy(v).multiplyScalar(zone[i]*depth*MathUtils.clamp(move+.00015,-.00074,.00035)).applyMatrix3(inv)
    v.applyMatrix3(inv).normalize()
    const influence=shade*zone[i]*smooth(v.dot(u),.22,.85)
    v.sub(u).multiplyScalar(influence)
    data[owners[i]].push(k,p.x,p.y,p.z,v.x,v.y,v.z)
  }
  return data
}

export function roundJoints(hand,surface,tips){
  const data=jointOffsets(hand,surface)
  if(!data)return null
  const g=surface.geometry
  const {position,normal}=g.attributes
  const result=[position.clone(),normal.clone()]
  g.setAttribute('position',result[0])
  g.setAttribute('normal',result[1])
  const prev=[0,0,0,0,0]
  // A vertex on the boundary of the finer fingertip is in both draws.
  // Keep the boundary locked, even on a rig with a short last phalanx.
  const edge=tips?.boundary
  let count=0
  const changes=data.map(part=>{
    const keep=[]
    for(let j=0;j<part.length;j+=7){
      if(edge?.has(part[j]/3))continue
      count++
      for(let k=0;k<7;k++)keep.push(part[j+k])
    }
    return new Float32Array(keep)
  })
  return {
    count,
    update(bends){
      let changed=false
      for(let d=1;d<=4;d++){
        const x=MathUtils.smoothstep(bends?.[d]??0,.55,1)
        if(prev[d]===x)continue
        prev[d]=x
        changed=true
        const part=changes[d]
        for(let j=0;j<part.length;j+=7)for(let c=0;c<3;c++){
          const k=part[j]+c
          result[0].array[k]=position.array[k]+x*part[j+1+c]
          result[1].array[k]=normal.array[k]+x*part[j+4+c]
        }
      }
      if(changed)for(const a of result)a.needsUpdate=true
    }
  }
}
