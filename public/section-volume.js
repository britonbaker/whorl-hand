import * as T from 'three'
import {orders,volumeState} from './bulk.js'

// Intersect the deformed finite elements themselves. A single local plane
// follows the hand. Only intersections get drawn, including on curled poses.
const memo=new WeakMap()
const material=new T.ShaderMaterial({
 side:T.DoubleSide,transparent:true,depthWrite:false,depthTest:false,
 vertexShader:`
 attribute vec3 bary;
 attribute float fixedWeight;
 attribute float opacity;
 attribute vec2 support;
 varying vec3 coord;
 varying float bone,fade;
 varying vec2 fiber;
 void main(){
  fiber=support;coord=bary;bone=fixedWeight;fade=opacity;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
 fragmentShader:`
 varying vec3 coord;
 varying float bone,fade;
 varying vec2 fiber;
 void main(){
  vec3 d=smoothstep(vec3(.0),max(vec3(.0001),fwidth(coord))*.85,coord);
  vec3 tissue=mix(vec3(.031,.41,.37),vec3(.78,.18,.14),fiber.x);
  tissue=mix(tissue,vec3(.44,.36,1.),fiber.y);
  vec3 ink=mix(tissue,vec3(1.,.63,.21),smoothstep(.03,.95,bone));
  gl_FragColor=vec4(mix(vec3(.009,.034,.047),ink,min(d.x,min(d.y,d.z))),fade);
  #include <colorspace_fragment>
 }`
})
export function slice(h,offset,end){
 const g=h.geometry,key=[offset,end,g.attributes.position.version].join('/')
 let last=memo.get(g)
 if(last?.key===key)return last.mesh
 const {wrist,up,long,cross,scale}=h.userData.handField
 // Tilt the section toward relaxed extension so the neutral plane
 // traverses the metacarpals and the shafts, including the pinky.
 const axis=up.clone().addScaledVector(long,-.128).addScaledVector(cross,-.087).normalize()
 const {position:p,cells,fixedNodes,cellType,fiber}=volumeState(g)
 const dist=new Float32Array(fixedNodes.length),fades=new Float32Array(dist.length)
 const v=new T.Vector3()
 for(let i=0;i<dist.length;i++){
  v.fromArray(p,i*3).sub(wrist)
  dist[i]=v.dot(axis)+1.4*scale-offset
  fades[i]=1-T.MathUtils.smoothstep(-long.dot(v),end*.2,end)
 }
 const points=[],weights=[],bary=[],opacity=[],supports=[]
 let red=0,blue=0
 function edge(a,b){
  const t=dist[a]/(dist[a]-dist[b])
  for(let k=0;k<3;k++)points.push((1-t)*p[3*a+k]+t*p[3*b+k])
  supports.push(red,blue)
  weights.push((1-t)*fixedNodes[a]+t*fixedNodes[b])
  opacity.push((1-t)*fades[a]+t*fades[b])
 }
 function triangle(a,b,c,d,e,f){
  edge(a,b);edge(c,d);edge(e,f)
  bary.push(1,0,0,0,1,0,0,0,1)
 }
 const high=[],low=[]
 for(let i=0;i<cells.length;i+=8){
  let mask=0
  for(let j=0;j<8;j++)if(dist[cells[i+j]]>0)mask|=1<<j
  if(!mask||mask===255)continue
  const type=cellType[i/8],weight=Math.min(1,Math.sqrt(fiber[i/2+3]*1.68))
  red=type===1?weight:0;blue=type===2?weight:0
  for(const [x,y] of orders){
   high.length=low.length=0
   for(const k of [0,x,x+y,7]){
    const id=cells[i+k]
    ;(dist[id]>0?high:low).push(id)
   }
   if(high.length===2){
    const [a,b]=high,[c,d]=low
    triangle(a,c,a,d,b,c)
    triangle(b,c,a,d,b,d)
   }else if(high.length&&low.length){
    const [[a],[b,c,d]]=high.length===1?[high,low]:[low,high]
    triangle(a,b,a,c,a,d)
   }
  }
 }
 const geom=new T.BufferGeometry()
 for(const [name,data,n] of [['position',points,3],['bary',bary,3],['fixedWeight',weights,1],['opacity',opacity,1],['support',supports,2]])
  geom.setAttribute(name,new T.Float32BufferAttribute(data,n))
 const mesh=new T.Mesh(geom,material)
 mesh.frustumCulled=false;mesh.renderOrder=50
 if(last)last.mesh.geometry.dispose()
 else g.addEventListener('dispose',()=>{memo.get(g)?.mesh.geometry.dispose();memo.delete(g)})
 memo.set(g,{mesh,key})
 return mesh
}

