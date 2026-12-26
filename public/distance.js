import {Box3,BufferGeometry,BufferAttribute,Vector3,Ray,DoubleSide} from 'three'
import {MeshBVH} from './bvh.js'

// Redistance after displacement, contact projection and skin animation.
// Each plate and the skin have their own parity. An overlap between skin
// and keratin must not act like a cavity in the finger.
const fields=new WeakMap()
const direction=new Vector3(.463217,.721361,.316114).normalize()
function regions(g){
 const {position}=g.attributes,f=g.index.array
 const {skin}=g.userData.field
 const list=[]
 for(let i=-1;i<5;i++){
  const geo=new BufferGeometry()
  const stride=(f.length-skin)/5
  const subset=i<0?f.slice(0,skin):f.slice(skin+stride*i,skin+stride*(i+1))
  geo.setAttribute('position',position)
  geo.setIndex(new BufferAttribute(subset,1))
  const tree=new MeshBVH(geo)
  list.push({tree,box:tree.getBoundingBox(new Box3())})
 }
 return {list,version:position.version}
}
export function signedDistance(g,p){
 if(!p?.isVector3||![p.x,p.y,p.z].every(Number.isFinite))throw Error('Supply a hand-local Vector3')
 let field=fields.get(g)
 if(!field){field=regions(g);fields.set(g,field)}
 const v=g.attributes.position.version
 if(v!==field.version){
  for(const {tree,box} of field.list){tree.refit();tree.getBoundingBox(box)}
  field.version=v
 }
 const ray=new Ray(p,direction)
 let best=Infinity
 for(const {tree,box} of field.list){
  if(!box.containsPoint(p)&&box.distanceToPoint(p)>=best)continue
  const {distance}=tree.closestPointToPoint(p)
  const hits=box.containsPoint(p)?tree.raycast(ray,DoubleSide):[]
  hits.sort((a,b)=>a.distance-b.distance)
  let crosses=0,last=-1
  for(const hit of hits)if(hit.distance-last>1e-6){last=hit.distance;crosses++}
  best=Math.min(best,crosses%2?-distance:distance)
 }
 return best
}

