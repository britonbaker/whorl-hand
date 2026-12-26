import * as T from 'three'
import {exportFade} from './fade.js'

// Standard glTF UV channels. The second is ridge strength and perfusion,
// the third carries physical tissue depth in mm and the nail chart. The
// glTF factors also give basic viewers skin colour and a wrist gradient.
export function exportSkin(mesh,end){
 const g=mesh.geometry,geo=new T.BufferGeometry()
 const {position,normal,chart,flow,strata,finish,skinMasks,pigment}=g.attributes
 const n=position.count,uv=new Float32Array(2*n),mask=uv.slice(),depth=uv.slice()
 const color=exportFade(g,end),C=color.array
 for(let i=0;i<n;i++){
  const nail=finish.getW(i),d=Math.max(0,chart.getW(i))
  uv[2*i]=nail?chart.getX(i):(d%3+chart.getX(i))/3
  uv[2*i+1]=nail?chart.getY(i):(Math.floor(d/3)+chart.getY(i))/2
  mask[2*i]=nail?0:chart.getZ(i)
  mask[2*i+1]=Math.min(1,flow.getX(i))
  depth[2*i]=nail?finish.getX(i):strata.getX(i)+strata.getY(i)
  depth[2*i+1]=nail?finish.getY(i):strata.getZ(i)
  const warmth=Math.min(1,skinMasks.getY(i)+skinMasks.getX(i)+skinMasks.getW(i)*.66)
  for(let j=0;j<3;j++){
   const m=nail?1:(1-[0,.15,.13][j]*warmth)*(1-[.23,.37,.39][j]*finish.getY(i))
   const optical=pigment?pigment.getComponent(i,j):0
   C[4*i+j]=Math.min(255,Math.round(255*m*Math.exp(optical)))
  }
 }
 for(const [k,a] of Object.entries({uv,uv1:mask,uv2:depth}))geo.setAttribute(k,new T.BufferAttribute(a,2))
 geo.setAttribute('position',position);geo.setAttribute('normal',normal);geo.setAttribute('color',color)
 geo.setIndex(g.index)
 for(const {start,count,materialIndex} of g.groups)geo.addGroup(start,count,materialIndex)
 return geo
}

const align=n=>(n+3)&~3
function put(buf,i,n){new DataView(buf.buffer).setUint32(i,n,true)}
const crc=Uint32Array.from({length:256},(_,j)=>{
 for(let i=0;i<8;i++)j=(j>>>1)^(j&1?0xedb88320:0)
 return j
})
function chunk(name,bytes){
 const a=new Uint8Array(12+bytes.length),dv=new DataView(a.buffer)
 dv.setUint32(0,bytes.length);a.set(new TextEncoder().encode(name),4);a.set(bytes,8)
 let c=0xffffffff
 for(let i=4;i<a.length-4;i++)c=crc[(c^a[i])&255]^(c>>>8)
 dv.setUint32(a.length-4,c^0xffffffff)
 return a
}
// PNG is stored top row first. Three data textures start at the bottom,
// and the Blender glTF importer inverts texture V. Row zero here is the
// UV zero edge in the imported object.
async function png({width:w,height:h,data}){
 const head=new Uint8Array(13),dv=new DataView(head.buffer)
 dv.setUint32(0,w);dv.setUint32(4,h);head[8]=8
 const raw=new Uint8Array(h*(w+1))
 for(let y=0;y<h;y++)raw.set(data.subarray(y*w,y*w+w),y*(w+1)+1)
 const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))
 const compressed=new Uint8Array(await new Response(stream).arrayBuffer())
 return new Uint8Array(await new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',compressed),chunk('IEND',new Uint8Array())]).arrayBuffer())
}

// Keep the artist maps in binary buffer views. They are unlit height
// fields. Binding one as a PBR colour or occlusion texture would be wrong.
export async function packHands(file,hands){
 const src=new DataView(file),len=src.getUint32(12,true)
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(file,20,len)))
 const old=new Uint8Array(file,28+len)
 const blobs=[old]
 let size=old.length
 for(const node of doc.nodes){
  const key=node.extras?.handSlot
  if(!Number.isInteger(key))continue
  const mesh=hands[key],ridge=await png(mesh.material[0].bumpMap.image)
  const index=doc.bufferViews.length
  doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:ridge.length,name:'Hand Studio ridges '+key})
  node.extras={handSlot:key,ridgeBuffer:index,grain:mesh.userData.measurements.biology.grain,
   scatter:mesh.userData.measurements.biology.scatter,nailChart:2,
   gloss:mesh.userData.measurements.biology.gloss,seal:mesh.userData.measurements.biology.seal,dry:mesh.userData.measurements.biology.dry,
   polish:mesh.userData.measurements.nail!=='natural'}
  blobs.push(ridge);size+=align(ridge.length)
 }
 doc.buffers[0].byteLength=size
 const json=new TextEncoder().encode(JSON.stringify(doc)),p=align(json.length),out=new Uint8Array(28+p+size)
 out.set(new Uint8Array(file,0,20))
 put(out,8,out.length);put(out,12,p)
 out.fill(32,20,20+p);out.set(json,20)
 put(out,20+p,size);put(out,24+p,0x004e4942)
 let i=28+p
 for(const block of blobs){out.set(block,i);i+=align(block.length)}
 return out.buffer
}

