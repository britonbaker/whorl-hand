// Write a baked rig as a binary glTF 2.0 file. Metres, Y along the fingers
// at rest. Corrective morph targets use sparse accessors because each one
// covers a single region. Bend tables travel in the hand node's extras.
import * as T from 'three'
import {exportSkin} from './bridge.js'
import {evaluate} from './rigged-hand.js'

const MM=.001

// Close the thumb last, let it go first. Delaying a whole wave used to
// leave the thumb and little finger partway bent on the last frame.
export function clipBends(s){
 const phase=Math.min(s,1-s)
 const wave=d=>{
  const start=.028*d
  const x=Math.max(0,Math.min(1,(phase-start)/(.483-start)))
  return .5-.5*Math.cos(Math.PI*x)
 }
 const thumb=wave(4.5)
 return [thumb,wave(0),wave(1),wave(2),wave(3),-.8*thumb]
}

export function writeRigGLB(baked,{forearm=102,name}={}){
 const {restMesh,skin,frames,rig,deltas}=baked
 const S=restMesh.matrix.clone(),Si=S.clone().invert()
 const U=new T.Matrix4().makeScale(MM,MM,MM),Ui=new T.Matrix4().makeScale(1/MM,1/MM,1/MM)
 const flip=S.determinant()<0
 // Rigid transforms into exported space: mirror, then millimetres to metres.
 const conv=m=>U.clone().multiply(S).multiply(m).multiply(Si).multiply(Ui)
 const point=U.clone().multiply(S),linear=new T.Matrix3().setFromMatrix4(point)
 const packIn=p=>new T.Matrix4().compose(new T.Vector3(p[0],p[1],p[2]),new T.Quaternion(p[3],p[4],p[5],p[6]),new T.Vector3(1,1,1))
 const packOut=m=>{
  const p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3()
  m.decompose(p,q,s)
  return [p.x,p.y,p.z,q.x,q.y,q.z,q.w].map(x=>+x.toFixed(7))
 }
 const local=p=>packOut(conv(packIn(p)))
 const outRig={...rig,unit:'m',lengths:rig.lengths.map(x=>+(x*MM).toFixed(6)),
  rest:rig.rest.map(local),
  finger:{...rig.finger,pose:rig.finger.pose.map(row=>row.map(k=>k.map(local)))},
  thumb:{...rig.thumb,pose:rig.thumb.pose.map(k=>k.map(local))},
  ...(rig.spread?{spread:{...rig.spread,pose:rig.spread.pose.map(k=>k.map(local))}}:{})}

 const geo=exportSkin({geometry:restMesh.geometry},forearm)
 const n=geo.attributes.position.count
 const pos=new Float32Array(n*3),nor=new Float32Array(n*3)
 const v=new T.Vector3()
 for(let i=0;i<n;i++){
  v.fromBufferAttribute(geo.attributes.position,i).applyMatrix4(point).toArray(pos,3*i)
  v.fromBufferAttribute(geo.attributes.normal,i).applyMatrix3(linear).normalize().toArray(nor,3*i)
 }
 const uv=geo.attributes.uv.array,color=geo.attributes.color.array
 const joints=new Uint8Array(skin.index),weights=skin.weight
 // An unused influence must name joint 0.
 for(let i=0;i<joints.length;i++)if(!weights[i])joints[i]=0
 const index=geo.index.array

 // Binary chunk assembly.
 const views=[],accessors=[],chunks=[]
 let length=0
 function view(array,target){
  const bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength)
  const pad=(4-length%4)%4
  if(pad){chunks.push(new Uint8Array(pad));length+=pad}
  const id=views.length
  views.push({buffer:0,byteOffset:length,byteLength:bytes.byteLength,...(target?{target}:{})})
  chunks.push(bytes);length+=bytes.byteLength
  return id
 }
 const TYPES={1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4',16:'MAT4'}
 const COMP=a=>a instanceof Float32Array?5126:a instanceof Uint32Array?5125:a instanceof Uint16Array?5123:5121
 function accessor(array,size,{target,normalized,bounds}={}){
  const a={bufferView:view(array,target),componentType:COMP(array),count:array.length/size,type:TYPES[size]}
  if(normalized)a.normalized=true
  if(bounds)Object.assign(a,range(array,size))
  accessors.push(a);return accessors.length-1
 }
 function range(array,size){
  const min=Array(size).fill(Infinity),max=Array(size).fill(-Infinity)
  for(let i=0;i<array.length;i++){const j=i%size;if(array[i]<min[j])min[j]=array[i];if(array[i]>max[j])max[j]=array[i]}
  return {min:min.map(x=>Math.fround(x)),max:max.map(x=>Math.fround(x))}
 }
 const attributes={
  POSITION:accessor(pos,3,{target:34962,bounds:true}),
  NORMAL:accessor(nor,3,{target:34962}),
  TEXCOORD_0:accessor(uv instanceof Float32Array?uv:new Float32Array(uv),2,{target:34962}),
  COLOR_0:accessor(color,4,{target:34962,normalized:true}),
  JOINTS_0:accessor(joints,4,{target:34962}),
  WEIGHTS_0:accessor(weights,4,{target:34962})}
 // Sparse morph targets in exported space.
 const targets=deltas.map(D=>{
  const ids=[],vals=[]
  for(let i=0;i<n;i++){
   const x=D[3*i],y=D[3*i+1],z=D[3*i+2]
   if(!x&&!y&&!z)continue
   v.set(x,y,z).applyMatrix3(linear)
   ids.push(i);vals.push(v.x,v.y,v.z)
  }
  const values=new Float32Array(vals),indices=new Uint32Array(ids)
  const b=range(values,3)
  for(let j=0;j<3;j++){b.min[j]=Math.min(0,b.min[j]);b.max[j]=Math.max(0,b.max[j])}
  accessors.push({componentType:5126,count:n,type:'VEC3',...b,sparse:{count:ids.length,
   indices:{bufferView:view(indices),componentType:5125},values:{bufferView:view(values)}}})
  return {POSITION:accessors.length-1}
 })
 // One primitive per material group, sharing every vertex stream.
 const order=[...geo.groups].sort((a,b)=>a.materialIndex-b.materialIndex)
 const primitives=order.filter(p=>p.count).map(({start,count,materialIndex})=>{
  const part=new Uint32Array(index.subarray(start,start+count))
  if(flip)for(let k=0;k<part.length;k+=3){const t=part[k+1];part[k+1]=part[k+2];part[k+2]=t}
  return {attributes,indices:accessor(part,1,{target:34963}),material:materialIndex,targets,mode:4}
 })
 const mats=restMesh.material
 const linearColor=c=>[c.r,c.g,c.b]
 const nailTint=mats[1].userData.amount?.value?mats[1].userData.tint:mats[1].color
 const materials=[
  {name:'Skin',pbrMetallicRoughness:{baseColorFactor:[...linearColor(mats[0].color),1],metallicFactor:0,roughnessFactor:mats[0].roughness}},
  {name:rig.tip==='claw'?'Claw':'Nail',pbrMetallicRoughness:{baseColorFactor:[...linearColor(nailTint),1],metallicFactor:0,roughnessFactor:mats[1].roughness}},
  {name:'Forearm',alphaMode:'BLEND',pbrMetallicRoughness:{baseColorFactor:[...linearColor(mats[0].color),1],metallicFactor:0,roughnessFactor:mats[0].roughness}}]

 // Skeleton nodes. Node 0 is the hand mesh, bones follow in rig order.
 const restLocal=outRig.rest
 const boneNodes=rig.bones.map((bone,i)=>{
  const p=restLocal[i]
  const children=rig.parents.map((q,j)=>q===i?1+j:-1).filter(j=>j>0)
  return {name:bone,translation:p.slice(0,3),rotation:p.slice(3,7),...(children.length?{children}:{})}
 })
 const ibm=new Float32Array(16*frames.length)
 frames.forEach((m,i)=>ibm.set(conv(m).invert().elements,16*i))
 const skinDef={joints:rig.bones.map((_,i)=>1+i),skeleton:1,inverseBindMatrices:accessor(ibm,16)}

 // A baked clip for viewers without the runtime: open, fist, open.
 const keys=49,times=new Float32Array(keys),seconds=3.2
 const translations=rig.bones.map(()=>new Float32Array(keys*3)),rotations=rig.bones.map(()=>new Float32Array(keys*4))
 const morphWeights=new Float32Array(keys*rig.morphs.length)
 for(let k=0;k<keys;k++){
  const s=k/(keys-1),t=s*seconds
  times[k]=t
  const {local:pose,weights:w}=evaluate(outRig,clipBends(s))
  pose.forEach((p,i)=>{translations[i].set(p.slice(0,3),3*k);rotations[i].set(p.slice(3,7),4*k)})
  morphWeights.set(w,k*rig.morphs.length)
 }
 const input=accessor(times,1,{bounds:true})
 const samplers=[],channels=[]
 rig.bones.forEach((_,i)=>{
  if(rig.owner[i]<0)return
  samplers.push({input,output:accessor(translations[i],3),interpolation:'LINEAR'})
  channels.push({sampler:samplers.length-1,target:{node:1+i,path:'translation'}})
  samplers.push({input,output:accessor(rotations[i],4),interpolation:'LINEAR'})
  channels.push({sampler:samplers.length-1,target:{node:1+i,path:'rotation'}})
 })
 samplers.push({input,output:accessor(morphWeights,1),interpolation:'LINEAR'})
 channels.push({sampler:samplers.length-1,target:{node:0,path:'weights'}})

 const label=name??((restMesh.side||'hand').replace(/^\w/,c=>c.toUpperCase()))
 const json={
  asset:{version:'2.0',generator:'Hand Studio rig'},
  scene:0,scenes:[{name:label,nodes:[0,1]}],
  nodes:[{name:label,mesh:0,skin:0,extras:{handRig:outRig}},...boneNodes],
  meshes:[{name:label,primitives,weights:rig.morphs.map(()=>0),extras:{targetNames:rig.morphs.map(m=>m.name)}}],
  skins:[skinDef],materials,
  animations:[{name:'Open and close',samplers,channels}],
  accessors,bufferViews:views,buffers:[{byteLength:0}]}
 const pad=(4-length%4)%4
 if(pad){chunks.push(new Uint8Array(pad));length+=pad}
 json.buffers[0].byteLength=length
 let text=new TextEncoder().encode(JSON.stringify(json))
 const tpad=(4-text.length%4)%4
 if(tpad){const t=new Uint8Array(text.length+tpad).fill(32);t.set(text);text=t}
 const out=new Uint8Array(12+8+text.length+8+length),dv=new DataView(out.buffer)
 dv.setUint32(0,0x46546C67,true);dv.setUint32(4,2,true);dv.setUint32(8,out.length,true)
 dv.setUint32(12,text.length,true);dv.setUint32(16,0x4E4F534A,true);out.set(text,20)
 let o=20+text.length
 dv.setUint32(o,length,true);dv.setUint32(o+4,0x004E4942,true);o+=8
 for(const c of chunks){out.set(c,o);o+=c.length}
 return out
}
