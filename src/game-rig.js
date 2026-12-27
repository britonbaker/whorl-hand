// Build the same local-to-world transform chain for simplification and
// inverse binds. Order is wrist first, then parent before child.
import {Matrix4,Vector3,Quaternion} from 'three'
export const rotation=row=>new Quaternion().fromArray(row,3).normalize()

export function frames(data,key){
 const world=[],unit=new Vector3(1,1,1)
 for(const [i,row] of data.poses[key].entries()){
  const m=new Matrix4().compose(new Vector3().fromArray(row),rotation(row),unit)
  const parent=data.parents[i]
  if(parent>=0)m.premultiply(world[parent])
  world.push(m)
 }
 return world
}

// A small error in the open hand can be several millimetres with a bent
// finger. Compare actual skinned coordinates at the two largest bends.
export function bentSurface(data,position,key){
 const {skinIndex,skinWeight}=data.buffers,delta=data.buffers[key]
 const inverse=frames(data,'open').map(m=>m.invert())
 const transform=frames(data,key).map((m,i)=>m.multiply(inverse[i]))
 const out=new Float32Array(position.length),p=new Vector3(),v=new Vector3()
 for(let j=0;j<position.length;j+=3){
  p.fromArray(position,j)
  if(delta)p.add(v.fromArray(delta,j))
  const offset=j/3*4
  for(let k=offset;k<offset+4;k++){
   const w=skinWeight[k]
   if(!w)continue
   v.copy(p).applyMatrix4(transform[skinIndex[k]])
   out[j]+=v.x*w;out[j+1]+=v.y*w;out[j+2]+=v.z*w
  }
 }
 return out
}
