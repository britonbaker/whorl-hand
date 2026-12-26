import {boneDistance} from './bone-field.js'
import {Vector3,BufferAttribute} from 'three'
import {biology} from './biology.js'

const clamp=x=>Math.max(0,Math.min(1,x))
function step(lo,hi,v){const s=clamp((v-lo)/(hi-lo));return s*s*(3-2*s)}
const bell=(x,r)=>Math.exp(-(x*x)/(r*r))
const layouts=new WeakMap()
function layout(g){
 const src=g.attributes.finish.data.array
 if(layouts.has(src))return layouts.get(src)
 const rest=g.attributes.skinRest
 const proximal=[],tips=[],plates=[]
 for(let i=0;i<rest.count;i++){
  const j=16*i,d=src[j+11],s=-src[j+1]
  if(src[j+15]){plates.push(i);continue}
  if(d>=0){
   if(s>81)tips.push(i)
  }
  if(rest.getW(i)>0||g.attributes.skinMasks.getX(i)>.001||g.attributes.skinMasks.getY(i)>.001)proximal.push(i)
 }
 const f=g.index.array,area=new Float32Array(rest.count)
 const a=new Vector3(),b=new Vector3(),c=new Vector3()
 for(let j=0;j<f.length;j+=3){
  const x=f[j],y=f[j+1],z=f[j+2]
  a.fromBufferAttribute(rest,x);b.fromBufferAttribute(rest,y);c.fromBufferAttribute(rest,z)
  const weight=b.sub(a).cross(c.sub(a)).length()/6
  area[x]+=weight;area[y]+=weight;area[z]+=weight
 }
 const info={src,area,proximal,tips,plates}
 layouts.set(src,info);return info
}

// Consume the pose solver directly. Skin smoothing, nail trimming and
// contact pressure must never reposition a bone.
export function fitSupports(g){
 return g.userData.chains
}

function supportField(g,params,profile,bones,dst){
 const {src,proximal}=layout(g),{position:p,skinMasks:mask}=g.attributes
 const v=new Vector3(),size=profile.size/185
 for(const i of proximal){
  const j=i*16,d=src[j+11],s=-src[j+1]
  const root=mask.getX(i),knuckle=mask.getY(i)
  if(root+knuckle<.002)continue
  v.fromBufferAttribute(p,i)
  let gap=100
  if(d>=0)gap=boneDistance(bones[d],v)
  if(root>.001)for(let k=1;k<=4;k++){
   const b=bones[k]
   gap=Math.min(gap,v.distanceTo(b.nodes[0])-b.radii[0])
  }
  // The outer arc tightens over a rigid head. A thick envelope and
  // wider pads spread the load. Folded inner skin has no dorsal mask.
  const thin=1-step(1.6,7.8,gap/size)
  // Use the recruited sheet's residual tension on finger hinges.
  const load=(knuckle+1.26*root)*clamp(g.attributes.jointFit.getZ(i))
  const bulk=d<0?profile.depth:profile.girth[d]
  const layers=g.attributes.strata
  const cover=layers.getX(i)+layers.getY(i)+.39*layers.getZ(i)
  const buffer=(.43*params.covering+.57*params.cushion*bulk)*(.73+.17*cover)
  const stress=clamp(load)*(.51+.67*thin)/Math.max(.44,buffer)
  dst[i]=clamp(stress)
 }
}

// A reduced, time-dependent surface perfusion model, not a blood-pressure
// measurement. Reductions in blood content and the nearby blush are separate
// from baseline pigment. The transmitted nail load belongs to its own digit.
// Transfer residual blanching by digit, shaft station and circumferential
// angle. Remeshing changes indices. Never use a different hand's history.
function carryPerfusion(prev,old,next,values){
 const bins=new Map()
 const key=(src,i)=>{
  const j=i*16
  return src[j+15]?('n'+src[j+11]+':'+Math.floor(src[j+8]*14)+':'+Math.floor(src[j+9]*15)):
   src[j+11]*10000+Math.round(-src[j+1]/4)*64+Math.round(Math.atan2(src[j+2],src[j])*5)
 }
 for(const list of [prev.tips,prev.plates])for(const i of list){
  const id=key(prev.src,i),r=bins.get(id)??[0,0,0]
  r[0]+=old[4*i];r[1]+=old[4*i+1];r[2]++;bins.set(id,r)
 }
 for(const list of [next.tips,next.plates])for(const i of list){
  const r=bins.get(key(next.src,i))
  if(r){values[4*i]=r[0]/r[2];values[4*i+1]=r[1]/r[2]}
 }
}
export function circulation(mesh){
 let g,info,params,support,goal,values,dirty=true,settling=false,bones
 let version=-1,side='',first=true,previousGrip=false
 const weights=new Float32Array(5),lateral=weights.slice(),along=weights.slice()
 const sets=(n)=>new Float32Array(n)
 function bind(profile,identity){
  if(g!==mesh.geometry||side!==identity){
   const old=values,prev=info
   const keep=g&&side===identity&&previousGrip&&!first
   g=mesh.geometry;side=identity;info=layout(g);first=!keep
   previousGrip=!!mesh.userData.handField.grip
   const n=g.attributes.position.count
   support=sets(n);goal=sets(2*n);values=sets(4*n)
   if(keep)carryPerfusion(prev,old,info,values)
   g.setAttribute('flow',new BufferAttribute(values,4))
  }
  params=biology(profile.biology)
  bones=fitSupports(g,profile)
  support.fill(0)
  supportField(g,params,profile,bones,support)
  dirty=true
 }
 function targets(){
  const {src,tips,area,plates,proximal}=info,load=g.attributes.load.array
  weights.fill(0);lateral.fill(0);along.fill(0)
  const scale=params.response/Math.max(.5,.52*params.covering+.48*params.cushion)
  for(const i of proximal){
   const q=support[i]
   goal[i*2]=clamp(q*params.response)
   goal[i*2+1]=q>0?step(0,.22,q)*(1-step(.23,.72,q))*.44*params.response:0
  }
  for(const i of tips){
   const j=i*16,d=src[j+11],pressure=load[i]
   const local=clamp((pressure*.83+.56*g.attributes.strata.getW(i))*scale)
   goal[i*2]=Math.max(clamp(support[i]*params.response),local)
   goal[i*2+1]=Math.max(.33*support[i]*(1-support[i])*params.response,step(.003,.09,local)*(1-step(.09,.46,local)))
   if(pressure<=0)continue
   const w=pressure*area[i]*step(84,122,-src[j+1])
   weights[d]+=w;lateral[d]+=w*src[j];along[d]-=w*src[j+1]
  }
  for(let d=0;d<5;d++)if(weights[d]){
   lateral[d]=Math.max(-.72,Math.min(.72,lateral[d]/weights[d]/11))
   along[d]=clamp((along[d]/weights[d]-111)/43)
   weights[d]=1-Math.exp(-weights[d]*scale/16)
  }
  for(const i of plates){
   const j=16*i,d=src[j+11],u=src[j+8]*2-1,v=src[j+9]
   const x=u-.73*lateral[d],y=v-(.4+.33*along[d])+.077*x*x
   const core=bell(x,.64)*bell(y,.235)
   goal[i*2]=weights[d]*core
   goal[i*2+1]=weights[d]*bell(x,.89)*bell(y+.23,.106)*(1-core)
  }
  // Transmission around the sides of the distal phalanx.
  for(const i of tips){
   const j=16*i,d=src[j+11],w=weights[d]
   if(!w)continue
   const side=step(-1,9,src[j+2])*step(110,138,-src[j+1])
   goal[i*2]+=.29*w*side
   goal[i*2+1]+=.34*w*side*bell(-src[j+1]-127,8)
  }
  version=g.attributes.load.version;dirty=false;settling=true
 }
 function tick(dt){
  if(!g)return false
  if(dirty||version!==g.attributes.load.version)targets()
  if(!settling)return false
  const instant=first||dt===Infinity
  const evacuate=instant?1:1-Math.exp(-dt/.044)
  // Artist control is time to recover 95% of the original color.
  const refill=instant?1:1-Math.exp(-3*dt/params.refill)
  let peak=0
  for(let i=0,j=0;i<goal.length;i+=2,j+=4){
   const a=goal[i]-values[j],b=goal[i+1]-values[j+1]
   const x=Math.abs(a),y=Math.abs(b)
   peak=Math.max(peak,x,y)
   values[j]+=a*(x<.001?1:a>0?evacuate:refill)
   values[j+1]+=b*(y<.001?1:b>0?evacuate:refill)
   values[j+2]=support[i>>1]
   values[j+3]=goal[i]
  }
  first=false;settling=!instant&&peak>=.001
  g.attributes.flow.needsUpdate=true
  return true
 }
 return {bind,tick,get bones(){return bones},get loads(){return weights},get active(){return settling}}
}

