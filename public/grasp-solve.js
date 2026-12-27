import {Vector3} from 'three'

// Reduced quasi-static grasp. The guide gives the approach and the
// wrist frame. Rotate the chain against the device in local millimetres.
const clamp=(a,b,x)=>Math.max(a,Math.min(b,x))
export function gradient(field,{x,y,z}){
 const h=.16
 return new Vector3(field(x+h,y,z)-field(x-h,y,z),field(x,y+h,z)-field(x,y-h,z),
  field(x,y,z+h)-field(x,y,z-h)).normalize()
}
export function graspSolve(chain,top,field,R,d,motor,state){
 const {nodes}=chain,end=nodes.length-1,tip=nodes[end],start=tip.clone()
 const closing=state.grip==='classic'?state.strength:1
 const load=(state.gripPressure??.65)*closing
 const links=nodes.slice(1).map((b,j)=>b.clone().sub(nodes[j]).normalize())
 const axis=links.map((v,j)=>{
  const h=(j?links[j-1]:v).clone().cross(links[j||1])
  if(h.lengthSq()<.025)return top.clone().cross(v).normalize()
  return h.normalize()
 })
 const swivel=axis[0].clone().cross(links[0]).normalize()
 const pivots=[0,...links.map((_,j)=>j)],axes=[swivel,...axis]
 const q=axes.map(()=>0),stiff=axes.map((_,j)=>[410,265,160,105][j])
 const limits=d?[.148,.218,.26,.235]:[.205,.26,.23]
 // Shared flexor stroke is distributed over compliant joints. Contact
 // at one pad redirects shortening to the less constrained hinges.
 const lever=d?[0,7.4,8,5.8]:[0,7.1,5.4]
 const stroke=load*(.8+motor.effort*1.7)*R
 const samples=[]
 for(let j=1;j<=end;j++)for(const t of [.34,.68,1]){
  const r=j===end?7.12-.46*t:8.15-.44*t
  samples.push({j,t,r:r*R,distal:j===end&&t>=.68})
 }
 let peak=0,normal=new Vector3(),gap=0,extension=0
 for(let step=0;step<25;step++){
  extension=Math.max(0,stroke-q.reduce((s,x,i)=>s+lever[i]*x,0))
  const torque=q.map((v,i)=>-stiff[i]*v+lever[i]*extension*1.65)
  const diag=stiff.map((s,i)=>s+1.65*lever[i]**2)
  peak=0
  for(const {j,t,r,distal} of samples){
   const p=nodes[j-1].clone().lerp(nodes[j],t)
   const separation=field(p.x,p.y,p.z)-r
   const pull=distal?(t===1?1:.42)*closing*(.19+load*(1.05+.69*clamp(0,4,separation))):0
   const reaction=Math.max(0,-separation)*1.85
   if(!pull&&!reaction&&!(distal&&t===1))continue
   const n=gradient(field,p)
   if(distal&&t===1){gap=separation;normal.copy(n)}
   if(distal)peak=Math.max(peak,reaction)
   for(let k=0;k<q.length;k++)if(pivots[k]<j){
    const arm=p.clone().sub(nodes[pivots[k]]).cross(n).dot(axes[k])
    torque[k]+=(reaction-pull)*arm
    diag[k]+=(reaction?1.85:.055)*arm*arm
   }
  }
  if(step===24)break
  for(let k=0;k<q.length;k++){
   const change=clamp(-.038,.038,.28*torque[k]/diag[k])
   const next=clamp(-limits[k],limits[k],q[k]+change),turn=next-q[k]
   const pivot=nodes[pivots[k]]
   for(let a=pivots[k]+1;a<=end;a++)nodes[a].sub(pivot).applyAxisAngle(axes[k],turn).add(pivot)
   top.applyAxisAngle(axes[k],turn)
   for(let a=k+1;a<axes.length;a++)axes[a].applyAxisAngle(axes[k],turn)
   q[k]=next
  }
 }
 motor.effort=clamp(0,1,motor.effort*(.58+.42*closing)+.09*extension+.065*peak)
 motor.contact={angles:q,gapMM:gap,normal:normal.toArray(),reaction:peak,travelMM:start.distanceTo(tip)}
}


// A simultaneous clearance pass over opposing capsule samples. Distribute
// the correction between the two MCP pivots using their rotational leverage.
// A translation of a tip or a stretched phalanx would break the rig.
export function separate(chains,tops,widths,scale,pads,motor,field,passes=14,thumbOnly=false){
 // A free hand needs joint separation too, but has no device field,
 // contact forces or squeeze. Keep the same clearance samples.
 const start=field&&chains.map(c=>c.nodes.at(-1).clone())
 const gap=(field?1.75:1.5)*scale
 const samples=chains.map(({nodes},d)=>{
  const row=[]
  for(let k=0;k<nodes.length-1;k++)for(let i=k?1:4;i<=8;i++){
   const t=i/8,j=k+(d?0:1)
   const radius=(j===0?9.05:j===1?8.57-1.05*t:(7.46-.81*t)*pads)*widths[d]
   const point=nodes[k].clone().lerp(nodes[k+1],t)
   // Reserve extra lateral volume where squeezing flattens the pad.
   const compression=field?clamp(0,1,(radius+2*scale-field(point.x,point.y,point.z))/(3*scale)):0
   row.push({point,radius:radius+.71*scale*compression})
  }
  return row
 })
 const rotate=(i,axis,theta)=>{
  const o=chains[i].nodes[0]
  for(const x of samples[i])x.point.sub(o).applyAxisAngle(axis,theta).add(o)
  for(const p of chains[i].nodes.slice(1))p.sub(o).applyAxisAngle(axis,theta).add(o)
  tops[i].applyAxisAngle(axis,theta)
 }
 for(let pass=0;pass<passes;pass++){
  let moved=false
  for(let i=thumbOnly?0:1;i<(thumbOnly?1:4);i++)for(let j=i+1;j<=4;j++){
   let depth=0,u,v
   for(const a of samples[i])for(const b of samples[j]){
    const excess=a.radius+b.radius+gap-a.point.distanceTo(b.point)
    if(excess>depth){depth=excess;u=a.point;v=b.point}
   }
   if(depth<.008*scale)continue
   const n=u.clone().sub(v).normalize()
   const a=u.clone().sub(chains[i].nodes[0]).cross(n)
   const b=v.clone().sub(chains[j].nodes[0]).cross(n)
   // The thumb settles last. Keep the four seated fingers where they are.
   if(thumbOnly)b.set(0,0,0)
   const lambda=depth/(a.lengthSq()+b.lengthSq()+.01)
   const left=Math.min(.022,lambda*a.length()),right=Math.min(.022,lambda*b.length())
   if(left)rotate(i,a.normalize(),left)
   if(right)rotate(j,b.normalize(),-right)
   moved=true
  }
  if(!moved)break
 }
 if(!field)return
 chains.forEach(({nodes},i)=>{
  const p=nodes.at(-1),c=motor.fingers[i].contact
  c.separationMM=start[i].distanceTo(p)
  c.normal=gradient(field,p).toArray()
  c.gapMM=field(p.x,p.y,p.z)-6.66*widths[i]
  const mid=nodes.at(-2).clone().lerp(p,.68)
  c.reaction=1.85*Math.max(0,-c.gapMM,(7.12-.46*.68)*widths[i]-field(mid.x,mid.y,mid.z))
 })
}
