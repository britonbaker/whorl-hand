import {advanceBulk} from './bulk.js'
import {unit} from './volume.js'
import {curves,hz} from './rebound.js'

// Interpolate NeDO's normalized through-thickness compression histories.
// The six tests vary total depth and compliance. Add a slower relaxation
// branch for creep. This branch and its timing are artist parameters.
function sample(c,x){
 const a=curves[c],i=Math.floor(x)
 return i>=a.length-1?0:a[i]+(x-i)*(a[i+1]-a[i])
}
export function remaining(t,depth,ease,tau){
 if(t===Infinity||t>=7*tau)return 0
 const x=t*hz*.154/tau,l=unit((ease-.2)/.65),k=depth<4?0:2
 const w=unit(k?(depth-4)/3:(depth-2)/2)
 const a=sample(k,x)*(1-l)+sample(k+1,x)*l
 const b=sample(k+2,x)*(1-l)+sample(k+3,x)*l
 const tail=.16+.14*ease
 return (a+(b-a)*w)*(1-tail)+tail*Math.exp(-t/tau)
}

const motion=new WeakMap()
// Keep only particle coordinates in material space across remeshing.
// A new contour's vertex indices never refer to the previous pose.
export function linkSheets(old,field,sheets){
 const prev=motion.get(old)
 if(!prev||field.grip||field.pose==='point'||prev.side!==field.side||prev.sheets?.length!==sheets.length)return false
 let changed=false
 for(let j=0;j<sheets.length;j++){
  const p=sheets[j],q=prev.sheets[j]
  if(q.angle===p.angle&&!q.outer.previous)continue
  for(const face of ['outer','inner']){
   const next=p[face],prior=q[face],{previous,...base}=prior
   if(previous){
    const lag=remaining(prev.time,3,.64,prev.tau)
    if(lag)for(const key of ['y','z'])base[key]=prior[key].map((v,i)=>v+(previous[key][i]-v)*lag)
   }
   next.previous=base
  }
  changed=true
 }
 return changed
}
// Carry longitudinal shear in digit coordinates. A changing mesh can
// have different vertex counts. Reconstruct the prior slide by station
// and side instead of transporting old indices or world-space vectors.
function shearHistory(g,field,prev,offset,lag){
 const {digit,chart,normal}=g.attributes,{glide,ease}=g.userData.tissue
 const sums=new Float32Array(5*2*13),mass=sums.slice()
 const frames=field.digits.map(f=>f.frames)
 const visit=fn=>{
  for(let i=0;i<ease.length;i++){
   const d=chart.getW(i),w=digit.getW(i)
   if(d<0||w<.65)continue
   const s=-digit.getY(i)/w
   if(s<0||s>=110)continue
   const t=3*i,b=13*(2*d+(digit.getZ(i)>0?1:0))+Math.floor(s/10),r=s/10%1
   const v=frames[d][s<(d?62:86)?0:1].dir
   fn(i,t,v,b,r,s,w)
  }
 }
 visit((i,t,v,b,r)=>{
  const u=glide[t]*v.x+glide[t+1]*v.y+glide[t+2]*v.z
  sums[b]+=u*(1-r);sums[b+1]+=u*r
  mass[b]+=1-r;mass[b+1]+=r
 })
 for(let i=0;i<sums.length;i++)sums[i]/=Math.max(1,mass[i])
 if(prev&&lag)visit((i,t,v,b,r,s,w)=>{
  const a=(prev[b]-sums[b])*(1-r)+(prev[b+1]-sums[b+1])*r
  const slip=Math.max(-.145,Math.min(.145,a*ease[i]))*Math.min(1,s/20,(110-s)/20)*(w-.65)/.35
  if(Math.abs(slip)<.0001)return
  const n=normal.array,dot=v.x*n[t]+v.y*n[t+1]+v.z*n[t+2]
  offset[t]+=slip*(v.x-dot*n[t])
  offset[t+1]+=slip*(v.y-dot*n[t+1])
  offset[t+2]+=slip*(v.z-dot*n[t+2])
 })
 return sums
}
export function bindMotion(g,field,sheets,lag,previous){
 const {side,pose,grip}=field,{position,normal}=g.attributes
 const data={side,sheets:grip||pose==='point'?null:sheets,tau:.154*field.profile.anatomy.recovery,time:Infinity}
 motion.set(g,data)
 if(!data.sheets)return
 const offset=lag?normal.array.slice():null
 if(lag)for(let i=0;i<lag.length;i++)for(let j=i*3;j<i*3+3;j++)offset[j]*=lag[i]
 data.shear=shearHistory(g,field,motion.get(previous)?.shear,offset,lag)
 if(!lag)return
 const ids=[]
 for(let i=0;i<lag.length;i++){
  const j=3*i
  if(Math.abs(offset[j])+Math.abs(offset[j+1])+Math.abs(offset[j+2])>.00008)ids.push(i)
 }
 if(!ids.length)return
 const targets=position.array.slice()
 data.time=0
 data.apply=(i,r)=>{
  for(let j=3*i;j<3*i+3;j++)position.array[j]=r?targets[j]+r*offset[j]:targets[j]
 }
 data.ids=ids
}

export function resetMotion(g){
 const data=motion.get(g)
 if(data){data.time=Infinity;data.ids=null;data.apply=null}
}

// Only unloading is delayed. Never let a lagging pad cross the glass.
// Capture the currently displayed shape, including a partial release.
// Stress and optical perfusion remain independent of stored deformation.
export function tapMemory(g,rows){
 const m=motion.get(g)
 if(!m)return null
 const p=g.attributes.position.array,s=g.attributes.strata.array
 const delta=new Float32Array(rows.length*6),target=delta.slice()
 let depth=0,unloading=false
 const capture=buffer=>{
  for(let j=0;j<rows.length;j++){
   const i=rows[j].i
   for(let a=0;a<3;a++){
    buffer[6*j+a]=p[3*i+a]
    buffer[6*j+3+a]=s[4*i+a]
   }
  }
 }
 return {
  before(next){
   unloading=next<depth
   depth=next
   if(unloading)capture(delta)
   resetMotion(g)
  },
  after(){
   if(!unloading)return
   capture(target)
   const ids=[]
   for(let j=0;j<rows.length;j++){
    let size=0
    for(let k=j*6;k<j*6+6;k++){
     delta[k]-=target[k]
     size+=Math.abs(delta[k])
    }
    if(size>0)ids.push(j)
   }
   if(!ids.length)return
   m.time=0;m.ids=ids
   m.apply=(j,r)=>{
    const i=rows[j].i
    for(let a=0;a<3;a++){
     const k=j*6+a
     p[i*3+a]=target[k]+r*delta[k]
     s[i*4+a]=target[k+3]+r*delta[k+3]
    }
   }
   m.index=j=>rows[j].i
   advance(g,0)
  }
 }
}
export function advance(g,dt){
 const m=motion.get(g)
 if(!m?.ids)return false
 const {ease,rest,seconds}=g.userData.tissue
 m.time+=dt
 let moving=false
 for(const j of m.ids){
  const i=m.index?m.index(j):j,k=i*4
  const r=remaining(m.time,rest[k]+rest[k+1]+rest[k+2],ease[i],seconds[i])
  m.apply(j,r)
  if(r>0)moving=true
 }
 advanceBulk(g,moving?m.time:Infinity,remaining)
 if(!moving)resetMotion(g)
 g.attributes.position.needsUpdate=true
 if(m.index)g.attributes.strata.needsUpdate=true
 if(dt>0||!m.index){
  g.computeVertexNormals()
  g.boundsTree?.refit()
 }
 return true
}

