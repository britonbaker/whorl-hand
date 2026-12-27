import {BufferAttribute, BufferGeometry, SkinnedMesh, Vector3} from 'three'

// Under a macro lens even a 1 mm facet can show up on the silhouette.
// Subdivide only edges carried rigidly by one distal bone. Split both
// faces sharing each marked edge and leave their outer edges untouched.
// A small second draw avoids copying the entire set of corrective shapes.
export function roundTips(surface, skinSlot, skin) {
  const g=surface.geometry, group=g.groups[skinSlot]
  const {position, normal, skinIndex, skinWeight}=g.attributes
  if (!group || !normal || !skinWeight || !skinIndex || !g.morphTargetsRelative) return null
  const n=position.count, owned=new Int16Array(n)
  const distal=surface.skeleton.bones.map(b=>/_distal$/.test(b.name))
  for (let i=0;i<n;i++) {
    for (let j=0;j<4;j++) {
      const bone=skinIndex.getComponent(i,j)
      if (distal[bone] && skinWeight.getComponent(i,j)===1) owned[i]=bone+1
    }
  }
  const ids=new Map(), a=[], b=[], triangles=[], moved=[]
  function vertex(i,j=i) {
    const key=Math.min(i,j)*n+Math.max(i,j)
    if (ids.has(key)) return ids.get(key)
    const index=a.length
    a.push(i);b.push(j)
    ids.set(key,index)
    return index
  }
  const cut=(i,j)=>owned[i] && owned[i]===owned[j]
  const src=g.index.array, end=group.start+group.count
  let cursor=group.start
  for(let k=group.start;k<end;k+=3) {
    const x=src[k],y=src[k+1],z=src[k+2]
    const xy=cut(x,y), yz=cut(y,z), zx=cut(z,x)
    if(!(xy||yz||zx)) {
      src[cursor++]=x; src[cursor++]=y; src[cursor++]=z
      continue
    }
    moved.push(x,y,z)
    const i=vertex(x),j=vertex(y),l=vertex(z)
    // Exactly one edge, or all three, have the same nonzero bone ID.
    if(xy&&yz) {
      const p=vertex(x,y),q=vertex(y,z),r=vertex(z,x)
      triangles.push(i,p,r,p,j,q,r,q,l,p,q,r)
    } else if (xy) {
      const p=vertex(x,y); triangles.push(i,p,l,p,j,l)
    } else if (yz) {
      const p=vertex(y,z); triangles.push(j,p,i,p,l,i)
    } else {
      const p=vertex(z,x); triangles.push(l,p,j,p,i,j)
    }
  }
  if (!moved.length) return null
  // Keep all original triangles in the buffer for surface queries.
  src.set(moved,cursor)
  g.index.needsUpdate=true
  const fullCount=group.count
  group.count-=moved.length
  const patch=new BufferGeometry()
  function transfer(t,key) {
    // On a cut edge both ends are fully assigned to the same joint.
    // Copy its indices and weights together, including their slot order.
    const rigid=key==='skinIndex'||key==='skinWeight'
    const d=t.itemSize, out=new (key==='skinIndex'?Uint16Array:Float32Array)(d*a.length)
    for(let i=0;i<a.length;i++) for(let c=0;c<d;c++) {
      const l=t.getComponent(a[i],c)
      out[i*d+c]=a[i]===b[i]||rigid ? l : .5*(l+t.getComponent(b[i],c))
    }
    const copy=new BufferAttribute(out,d)
    copy.name=t.name
    return copy
  }
  for(const [key,value] of Object.entries(g.attributes)) patch.setAttribute(key,transfer(value,key))
  function refreshMorphs(){
    for(const [key,value] of Object.entries(g.morphAttributes)) patch.morphAttributes[key]=value.map(t=>transfer(t,key))
  }
  refreshMorphs()
  patch.morphTargetsRelative=true
  patch.setIndex(triangles)
  // Cubic Hermite midpoint from the two tangent planes. Let a sharp
  // fold stay sharp instead of rounding it over the side of a nail.
  const p=new Vector3(),e=new Vector3(),u=new Vector3(),v=new Vector3()
  for(let k=0;k<a.length;k++) {
    if(a[k]===b[k])continue
    u.fromBufferAttribute(normal,a[k]).normalize()
    v.fromBufferAttribute(normal,b[k]).normalize()
    if(u.dot(v)<.65) continue
    e.fromBufferAttribute(position,b[k]).sub(p.fromBufferAttribute(position,a[k]))
    p.addScaledVector(e,.5).addScaledVector(v,.125*e.dot(v)).addScaledVector(u,-.125*e.dot(u))
    patch.attributes.position.setXYZ(k,p.x,p.y,p.z)
    u.add(v).normalize()
    patch.attributes.normal.setXYZ(k,u.x,u.y,u.z)
  }
  const tips=new SkinnedMesh(patch,skin)
  tips.name='Fingertip detail'
  tips.bindMode=surface.bindMode
  tips.bind(surface.skeleton,surface.bindMatrix)
  tips.morphTargetInfluences=surface.morphTargetInfluences
  tips.morphTargetDictionary=surface.morphTargetDictionary
  tips.castShadow=surface.castShadow
  tips.receiveShadow=surface.receiveShadow
  tips.frustumCulled=false
  surface.add(tips)
  const boundary=new Set(a.filter((i,j)=>i===b[j]&&!owned[i]))
  return {
    mesh:tips, boundary, original:moved.length/3, refined:triangles.length/3, refreshMorphs,
    show(enabled){ tips.visible=enabled; group.count=enabled ? fullCount-moved.length : fullCount },
    dispose(){ group.count=fullCount; tips.removeFromParent(); patch.dispose() }
  }
}
