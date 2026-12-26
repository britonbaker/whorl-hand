import {BufferGeometry,Matrix4,Vector3} from 'three'
import {MeshBVH} from './bvh.js'
import {LENGTHS} from './field-rig.js'

const topology=new WeakMap(),identity=new Matrix4()
// Coplanar triangles on the glass can be nearly parallel at float32
// precision. A separating coordinate interval proves disjointness even
// when the triangle routine reports an ill-conditioned intersection.
function intersectsTriangles(a,b){
 for(const k of ['x','y','z']){
  if(Math.max(a.a[k],a.b[k],a.c[k])<Math.min(b.a[k],b.b[k],b.c[k])||
    Math.max(b.a[k],b.b[k],b.c[k])<Math.min(a.a[k],a.b[k],a.c[k]))return false
 }
 if(!a.intersectsTriangle(b))return false
 // On a shared plane even the bounding boxes can overlap. Reject a
 // candidate only when an edge-normal projection separates all six
 // vertices. A real intersection overlaps on every projection.
 for(const tri of [a,b]){
  const v=[tri.a,tri.b,tri.c]
  for(let i=0;i<3;i++)for(const [j,k] of [['x','y'],['x','z'],['y','z']]){
   const p=v[i],q=v[(i+1)%3],x=q[k]-p[k],y=p[j]-q[j]
   const dot=u=>x*(u[j]-p[j])+y*(u[k]-p[k])
   const other=tri===a?b:a
   const t=dot(v[(i+2)%3]),s=dot(other.a),u=dot(other.b),w=dot(other.c)
   if(Math.max(0,t)+1e-9<Math.min(s,u,w)||Math.max(s,u,w)+1e-9<Math.min(0,t))return false
  }
 }
 return true
}
const shared=(v,t)=>v.equals(t.a)||v.equals(t.b)||v.equals(t.c)
function webContact(a,b,i,j){
 if(i>=j||shared(a.a,b)||shared(a.b,b)||shared(a.c,b))return false
 return intersectsTriangles(a,b)
}

// Work on indexed subsets, without changing draw order or the skin's index.
// Refit after a shape edit. A camera move does not invalidate this data.
function build(g){
 const f=g.index.array,src=g.attributes.finish.data.array
 const parts=Array.from({length:6},()=>[])
 const rows=Array.from({length:5},()=>Array.from({length:4},()=>[]))
 for(let i=0;i<g.attributes.position.count;i++){
  const j=i*16,d=src[j+11]
  if(d<0||src[j+15])continue
  const centers=d?[19,62,113,143]:[86,98,114,141]
  for(let k=0;k<4;k++)if(Math.abs(-src[j+1]-centers[k])<4)rows[d][k].push(i)
 }
 for(let j=0;j<f.length;j+=3){
  const a=f[j],b=f[j+1],c=f[j+2],d=src[16*a+11],e=src[16*b+11],h=src[16*c+11]
  // Digit roots meet through webbing. Treat the thumb seam as its own patch.
  const s=-src[16*a+1]
  if(d>=0&&d===e&&d===h&&s>=(d?30:96))parts[d].push(a,b,c)
  if((d===0||e===0||h===0)&&Math.max(s,-src[16*b+1],-src[16*c+1])<=101)parts[5].push(a,b,c)
 }
 const trees=parts.map(indices=>{
  const part=new BufferGeometry()
  part.setAttribute('position',g.attributes.position)
  part.setIndex(indices)
  return new MeshBVH(part)
 })
 // Adjacent triangles touch by construction. Test their signed normal
 // agreement separately, including folds that stop just short of a hit.
 const patch=trees[5].geometry.index.array,edges=new Map(),neighbors=[]
 for(let k=0;k<patch.length;k++){
  const a=patch[k],b=patch[k%3===2?k-2:k+1],t=k-k%3
  const o=edges.get(b*1048576+a)
  if(o!==undefined)neighbors.push(o,t)
  else edges.set(a*1048576+b,t)
 }
 return {trees,rows,patch,neighbors,normals:new Float32Array(patch.length)}
}

// Fit joint directions to the actual mesh. These generous limits are guards
// for the supported takes. The sample bands are not clinical goniometry.
function badChain(rows,p,d){
 const v=new Vector3()
 const centers=rows.map(group=>{
  const c=new Vector3()
  for(const id of group)c.add(v.fromBufferAttribute(p,id))
  return c.multiplyScalar(1/group.length)
 })
 const segments=centers.slice(1).map((c,i)=>new Vector3().subVectors(c,centers[i]))
 if(segments.some(b=>!(b.lengthSq()>1)))return true
 const [a,b,c]=segments
 return a.angleTo(b)>(d?1.98:1.36)||b.angleTo(c)>(d?1.65:1.52)
}
function webTurnover({patch,neighbors,normals},p){
 const a=new Vector3(),b=new Vector3(),c=new Vector3()
 for(let j=0;j<patch.length;j+=3){
  a.fromBufferAttribute(p,patch[j])
  b.fromBufferAttribute(p,patch[j+1]).sub(a)
  c.fromBufferAttribute(p,patch[j+2]).sub(a)
  b.cross(c).toArray(normals,j)
 }
 for(let k=0;k<neighbors.length;k+=2){
  a.fromArray(normals,neighbors[k])
  b.fromArray(normals,neighbors[k+1])
  // A sliver whose two vertices nearly coincide has no meaningful normal.
  // A real turnover flips triangles of ordinary size.
  const la=a.length(),lb=b.length()
  if(Math.min(la,lb)<.02*Math.max(la,lb))continue
  if(!(a.dot(b)>0))return true
 }
 return false
}
// A union can hide collisions by joining two formerly separate sheets.
// Compare swept envelopes independently of the generated triangle indices.
export function digitClearance(g){
 const {chains,field}=g.userData
 if(!chains||!field)return null
 const samples=chains.map(({nodes},d)=>{
  const row=[]
  const t=field.widths[d]
  for(let l=0;l<nodes.length-1;l++){
   const k=l+(d===0?1:0)
   for(let j=l?1:4;j<=8;j++){
    const u=j/8,r=k===0?9.05:k===1?8.57-1.05*u:(7.46-.81*u)*field.pads
    row.push([nodes[l].clone().lerp(nodes[l+1],u),r*t])
   }
  }
  return row
 })
 for(let i=0;i<4;i++)for(let j=i+1;j<5;j++){
  for(const [a,r] of samples[i])for(const [b,s] of samples[j]){
   if(a.distanceToSquared(b)<(r+s+1.45*field.scale)**2)return {reason:'finger spacing',digits:[i,j]}
  }
 }
 return null
}
export function inspectPose(g){
 const overlap=digitClearance(g)
 if(overlap)return overlap
 let data=topology.get(g)
 if(!data){data=build(g);topology.set(g,data)}
 else for(const tree of data.trees)tree.refit()
 const {trees,rows}=data
 for(let d=0;d<5;d++)if(badChain(rows[d],g.attributes.position,d))return {reason:'joint bend',digits:[d]}
 for(let i=0;i<4;i++)for(let j=i+1;j<5;j++){
  if(trees[i].bvhcast(trees[j],identity,{intersectsTriangles}))return {reason:'finger contact',digits:[i,j]}
 }
 if(webTurnover(data,g.attributes.position)||trees[5].bvhcast(trees[5],identity,{intersectsTriangles:webContact}))return {reason:'thumb fold',digits:[0]}
 return null
}

// Preserve the scan. Start with the two implicated digits, then relax the
// broader proportions only if a local refit cannot resolve the collision.
export function fitSafe(mesh,profile,solve){
 mesh.userData.poseLimited=null
 solve(profile)
 // The guards know human proportions only.
 if(profile.creature)return
 const issue=inspectPose(mesh.geometry)
 if(!issue)return
 mesh.userData.poseLimited=issue
 // Lengths go towards the default hand's. The last step takes them all as 1.
 for(const [keep,all,to] of [[.78,false,LENGTHS],[.48,false,LENGTHS],[0,false,LENGTHS],[.65,true,LENGTHS],[.32,true,LENGTHS],[0,true,LENGTHS],[0,true,[1,1,1,1,1]]]){
  const ease=x=>1+(x-1)*keep
  const local=(x,i)=>all||issue.digits.includes(i)?ease(x):x
  const candidate={...profile,digits:profile.digits.map((x,i)=>all||issue.digits.includes(i)?to[i]+(x-to[i])*keep:x),girth:profile.girth.map(local)}
  if(profile.scanShape){
   const scan=profile.scanShape
   const neutral=(x,d)=>all||issue.digits.includes(d)?x*keep:x
   candidate.scanShape={...scan,roots:scan.roots?.map((row,d)=>row.map(x=>neutral(x,d)))??null,
    deviation:scan.deviation?.map((row,i)=>row.map(x=>neutral(x,i+1)))??null,
    thumbBend:neutral(scan.thumbBend??0,0),web:neutral(scan.web??0,0),mound:neutral(scan.mound??0,0),bands:all?scan.bands.map(ease):scan.bands,
    segments:scan.segments.map((row,d)=>row.map(x=>local(x,d))),
    taper:scan.taper.map((row,d)=>row.map(x=>local(x,d))),
    fan:scan.fan.map(neutral)}
  }
  if(all){
   for(const key of ['width','depth','palm','wrist'])candidate[key]=ease(profile[key])
   if(keep===0)Object.assign(candidate,{size:185,gripFit:null})
  }
  // Pressure and contact may ease the temporary pose, never the
  // identity of the pads. Keep the atlas from the first, measured solve.
  mesh.userData.retainPrints=true
  try{solve(candidate)}finally{delete mesh.userData.retainPrints}
  if(!inspectPose(mesh.geometry))return
 }
 mesh.visible=false
 issue.blocked=true
}
