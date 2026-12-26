// Soft flesh under the rig's skin, solved on the GPU by TinyNeDO v0.3.0
// (Apache 2.0, see nedo/). A coarse tetrahedral cage fills the hand in its
// bind pose. Cage nodes near a bone are pinned; the rest is soft tissue that
// a touching object pushes in. The flesh is solved in the bind pose, where
// posing cannot fold it, and only the dent (with its bulge and recovery) is
// carried into the current pose and added to the drawn skin in the vertex
// shader. The rig's bones and corrective shapes are kept exactly, so with
// nothing touching, the hand looks the same as without flesh.
//
// Works on any closed skinned shell with bone weights: the cage comes from
// the mesh itself, not from the Hand Studio shape model.
import * as T from 'three'

export const PARTS=['palm','thumb','index','middle','ring','little']
// Kuhn split of a cube into six tetrahedra, one per axis order. A point with
// fractional cell coordinates f sits in the tetrahedron of the order that
// sorts f from largest to smallest.
const ORDERS=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]
const CORNER=(dx,dy,dz)=>dx+2*dy+4*dz

function partOf(name){
 if(name==='forearm')return -1
 if(name==='hand')return 0
 const [digit,segment]=name.split('_')
 if(digit==='thumb')return 1
 if(segment==='metacarpal')return 0
 return PARTS.indexOf(digit)
}

function segmentDistance(p,a,dir,len){
 const t=Math.max(0,Math.min(len,(p[0]-a[0])*dir[0]+(p[1]-a[1])*dir[1]+(p[2]-a[2])*dir[2]))
 const x=p[0]-a[0]-dir[0]*t,y=p[1]-a[1]-dir[1]*t,z=p[2]-a[2]-dir[2]*t
 return Math.hypot(x,y,z)
}

// Build the cage from the skinned mesh's bind pose. spacing is the cage cell
// in metres; core is the share of each bone's flesh radius that is pinned.
export function buildCage({mesh,meshes=[mesh],lengths={},spacing=.0035,core=.5}){
 const g=mesh.geometry,P=g.attributes.position,V=P.count
 const SI=g.attributes.skinIndex,SW=g.attributes.skinWeight
 const names=mesh.skeleton.bones.map(b=>b.name)
 const boneParts=names.map(partOf)
 const h=spacing
 // Each vertex belongs to the part of its strongest bone.
 const vpart=new Int8Array(V),top=new Uint8Array(V)
 const box=new T.Box3()
 const p=new T.Vector3()
 for(let v=0;v<V;v++){
  let best=0,w=-1
  for(let c=0;c<4;c++){const x=SW.getComponent(v,c);if(x>w){w=x;best=SI.getComponent(v,c)}}
  top[v]=best;vpart[v]=boneParts[best]
  if(vpart[v]>=0)box.expandByPoint(p.fromBufferAttribute(P,v))
 }
 const o=box.min.clone().subScalar(h)
 const nx=Math.ceil((box.max.x-o.x)/h)+2,ny=Math.ceil((box.max.y-o.y)/h)+2,nz=Math.ceil((box.max.z-o.z)/h)+2
 const cx=nx-1,cy=ny-1,cz=nz-1
 const cellOf=(x,y,z)=>{
  const i=Math.min(cx-1,Math.max(0,Math.floor((x-o.x)/h))),j=Math.min(cy-1,Math.max(0,Math.floor((y-o.y)/h))),k=Math.min(cz-1,Math.max(0,Math.floor((z-o.z)/h)))
  return [i,j,k]
 }
 const cellId=(i,j,k)=>i+cx*(j+cy*k)
 const nodeId=(i,j,k)=>i+nx*(j+ny*k)

 // Inside test: count crossings of a ray along z through each column of cell
 // centres. Centres are nudged off the lattice so no ray grazes an edge.
 const cols=Array.from({length:cx*cy},()=>[])
 const jx=h*.0123,jy=h*.0071
 const ax=new T.Vector3(),bx=new T.Vector3(),cxv=new T.Vector3()
 for(const m of meshes){
  const I=m.geometry.index
  if(!I||m.geometry.attributes.position.count!==V)continue
  for(let t=0;t<I.count;t+=3){
   ax.fromBufferAttribute(P,I.getX(t));bx.fromBufferAttribute(P,I.getX(t+1));cxv.fromBufferAttribute(P,I.getX(t+2))
   const i0=Math.max(0,Math.ceil((Math.min(ax.x,bx.x,cxv.x)-o.x-jx)/h-.5)),i1=Math.min(cx-1,Math.floor((Math.max(ax.x,bx.x,cxv.x)-o.x-jx)/h-.5))
   const j0=Math.max(0,Math.ceil((Math.min(ax.y,bx.y,cxv.y)-o.y-jy)/h-.5)),j1=Math.min(cy-1,Math.floor((Math.max(ax.y,bx.y,cxv.y)-o.y-jy)/h-.5))
   if(i0>i1||j0>j1)continue
   const d=(bx.y-cxv.y)*(ax.x-cxv.x)+(cxv.x-bx.x)*(ax.y-cxv.y)
   if(Math.abs(d)<1e-14)continue
   for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
    const X=o.x+(i+.5)*h+jx,Y=o.y+(j+.5)*h+jy
    const l1=((bx.y-cxv.y)*(X-cxv.x)+(cxv.x-bx.x)*(Y-cxv.y))/d
    const l2=((cxv.y-ax.y)*(X-cxv.x)+(ax.x-cxv.x)*(Y-cxv.y))/d
    const l3=1-l1-l2
    if(l1<0||l2<0||l3<0)continue
    cols[i+cx*j].push(l1*ax.z+l2*bx.z+l3*cxv.z)
   }
  }
 }
 const inside=new Uint8Array(cx*cy*cz)
 for(let i=0;i<cx;i++)for(let j=0;j<cy;j++){
  const zs=cols[i+cx*j].sort((a,b)=>a-b)
  for(let k=0;k<cz;k++){
   const Z=o.z+(k+.5)*h
   let n=0;while(n<zs.length&&zs[n]<Z)n++
   if(n&1)inside[cellId(i,j,k)]=1
  }
 }

 // Vertices by cell: all of them say which cells hold which parts, and
 // every fourth is enough to label inner cells and weight nodes.
 const byCell=new Map(),sparse=new Map()
 for(let v=0;v<V;v++){
  const [i,j,k]=cellOf(P.getX(v),P.getY(v),P.getZ(v)),c=cellId(i,j,k)
  let list=byCell.get(c);if(!list)byCell.set(c,list=[]);list.push(v)
  if(v%4===0){let s=sparse.get(c);if(!s)sparse.set(c,s=[]);s.push(v)}
 }
 function nearestVertices(x,y,z,parts,k,reach=5){
  const [ci,cj,ck]=cellOf(x,y,z),found=[]
  for(let r=1;r<=reach;r++){
   for(let i=ci-r;i<=ci+r;i++)for(let j=cj-r;j<=cj+r;j++)for(let l=ck-r;l<=ck+r;l++){
    if(Math.max(Math.abs(i-ci),Math.abs(j-cj),Math.abs(l-ck))!==r&&r>1)continue
    if(i<0||j<0||l<0||i>=cx||j>=cy||l>=cz)continue
    const list=sparse.get(cellId(i,j,l));if(!list)continue
    for(const v of list){
     if(parts&&!parts.has(vpart[v]))continue
     found.push([Math.hypot(P.getX(v)-x,P.getY(v)-y,P.getZ(v)-z),v])
    }
   }
   if(found.length>=k&&r>=2)break
  }
  return found.sort((a,b)=>a[0]-b[0]).slice(0,k)
 }

 // Cubes: one per cell and part. A cell holding vertices of several parts
 // gets one cube for each, so neighbouring fingers never share flesh.
 const cubes=new Map()
 const addCube=(c,part)=>{const key=c*8+part;if(!cubes.has(key))cubes.set(key,{c,part})}
 for(const [c,list] of byCell)for(const v of list)if(vpart[v]>=0)addCube(c,vpart[v])
 for(let c=0;c<inside.length;c++){
  if(!inside[c]||byCell.has(c))continue
  const i=c%cx,j=Math.floor(c/cx)%cy,k=Math.floor(c/(cx*cy))
  const near=nearestVertices(o.x+(i+.5)*h,o.y+(j+.5)*h,o.z+(k+.5)*h,null,1,6)
  if(near.length&&vpart[near[0][1]]>=0)addCube(c,vpart[near[0][1]])
 }
 // Lattice points used by palm cubes are shared by every part, so the
 // fingers and thumb join the palm but not each other.
 const cubeList=[...cubes.values()]
 const corners=c=>{const i=c%cx,j=Math.floor(c/cx)%cy,k=Math.floor(c/(cx*cy));const out=[];for(let dz=0;dz<2;dz++)for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)out.push(nodeId(i+dx,j+dy,k+dz));return out}
 const palmPoints=new Set()
 for(const q of cubeList)if(q.part===0)for(const n of corners(q.c))palmPoints.add(n)
 const nodes=new Map(),nodeRest=[],nodeParts=[]
 const node=(lattice,part)=>{
  const key=lattice*8+(palmPoints.has(lattice)?0:part)
  let id=nodes.get(key)
  if(id==null){
   id=nodeRest.length/3;nodes.set(key,id)
   const i=lattice%nx,j=Math.floor(lattice/nx)%ny,k=Math.floor(lattice/(nx*ny))
   nodeRest.push(o.x+i*h,o.y+j*h,o.z+k*h);nodeParts.push(new Set())
  }
  nodeParts[id].add(part)
  return id
 }
 const tets=[]
 for(const q of cubeList){
  const lat=corners(q.c),ids=lat.map(n=>node(n,q.part))
  q.nodes=ids
  for(const [a,b] of ORDERS){
   const s=[0,0,0],A=ids[CORNER(...s)];s[a]++;const B=ids[CORNER(...s)];s[b]++;const C=ids[CORNER(...s)]
   tets.push(A,B,C,ids[7])
  }
 }
 const N=nodeRest.length/3,TT=tets.length/4

 // Bones in the bind pose, in the geometry's own frame, and how much flesh
 // each carries: the median distance from the bone to its own vertices.
 const bind=mesh.bindMatrix.clone().invert()
 const bones=names.map((name,b)=>{
  const m=bind.clone().multiply(mesh.skeleton.boneInverses[b].clone().invert())
  const a=new T.Vector3().setFromMatrixPosition(m),dir=new T.Vector3().setFromMatrixColumn(m,1).normalize()
  return {name,part:boneParts[b],a:a.toArray(),dir:dir.toArray(),len:lengths[name]??0,radius:0}
 })
 const spans=bones.map(()=>[])
 for(let v=0;v<V;v+=7){
  const b=bones[top[v]];if(b.part<0)continue
  spans[top[v]].push(segmentDistance([P.getX(v),P.getY(v),P.getZ(v)],b.a,b.dir,b.len))
 }
 bones.forEach((b,i)=>{const s=spans[i].sort((x,y)=>x-y);b.radius=s.length?s[s.length>>1]:0})

 // Pins, and skin weights for every node from its nearest vertices.
 const pinned=new Float32Array(N),nodeBones=new Uint8Array(N*4),nodeWeights=new Float32Array(N*4),nodePart=new Int8Array(N)
 for(let n=0;n<N;n++){
  const x=nodeRest[3*n],y=nodeRest[3*n+1],z=nodeRest[3*n+2],parts=nodeParts[n]
  nodePart[n]=parts.size===1?[...parts][0]:0
  for(const b of bones){
   if(b.part<0||!parts.has(b.part)||!b.radius)continue
   if(segmentDistance([x,y,z],b.a,b.dir,b.len)<core*b.radius){pinned[n]=1;break}
  }
  const near=nearestVertices(x,y,z,parts,6)
  const acc=new Map()
  for(const [d,v] of near){
   const wv=1/(d+h*.25)
   for(let c=0;c<4;c++){const w=SW.getComponent(v,c);if(w>0){const bi=SI.getComponent(v,c);acc.set(bi,(acc.get(bi)??0)+w*wv)}}
  }
  const best=[...acc].sort((a,b)=>b[1]-a[1]).slice(0,4)
  const sum=best.reduce((s,e)=>s+e[1],0)||1
  best.forEach(([bi,w],c)=>{nodeBones[4*n+c]=bi;nodeWeights[4*n+c]=w/sum})
  if(!best.length){nodeBones[4*n]=names.indexOf('hand');nodeWeights[4*n]=1}
 }

 // Each drawn vertex sits in one tetrahedron of its own part's cube.
 const vertNodes=new Float32Array(V*4).fill(-1),vertBary=new Float32Array(V*3)
 let embedded=0
 for(let v=0;v<V;v++){
  if(vpart[v]<0)continue
  const x=P.getX(v),y=P.getY(v),z=P.getZ(v),[i,j,k]=cellOf(x,y,z)
  const q=cubes.get(cellId(i,j,k)*8+vpart[v]);if(!q)continue
  const f=[(x-o.x)/h-i,(y-o.y)/h-j,(z-o.z)/h-k].map(u=>Math.max(0,Math.min(1,u)))
  const order=[0,1,2].sort((a,b)=>f[b]-f[a])
  const s=[0,0,0],A=q.nodes[CORNER(...s)];s[order[0]]++;const B=q.nodes[CORNER(...s)];s[order[1]]++;const C=q.nodes[CORNER(...s)]
  vertNodes.set([A,B,C,q.nodes[7]],4*v)
  vertBary.set([1-f[order[0]],f[order[0]]-f[order[1]],f[order[1]]-f[order[2]]],3*v)
  embedded++
 }
 // Drawn vertices around each node, to read contacts off the skin quickly.
 const vertStart=new Uint32Array(N+1)
 for(let v=0;v<V;v++)if(vertNodes[4*v]>=0)for(let c=0;c<4;c++)vertStart[vertNodes[4*v+c]+1]++
 for(let n=0;n<N;n++)vertStart[n+1]+=vertStart[n]
 const vertList=new Uint32Array(vertStart[N]),fill=vertStart.slice(0,N)
 for(let v=0;v<V;v++)if(vertNodes[4*v]>=0)for(let c=0;c<4;c++)vertList[fill[vertNodes[4*v+c]]++]=v
 // Tetrahedra around each node, and their rest volume, for averaging the
 // dent's gradient.
 const nodeVolume=new Float32Array(N),tetStart=new Uint32Array(N+1)
 for(let t=0;t<TT;t++)for(let c=0;c<4;c++){nodeVolume[tets[4*t+c]]+=h*h*h/6;tetStart[tets[4*t+c]+1]++}
 for(let n=0;n<N;n++)tetStart[n+1]+=tetStart[n]
 const tetList=new Uint32Array(tetStart[N]),tfill=tetStart.slice(0,N)
 for(let t=0;t<TT;t++)for(let c=0;c<4;c++)tetList[tfill[tets[4*t+c]]++]=t
 let pins=0;for(let n=0;n<N;n++)pins+=pinned[n]
 return {h,origin:o.toArray(),nodeRest:new Float32Array(nodeRest),nodePart,pinned,nodeBones,nodeWeights,nodeVolume,
  tets:new Uint32Array(tets),tetStart,tetList,vertNodes,vertBary,vertPart:vpart,vertStart,vertList,bones,
  stats:{nodes:N,tets:TT,pinned:pins,cubes:cubeList.length,vertices:V,embedded}}
}

async function openGPU(){
 if(!globalThis.navigator?.gpu)throw Error('This browser does not expose WebGPU.')
 const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'})??await navigator.gpu.requestAdapter()
 if(!adapter)throw Error('WebGPU is present, but no usable adapter was found.')
 const device=await adapter.requestDevice({requiredLimits:{maxStorageBuffersPerShaderStage:adapter.limits.maxStorageBuffersPerShaderStage}})
 const api=await import('./nedo/tinynedo-v0.3.0.mjs')
 return {device,api}
}

// Vertex shader additions: the dent and the turned normal, after skinning.
// The solved dent gives the soft falloff and bulge around a contact. On top
// of it, skin still inside a collider is laid onto its surface every frame,
// so contact is exact and never lags the solver; skin under pressure pales
// (blanching), and skin near a collider is shaded by it.
const CAPS=4
const PARS=`
uniform highp sampler2D fleshTex;uniform float fleshOn;
uniform vec4 fleshCapA[${CAPS}];uniform vec4 fleshCapB[${CAPS}];uniform float fleshRim;
attribute vec4 fleshNodes;attribute vec3 fleshBary;
varying float vFleshPress;varying float vFleshShade;
vec4 fleshFetch(float n,int r){int k=int(n);return texelFetch(fleshTex,ivec2((k&255)*4+r,k>>8),0);}`
const CONTACT=`
transformed+=fleshD;
vFleshPress=0.;vFleshShade=0.;
if(fleshNodes.x>=0.){
 vFleshPress=clamp(length(fleshD)/.006,0.,1.);
 for(int i=0;i<${CAPS};i++){
  vec4 A=fleshCapA[i];if(A.w<=0.)continue;
  vec3 ab=fleshCapB[i].xyz-A.xyz;
  float t=clamp(dot(transformed-A.xyz,ab)/max(dot(ab,ab),1e-12),0.,1.);
  vec3 r=transformed-(A.xyz+t*ab);float d=length(r);
  // Smooth maximum of the skin's distance and the radius: skin inside is
  // laid on the surface and the rim rolls over instead of creasing.
  float k=fleshRim,h=clamp(.5+.5*(d-A.w)/k,0.,1.);
  float e=mix(A.w,d,h)+k*h*(1.-h);
  if(e>d+1e-7&&d>1e-6){
   transformed+=r*(e/d-1.);
   float u=1.-h;vFleshPress=max(vFleshPress,u);
   objectNormal=normalize(mix(objectNormal,-r/d,u*u));
   #ifndef FLAT_SHADED
   vNormal=normalize(normalMatrix*objectNormal);
   #endif
   d=e;
  }
  vFleshShade=max(vFleshShade,clamp(dot(objectNormal,-r/max(d,1e-6)),0.,1.)*pow(A.w/max(d,A.w),2.));
 }
}`
const SHADE_PARS='varying float vFleshPress;varying float vFleshShade;'
const SHADE=`
diffuseColor.rgb=mix(diffuseColor.rgb,min(vec3(1.),diffuseColor.rgb*vec3(1.08,1.06,1.)+vec3(.07,.055,.045)),.55*vFleshPress)*(1.-.42*vFleshShade);`
const NORMAL=`
vec3 fleshD=vec3(0.);
if(fleshOn>.5&&fleshNodes.x>=0.){
 vec4 fw=vec4(fleshBary,1.-fleshBary.x-fleshBary.y-fleshBary.z);
 mat3 fg=mat3(0.);
 for(int c=0;c<4;c++){
  float n=fleshNodes[c];float w=fw[c];
  fleshD+=w*fleshFetch(n,0).xyz;
  fg+=w*mat3(fleshFetch(n,1).xyz,fleshFetch(n,2).xyz,fleshFetch(n,3).xyz);
 }
 objectNormal=normalize(inverse(mat3(1.)+fg)*objectNormal);
}`

// Attach soft flesh to a rigged hand. Returns an inactive controller (with
// a reason) when WebGPU is missing; the rig keeps working either way.
export async function attachFlesh({mesh,meshes=[mesh],lengths,spacing,core,young=22e3,poisson=.45,density=1050,onContact=()=>{},onStatus=()=>{}}){
 let gpu=null,closed=false,reason=null,pending=false,readbacks=0,stepMs=0
 const cage=buildCage({mesh,meshes,lengths,spacing,core})
 const N=cage.stats.nodes,TT=cage.stats.tets
 const rows=Math.ceil(N/256)
 const texData=new Float32Array(1024*rows*4)
 const tex=new T.DataTexture(texData,1024,rows,T.RGBAFormat,T.FloatType)
 tex.magFilter=tex.minFilter=T.NearestFilter;tex.needsUpdate=true
 const uniforms={fleshTex:{value:tex},fleshOn:{value:0},fleshRim:{value:.0025},
  fleshCapA:{value:Array.from({length:CAPS},()=>new T.Vector4())},fleshCapB:{value:Array.from({length:CAPS},()=>new T.Vector4())}}
 const nodesAttr=new T.Float32BufferAttribute(cage.vertNodes,4),baryAttr=new T.Float32BufferAttribute(cage.vertBary,3)
 const patched=[]
 for(const m of meshes){
  if(m.geometry.attributes.position.count!==cage.vertNodes.length/4)continue
  m.geometry.setAttribute('fleshNodes',nodesAttr);m.geometry.setAttribute('fleshBary',baryAttr)
  for(const mat of Array.isArray(m.material)?m.material:[m.material]){
   const before=mat.onBeforeCompile,key=mat.customProgramCacheKey()
   mat.onBeforeCompile=(s,r)=>{
    before?.call(mat,s,r)
    Object.assign(s.uniforms,uniforms)
    s.vertexShader=s.vertexShader
     .replace('#include <skinning_pars_vertex>','#include <skinning_pars_vertex>'+PARS)
     .replace('#include <skinnormal_vertex>','#include <skinnormal_vertex>'+NORMAL)
     .replace('#include <skinning_vertex>','#include <skinning_vertex>'+CONTACT)
    s.fragmentShader=s.fragmentShader
     .replace('#include <common>','#include <common>\n'+SHADE_PARS)
     .replace('#include <emissivemap_fragment>',SHADE+'\n#include <emissivemap_fragment>')
   }
   mat.customProgramCacheKey=()=>key+'-flesh'
   mat.needsUpdate=true
   patched.push(mat)
  }
 }

 // The flesh is solved in the bind pose and never posed, so bending a joint
 // cannot fold the cage. Each collider is carried into the bind pose through
 // the bones it touches (once per bone), and the dent comes back out through
 // each node's own skinning, every frame, so it stays on the skin in any
 // pose. Pinned nodes simply stay where they are.
 const skin=mesh.skeleton.bones.map(()=>new T.Matrix4())
 const R=cage.nodeRest,NB=cage.nodeBones,NW=cage.nodeWeights
 const kin=new Float32Array(N*3),mats=new Float32Array(N*9)
 function pose(){
  const inv=new T.Matrix4().copy(mesh.matrixWorld).invert()
  mesh.skeleton.bones.forEach((b,i)=>skin[i].multiplyMatrices(inv,b.matrixWorld).multiply(mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix))
  for(let n=0;n<N;n++){
   const x=R[3*n],y=R[3*n+1],z=R[3*n+2]
   let X=0,Y=0,Z=0,m0=0,m1=0,m2=0,m3=0,m4=0,m5=0,m6=0,m7=0,m8=0
   for(let c=0;c<4;c++){
    const w=NW[4*n+c];if(!w)continue
    const e=skin[NB[4*n+c]].elements
    X+=w*(e[0]*x+e[4]*y+e[8]*z+e[12]);Y+=w*(e[1]*x+e[5]*y+e[9]*z+e[13]);Z+=w*(e[2]*x+e[6]*y+e[10]*z+e[14])
    m0+=w*e[0];m1+=w*e[1];m2+=w*e[2];m3+=w*e[4];m4+=w*e[5];m5+=w*e[6];m6+=w*e[8];m7+=w*e[9];m8+=w*e[10]
   }
   kin[3*n]=X;kin[3*n+1]=Y;kin[3*n+2]=Z
   const o=9*n;mats[o]=m0;mats[o+1]=m1;mats[o+2]=m2;mats[o+3]=m3;mats[o+4]=m4;mats[o+5]=m5;mats[o+6]=m6;mats[o+7]=m7;mats[o+8]=m8
  }
 }
 // Posed colliders, in the mesh's frame.
 function local(colliders){
  const inv=new T.Matrix4().copy(mesh.matrixWorld).invert(),scale=Math.cbrt(Math.abs(mesh.matrixWorld.determinant()))||1
  const turn=new T.Matrix3().setFromMatrix4(inv),v=new T.Vector3()
  return colliders.map(c=>{
   const a=v.fromArray(c.a).applyMatrix4(inv).toArray(),b=v.fromArray(c.b??c.a).applyMatrix4(inv).toArray()
   const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],len=Math.hypot(...d)
   return {a,b,dir:len>1e-9?d.map(x=>x/len):[0,1,0],len,size:c.radius/scale,vel:c.vel?v.fromArray(c.vel).applyMatrix3(turn).toArray():[0,0,0]}
  })
 }
 // Each posed collider, once for every bone whose flesh it reaches, moved
 // into the bind pose through the skinning of the nearest node of that bone.
 const MAXC=32
 // A busy GPU skips solver steps. A collider that covered the whole gap in
 // one step could land past a node and push it out the wrong side, so each
 // one closes on its true place by at most TRAVEL metres a step. The skin
 // itself is still laid exactly on the collider in the shader. Copies of
 // one collider on the same patch of skin share that lag. Closing
 // separately, a few millimetres apart, they would squeeze the flesh
 // between them. A fingertip sweeping into the collider keeps its own.
 const PATCH=.012
 const TRAVEL=.001
 let trail=new Map()
 function restColliders(caps,inset){
  const out=[],q=[0,0,0],M=new T.Matrix4(),v=new T.Vector3(),seen=new Map()
  for(const [ci,c] of caps.entries()){
   const best=new Map()
   for(let n=0;n<N;n++){
    q[0]=kin[3*n];q[1]=kin[3*n+1];q[2]=kin[3*n+2]
    const d=segmentDistance(q,c.a,c.dir,c.len)-c.size
    if(d>cage.h*1.5)continue
    const bone=NB[4*n],e=best.get(bone)
    if(!e||d<e.d)best.set(bone,{d,n})
   }
   const copies=[]
   for(const [bone,{n,d}] of [...best].sort((x,y)=>x[1].d-y[1].d)){
    if(out.length+copies.length>=MAXC)break
    const m=mats,o=9*n
    M.set(m[o],m[o+3],m[o+6],kin[3*n]-(m[o]*R[3*n]+m[o+3]*R[3*n+1]+m[o+6]*R[3*n+2]),
     m[o+1],m[o+4],m[o+7],kin[3*n+1]-(m[o+1]*R[3*n]+m[o+4]*R[3*n+1]+m[o+7]*R[3*n+2]),
     m[o+2],m[o+5],m[o+8],kin[3*n+2]-(m[o+2]*R[3*n]+m[o+5]*R[3*n+1]+m[o+8]*R[3*n+2]),0,0,0,1).invert()
    const turn=new T.Matrix3().setFromMatrix4(M)
    const a=v.fromArray(c.a).applyMatrix4(M).toArray(),b=v.fromArray(c.b).applyMatrix4(M).toArray()
    copies.push({key:ci+':'+bone,n,d,a,b,vel:v.fromArray(c.vel).applyMatrix3(turn).toArray()})
   }
   const patches=[]
   for(const x of copies){
    const p=patches.find(p=>Math.hypot(...x.a.map((y,k)=>y-p[0].a[k]))<PATCH)
    if(p)p.push(x);else patches.push([x])
   }
   for(const p of patches){
    // The nearest copy that was already in contact sets the lag.
    const lead=p.find(x=>trail.has(x.key)),la=[0,0,0],lb=[0,0,0]
    if(lead){
     const last=trail.get(lead.key),da=lead.a.map((x,k)=>x-last.a[k]),db=lead.b.map((x,k)=>x-last.b[k])
     const left=1-Math.min(1,TRAVEL/Math.max(Math.hypot(...da),Math.hypot(...db),1e-9))
     for(let k=0;k<3;k++){la[k]=-da[k]*left;lb[k]=-db[k]*left}
    }else if(p[0].d<0){
     // First seen already pressed in, after skipped frames: start at the skin.
     const {a,b,n,d}=p[0],ab=b.map((x,k)=>x-a[k]),l2=ab.reduce((t,x)=>t+x*x,0)
     const t=l2>1e-12?Math.max(0,Math.min(1,ab.reduce((t,x,k)=>t+x*(R[3*n+k]-a[k]),0)/l2)):0
     const away=a.map((x,k)=>x+ab[k]*t-R[3*n+k]),l=Math.hypot(...away)||1
     for(let k=0;k<3;k++)la[k]=lb[k]=-d*away[k]/l
    }
    for(const x of p){
     const a=x.a.map((y,k)=>y+la[k]),b=x.b.map((y,k)=>y+lb[k])
     seen.set(x.key,{a,b})
     out.push({a,b,radius:Math.max(1e-4,c.size-inset),vel:x.vel})
    }
   }
  }
  trail=seen
  return out
 }

 const state={touched:new Float32Array(N*4),delta:new Float32Array(N*3),kin,contacts:[],maxDent:0,colliders:0}
 let solver=null,staging=null,quiet=true,caps=[]
 let releaseAt=null
 const stopped=new Float32Array(N*4)
 // TinyNeDO stores each pin in the fourth velocity component.
 for(let n=0;n<N;n++)stopped[4*n+3]=cage.pinned[n]
 // With no external forces the bind shape is the equilibrium. Evolve
 // the last solved contact toward that state as an overdamped mode.
 // Keep the integrator in sync so recontact starts at the current shape.
 function relax(t){
  const p=state.touched,dt=releaseAt===null?1/30:(t-releaseAt)/1000
  releaseAt=t
  const retain=Math.exp(-dt/.115)
  for(let n=0;n<N;n++)for(let j=0;j<3;j++){
   const at=n*4+j,r=R[n*3+j],d=(p[at]-r)*retain
   p[at]=r+(Math.abs(d)<.000011?0:d)
  }
  gpu.device.queue.writeBuffer(solver.posCurrBuf,0,p)
  gpu.device.queue.writeBuffer(solver.velCurrBuf,0,stopped)
  publish(false)
 }
 const buffers=()=>new Set(Object.values(solver??{}).filter(x=>x instanceof GPUBuffer))
 // Rest shape of every tetrahedron, for the dent's gradient.
 const dmInv=new Float32Array(TT*9)
 {
  const m=new T.Matrix3(),tt=cage.tets
  for(let t=0;t<TT;t++){
   const i0=tt[4*t],e=(b,c)=>R[3*tt[4*t+b]+c]-R[3*i0+c]
   m.set(e(1,0),e(2,0),e(3,0),e(1,1),e(2,1),e(3,1),e(1,2),e(2,2),e(3,2)).invert()
   dmInv.set(m.elements,9*t)
  }
 }

 const ctrl={
  cage,uniforms,
  get active(){return !closed&&!!gpu},get reason(){return reason},get readbacks(){return readbacks},
  get stepMs(){return stepMs},get cpuMs(){return cpuMs},get state(){return state},get quiet(){return quiet},
  // Every frame: where the colliders are now, for exact contact in the
  // shader and to carry the dent into the current pose.
  // colliders: [{a:[x,y,z],b:[x,y,z],radius,vel?}] in world metres.
  touch(colliders=[]){
   caps=local(colliders)
   uniforms.fleshCapA.value.forEach((a,i)=>{
    const c=caps[i],b=uniforms.fleshCapB.value[i]
    if(!c){a.set(0,0,0,0);return}
    a.set(...c.a,c.size);b.set(...c.b,0)
   })
   if(!caps.length&&!uniforms.fleshOn.value)return
   // Pose again only when the hand or a bone moved, or a new dent arrived.
   let sig='';for(const b of mesh.skeleton.bones)sig+=b.quaternion.x.toFixed(5)+b.quaternion.w.toFixed(5)
   sig+=mesh.matrixWorld.elements.map(x=>x.toFixed(5)).join()
   if(sig===signature&&!dirty&&!caps.length)return
   if(sig!==signature||caps.length)pose()
   if(uniforms.fleshOn.value&&(sig!==signature||dirty))upload()
   signature=sig;dirty=false
  },
  // About 30 times a second: one solver step. The solver sees each collider
  // a little thinner, since the cage reaches up to a cell beyond the skin.
  // Nothing runs while nothing touches and the flesh has settled.
  step({inset=cage.h*.5,iterations=6,damping=12}={}){
   if(closed||!gpu||pending)return false
   const t0=performance.now()
   const rest=caps.length?restColliders(caps,inset):[]
   if(!caps.length)trail.clear()
   state.colliders=rest.length
   if(!rest.length){
    if(quiet)return false
    relax(t0)
    return true
   }
   releaseAt=null
   solver.setCapsules(rest)
   const enc=gpu.device.createCommandEncoder({label:'Hand flesh step'})
   solver.encodeStep(enc,{dt:1/30,substeps:1,iterations,gravity:0,damping,contactRadius:.0012,contactStiffness:2e4,friction:.6,floorY:-100,enableEE:false})
   enc.copyBufferToBuffer(solver.posCurrBuf,0,staging,0,N*16)
   gpu.device.queue.submit([enc.finish()])
   pending=true
   staging.mapAsync(GPUMapMode.READ).then(()=>{
    if(closed)return
    state.touched.set(new Float32Array(staging.getMappedRange()))
    staging.unmap()
    readbacks++
    stepMs=stepMs*.8+(performance.now()-t0)*.2
    const t1=performance.now()
    publish(rest.length>0)
    cpuMs=cpuMs*.8+(performance.now()-t1)*.2
   }).catch(e=>fail(e)).finally(()=>{pending=false})
   return true
  },
  dispose(){
   if(closed)return;closed=true
   uniforms.fleshOn.value=0
   for(const b of buffers())b.destroy()
   staging?.destroy()
   gpu?.device.destroy()
   for(const m of meshes){m.geometry.deleteAttribute('fleshNodes');m.geometry.deleteAttribute('fleshBary')}
   tex.dispose()
  }
 }

 // Dent in the bind pose = solved minus rest, per node, with its gradient
 // averaged from the tetrahedra around each node.
 const gradRest=new Float32Array(N*9),active=new Uint8Array(N)
 const tetSeen=new Uint32Array(TT),nodeStamp=new Uint32Array(N),touchedNodes=[]
 let tetStamp=0,dirty=false,signature=''
 const Estar=young/(1-poisson*poisson)
 let cpuMs=0
 function publish(touching){
  const A=state.touched,D=state.delta
  let any=false,maxDent=0
  for(let n=0;n<N;n++){
   const x=A[4*n]-R[3*n],y=A[4*n+1]-R[3*n+1],z=A[4*n+2]-R[3*n+2]
   if(!Number.isFinite(x+y+z))throw Error('TinyNeDO returned non-finite positions.')
   const m=Math.hypot(x,y,z)
   if(m<2e-5||cage.pinned[n]){D[3*n]=D[3*n+1]=D[3*n+2]=0;active[n]=0;continue}
   D[3*n]=x;D[3*n+1]=y;D[3*n+2]=z;active[n]=1;any=true;maxDent=Math.max(maxDent,m)
  }
  for(const n of touchedNodes)gradRest.fill(0,9*n,9*n+9)
  touchedNodes.length=0
  if(any){
   const tt=cage.tets,TS=cage.tetStart,TL=cage.tetList,ds=new Float64Array(9),g=new Float64Array(9)
   tetStamp++
   for(let a=0;a<N;a++)if(active[a])for(let k=TS[a];k<TS[a+1];k++){
    const t=TL[k];if(tetSeen[t]===tetStamp)continue;tetSeen[t]=tetStamp
    const i0=tt[4*t],i1=tt[4*t+1],i2=tt[4*t+2],i3=tt[4*t+3]
    // G = Ds * Dm^-1, Ds columns are the dent's edge differences.
    for(let r=0;r<3;r++){ds[r]=D[3*i1+r]-D[3*i0+r];ds[3+r]=D[3*i2+r]-D[3*i0+r];ds[6+r]=D[3*i3+r]-D[3*i0+r]}
    const o=9*t
    for(let r=0;r<3;r++)for(let c=0;c<3;c++)g[3*r+c]=ds[r]*dmInv[o+3*c]+ds[3+r]*dmInv[o+3*c+1]+ds[6+r]*dmInv[o+3*c+2]
    for(let j=0;j<4;j++){
     const n=tt[4*t+j],b=9*n
     if(nodeStamp[n]!==tetStamp){nodeStamp[n]=tetStamp;touchedNodes.push(n)}
     for(let e=0;e<9;e++)gradRest[b+e]+=g[e]
    }
   }
  }
  dirty=true
  quiet=!any&&!touching
  state.maxDent=maxDent
  uniforms.fleshOn.value=any?1:0
  pose();if(any)upload()
  dirty=false
  state.contacts=any&&caps.length?contacts():[]
  onContact(state.contacts)
 }
 // The dent and its gradient, carried into the current pose by each node's
 // skinning: d = M d0, G = M G0 M^-1.
 const posed=new Float32Array(N*3),Mi=new T.Matrix3(),Mm=new T.Matrix3()
 function upload(){
  const D=state.delta,tv=cage.h**3/6
  for(let n=0;n<N;n++){
   const base=((n>>8)*1024+(n&255)*4)*4
   if(!active[n]){for(let k=0;k<16;k++)texData[base+k]=0;posed[3*n]=posed[3*n+1]=posed[3*n+2]=0;continue}
   const m=mats.subarray(9*n,9*n+9),x=D[3*n],y=D[3*n+1],z=D[3*n+2]
   const px=m[0]*x+m[3]*y+m[6]*z,py=m[1]*x+m[4]*y+m[7]*z,pz=m[2]*x+m[5]*y+m[8]*z
   posed[3*n]=px;posed[3*n+1]=py;posed[3*n+2]=pz
   texData[base]=px;texData[base+1]=py;texData[base+2]=pz
   Mm.fromArray(m);Mi.copy(Mm).invert()
   const g=gradRest.subarray(9*n,9*n+9),w=tv/cage.nodeVolume[n],mm=Mm.elements,mi=Mi.elements
   // row-major G0 (g[3r+c]); three's elements are column-major.
   for(let r=0;r<3;r++)for(let c=0;c<3;c++){
    let s=0
    for(let a=0;a<3;a++)for(let b=0;b<3;b++)s+=mm[a*3+r]*g[3*a+b]*mi[c*3+b]
    texData[base+4*(r+1)+c]=s*w
   }
  }
  tex.needsUpdate=true
 }

 // Contacts, read off the drawn skin: per part, how deep the skin is pushed
 // in where a collider touches it, a Hertz estimate of the force from the
 // flesh stiffness and the collider's radius, and the deepest point in
 // world metres.
 const seen=new Uint32Array(cage.vertPart.length)
 let stamp=0
 function contacts(){
  const VN=cage.vertNodes,VB=cage.vertBary,VP=cage.vertPart,VS=cage.vertStart,VL=cage.vertList
  const parts=new Map(),q=[0,0,0],world=mesh.matrixWorld
  stamp++
  for(let a=0;a<N;a++)if(active[a])for(let i=VS[a];i<VS[a+1];i++){
   const v=VL[i];if(seen[v]===stamp)continue;seen[v]=stamp
   const ns=[VN[4*v],VN[4*v+1],VN[4*v+2],VN[4*v+3]]
   const b=[VB[3*v],VB[3*v+1],VB[3*v+2],1-VB[3*v]-VB[3*v+1]-VB[3*v+2]]
   let dx=0,dy=0,dz=0,px=0,py=0,pz=0
   for(let c=0;c<4;c++){const n=ns[c],w=b[c];dx+=w*posed[3*n];dy+=w*posed[3*n+1];dz+=w*posed[3*n+2];px+=w*kin[3*n];py+=w*kin[3*n+1];pz+=w*kin[3*n+2]}
   const depth=Math.hypot(dx,dy,dz);if(depth<2e-4)continue
   px+=dx;py+=dy;pz+=dz
   let touching=null
   for(const c of caps){q[0]=px;q[1]=py;q[2]=pz;if(segmentDistance(q,c.a,c.dir,c.len)<c.size+.0015){touching=c;break}}
   if(!touching)continue
   const k=PARTS[VP[v]]
   let r=parts.get(k);if(!r)parts.set(k,r={part:k,depth:0,radius:touching.size,point:null})
   if(depth>r.depth){r.depth=depth;r.radius=touching.size;r.point=new T.Vector3(px,py,pz).applyMatrix4(world).toArray()}
  }
  return [...parts.values()].map(r=>({part:r.part,depth:r.depth,force:4/3*Estar*Math.sqrt(r.radius)*r.depth**1.5,point:r.point}))
 }

 function fail(e){
  if(closed)return
  reason=e?.message??String(e)
  uniforms.fleshOn.value=0
  for(const b of buffers())b.destroy()
  solver=null;gpu?.device.destroy();gpu=null
  onStatus({state:'fallback',reason})
 }

 try{
  gpu=await openGPU()
  const d=gpu.api.buildTetMesh(cage.nodeRest,cage.tets,{density,youngModulus:young,poisson,pinMask:cage.pinned})
  solver=gpu.api.createEmbeddedSolver(gpu.device,d,{preferF16:false,preferSubgroups:false})
  staging=gpu.device.createBuffer({size:N*16,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
  gpu.device.lost.then(info=>{if(!closed)fail(Error(info.message||'WebGPU device lost.'))})
  onStatus({state:'active'})
 }catch(e){
  reason=e?.message??String(e)
  gpu?.device?.destroy?.();gpu=null
  onStatus({state:'fallback',reason})
 }
 return ctrl
}
