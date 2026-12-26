// Two orthographic depth envelopes in the phone's frame, built when a pose
// changes. Only the part above the glass can obstruct the other hand.
// Mobile pointer motion queries a compact list of occupied cells.
import * as T from 'three'
const pitch=.6
const N=380,half=N/2
const none=-1e4
function raster(mesh,front,limit){
 mesh.updateMatrix()
 const attr=mesh.geometry.attributes.position,ix=mesh.geometry.index.array
 const v=new T.Vector3(),buf=new Float32Array(attr.count*3)
 const out=new Float32Array(N*N).fill(none)
 const anchor=front?new T.Vector3():mesh.userData.anchor
 for(let i=0;i<attr.count;i++){
  v.fromBufferAttribute(attr,i).applyMatrix4(mesh.matrix).sub(anchor)
  buf[3*i]=v.x/pitch+half;buf[3*i+1]=v.y/pitch+half;buf[3*i+2]=front?v.z:-v.z
 }
 for(let i=0;i<ix.length;i+=3){
  const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
  const z=Math.max(buf[a+2],buf[b+2],buf[c+2])
  if(z<limit)continue
  const minX=Math.max(0,Math.floor(Math.min(buf[a],buf[b],buf[c])))
  const maxX=Math.min(N-1,Math.ceil(Math.max(buf[a],buf[b],buf[c])))
  const minY=Math.max(0,Math.floor(Math.min(buf[a+1],buf[b+1],buf[c+1])))
  const maxY=Math.min(N-1,Math.ceil(Math.max(buf[a+1],buf[b+1],buf[c+1])))
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
   const j=y*N+x
   out[j]=Math.max(out[j],z)
  }
 }
 return out
}
export function clearance(support,tap){
 const top=raster(support,true,-.5)
 let peak=0
 for(const z of top)peak=Math.max(peak,z)
 const bottom=raster(tap,false,-peak-2)
 const cells=[]
 for(let i=0;i<bottom.length;i++)if(bottom[i]>none)cells.push(i%N,(i/N)|0,bottom[i])
 const points=new Float32Array(cells)
 return (x,y)=>{
  const dx=Math.round(x/pitch),dy=Math.round(y/pitch)
  // Preserve the last millimetre of clearance for pad compression.
  let required=-1
  for(let i=0;i<points.length;i+=3){
   const u=points[i]+dx,v=points[i+1]+dy
   if(u<0||u>=N||v<0||v>=N)continue
   required=Math.max(required,top[u+v*N]+points[i+2]+.24)
  }
  return required
 }
}

