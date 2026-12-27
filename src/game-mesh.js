// A game hand keeps its original bone weights, bind transforms and bend
// corrections. The atlas can have more than one vertex at the same point.
// Do not weld the UV cuts or average weights across fingers.
import {BufferAttribute,BufferGeometry,Vector3} from 'three'
import {bentSurface} from './game-rig.js'
import {MeshoptSimplifier as simplify} from '../public/meshopt_simplifier.module.js'

export const quality={
 distant:{triangles:2600,size:512},
 game:{triangles:9800,size:1024},
 close:{triangles:26500,size:2048}
}

function verify(test,why){
 if(!test)throw Error('Cannot export this hand. '+why)
}
const pick=(a,from,n)=>{
 const b=new a.constructor(from.length*n)
 for(let i=0;i<from.length;i++){
  const j=from[i]*n
  for(let c=0;c<n;c++)b[i*n+c]=a[j+c]
 }
 return b
}
function compact(index,sourceCount){
 const key=new Uint32Array(sourceCount),kept=[],idx=new Uint32Array(index.length)
 key.fill(0xffffffff)
 for(let j=0;j<index.length;j++){
  const k=index[j]
  verify(k<sourceCount,'A face references a missing vertex.')
  if(key[k]===0xffffffff){key[k]=kept.length;kept.push(k)}
  idx[j]=key[k]
 }
 return {kept,index:kept.length<65535?Uint16Array.from(idx):idx}
}

// At a thin nail edge the simplifier can collapse both sides onto the
// same three indices. An opposite pair encloses zero volume. Keeping only
// one side (as some importers do) leaves a flap with arbitrary winding.
// Compare indices, never positions: UV seams must keep both sets of vertices.
function cleanFaces(index){
 const seen=new Map(),skip=new Set()
 for(let k=0;k<index.length;k+=3){
  const a=index[k],b=index[k+1],c=index[k+2]
  if(a===b||b===c||c===a){skip.add(k);continue}
  const lo=Math.min(a,b,c),hi=Math.max(a,b,c)
  const key=lo+','+(a+b+c-lo-hi)+','+hi
  const prev=seen.get(key)
  if(prev===undefined){seen.set(key,k);continue}
  const i=index[prev]===a?0:index[prev+1]===a?1:2
  if(index[prev+(i+1)%3]!==b){skip.add(prev);seen.delete(key)}
  skip.add(k)
 }
 if(!skip.size)return index
 const out=new index.constructor(index.length-3*skip.size)
 for(let k=0,j=0;k<index.length;k+=3){
  if(skip.has(k))continue
  out[j++]=index[k];out[j++]=index[k+1];out[j++]=index[k+2]
 }
 return out
}

// Use the exported UVs when constructing a tangent basis. Isolated
// sub-texel slivers can collapse after quantization. For those points
// choose a stable tangent perpendicular to the normal.
function tangentBasis(index,pos,nor,uv){
 const g=new BufferGeometry()
 g.setIndex(new BufferAttribute(index,1))
 g.setAttribute('position',new BufferAttribute(pos,3))
 g.setAttribute('normal',new BufferAttribute(nor,3))
 g.setAttribute('uv',new BufferAttribute(uv,2,true))
 g.computeTangents()
 const a=g.attributes.tangent.array,n=new Vector3(),t=new Vector3()
 for(let i=0;i<nor.length/3;i++){
  n.fromArray(nor,3*i);t.fromArray(a,4*i)
  t.addScaledVector(n,-t.dot(n))
  if(!(t.lengthSq()>1e-10)){
   if(Math.abs(n.z)<.8)t.set(0,0,1)
   else t.set(1,0,0)
   t.cross(n)
  }
  t.normalize().toArray(a,4*i)
 }
 g.dispose()
 return a
}

// The underside of a thin plate can replace part of its face during a
// collapse. Reserve a sparse grid on each outer face using the original
// parameter chart, independent of atlas orientation and seam duplicates.
function preserveNails(data,atlas,triangles){
 const group=atlas.groups.find(g=>g.materialIndex===1)
 if(!group||triangles<2200||triangles>30000)return null
 const ids=new Set()
 for(let j=group.start;j<group.start+group.count;j++)ids.add(atlas.from[atlas.index[j]])
 const sorted=[...ids].sort((a,b)=>a-b),half=sorted.length/10
 if(!Number.isInteger(half)||half<120)return null
 const uv=data.buffers.uv,axis=new Set()
 for(let i=0;i<half;i++)axis.add(uv[2*sorted[i]])
 const cols=axis.size,rows=half/cols
 if(cols<6||rows<6||!Number.isInteger(rows))return null
 const [w,h]=triangles<4500?[5,4]:triangles<15000?[7,5]:[9,6],keep=new Set()
 for(let k=0;k<5;k++)for(let i=0;i<w;i++)for(let j=0;j<h;j++){
  const x=Math.round((cols-1)*(.08+.84*i/(w-1)))
  const y=Math.round((rows-1)*(.16+.77*j/(h-1)))
  keep.add(sorted[k*2*half+y*cols+x])
 }
 // At the smallest budget the thin underside can collapse through the
 // outer grid. Keep a coarser set of interior samples on the other side.
 if(triangles<4500){
  for(let k=0;k<5;k++)for(let i=1;i<=3;i++)for(let j=1;j<=3;j++){
   const x=Math.round((cols-1)*i/4),y=Math.round((rows-1)*j/4)
   keep.add(sorted[(k*2+1)*half+y*cols+x])
  }
 }
 return {ids,keep}
}

export async function reduceHand(data,atlas,{triangles,separateNails=false}={}){
 const {normal:norm,skinWeight,skinIndex, ...other}=data.buffers
 const pos=atlas.position??data.buffers.position
 const plain=!!atlas.plain
 const n=pos.length/3,numBones=data.bones.length
 verify(pos.length===data.buffers.position.length&&n>0&&skinIndex.length===n*4&&skinWeight.length===n*4&&norm.length===n*3&&numBones===21,'Incomplete rig.')
 verify(Number.isInteger(triangles)&&triangles>0,'Invalid face budget.')
 verify(atlas.from.length*2===atlas.uv.length&&atlas.from.every(i=>i<n)&&atlas.index.length===other.index.length,'The texture layout does not match the current hand.')
 verify(atlas.uv.every(x=>Number.isFinite(x)&&x>=-1e-5&&x<=1.00001),'An atlas coordinate is out of bounds.')
 const groups=[]
 if(separateNails){
  const nail=atlas.groups.find(g=>g.materialIndex===1)
  verify(nail&&nail.count>0,'Missing nail plates.')
  const hand=new Uint32Array(atlas.index.length-nail.count)
  hand.set(atlas.index.subarray(0,nail.start));hand.set(atlas.index.subarray(nail.start+nail.count),nail.start)
  groups.push(['Skin',hand,.89],['Nails',atlas.index.slice(nail.start,nail.start+nail.count),.11])
 }else groups.push(['Hand',atlas.index,1])
 const parts=[],plates=preserveNails(data,atlas,triangles)
 const budget=triangles<4500?28:18
 const bends=triangles<atlas.index.length/3?['fist','point'].map(k=>bentSurface(data,pos,k)):[]
 for(const [part,faces,fraction] of groups){
  const {kept,index}=compact(faces,atlas.from.length)
  const from=pick(atlas.from,kept,1)
  const p=pick(pos,from,3),normal=pick(norm,from,3),uv=pick(atlas.uv,kept,2)
  const target=3*Math.max(1,Math.floor(triangles*fraction))
  let reduced=index,err=0
  if(target<index.length){
   verify(simplify.supported,'This browser needs WebAssembly for mesh reduction.')
   await simplify.ready
   // The same spatial collapse may span different influences on two
   // sides of a knuckle. Preserve their full weight vectors and normals.
   const stride=5+numBones+3*bends.length,attrs=new Float32Array(stride*from.length)
   const locks=plates?new Uint8Array(from.length):null
   for(let i=0;i<from.length;i++){
    const o=i*stride,v=4*from[i]
    if(plates?.keep.has(from[i]))locks[i]=1
    const gain=plates?.ids.has(from[i])&&triangles<4500?2.4:1
    for(let k=0;k<3;k++)attrs[o+k]=normal[3*i+k]*gain
    attrs[o+3]=uv[2*i];attrs[o+4]=uv[2*i+1]
    for(let k=0;k<4;k++)attrs[o+5+skinIndex[v+k]]+=skinWeight[v+k]
    for(let j=0;j<bends.length;j++){
     const at=o+5+numBones+j*3
     for(let k=0;k<3;k++)attrs[at+k]=bends[j][3*from[i]+k]
    }
   }
   const weight=[.0035,.0035,.0035,.09,.09,...Array(numBones).fill(.019)]
   for(let j=0;j<bends.length;j++)weight.push(...Array(3).fill(budget/(j+1)))
   const original=Uint32Array.from(index)
   const run=count=>simplify.simplifyWithAttributes(original,p,3,attrs,stride,weight,locks,count,1,[])
   const [first,error]=run(target)
   reduced=cleanFaces(first);err=error
   // Return the small amount of saved detail to the rest of the hand.
   // Keep the first result if the extra collapses would exceed the budget.
   if(reduced.length<first.length&&reduced.length<target){
    const [next,nextError]=run(Math.min(original.length,target+first.length-reduced.length))
    const clean=cleanFaces(next)
    if(clean.length>reduced.length&&clean.length<=target){reduced=clean;err=nextError}
   }
  }
  verify(reduced.length>0&&reduced.length%3===0,'Empty or invalid mesh.')
  const cut=compact(reduced,from.length)
  const src=pick(from,cut.kept,1)
  const positions=pick(p,cut.kept,3),normals=pick(normal,cut.kept,3)
  const joints=new Uint8Array(4*src.length),weights=new Uint8Array(4*src.length)
  const texcoord=Uint16Array.from(pick(uv,cut.kept,2),x=>Math.round(65535*Math.min(1,Math.max(0,x))))
  for(let i=0;i<src.length;i++){
   const x=normals[3*i],y=normals[3*i+1],z=normals[3*i+2],len=Math.hypot(x,y,z)
   verify(len>.0001&&Number.isFinite(len),'Invalid normal.')
   for(let c=0;c<3;c++)normals[3*i+c]/=len
   // Cumulative rounding makes each set add to exactly 255, including
   // after the least influential joint disappears in quantization.
   let sum=0,assigned=0
   for(let c=0;c<4;c++){
    const a=4*src[i]+c,j=skinIndex[a],w=skinWeight[a]
    verify(j<numBones&&w>=0&&Number.isFinite(w),'Invalid bone or weight.')
    sum+=w
    const part=Math.round(sum*255)-assigned
    weights[4*i+c]=part
    joints[4*i+c]=part?j:0
    assigned+=part
   }
   verify(assigned===255,'Unweighted vertex.')
  }
  const delta=data.targets.map(k=>pick(other[k],src,3))
  verify(positions.every(Number.isFinite)&&delta.every(x=>x.every(Number.isFinite)),'Non-finite vertex.')
  const tangents=plain?null:tangentBasis(cut.index,positions,normals,texcoord)
  const colors=plain?pick(other.color,src,4):null
  parts.push({part,index:cut.index,positions,normals,tangents,texcoord,colors,joints,weights,delta,error:err})
 }
 return parts
}
