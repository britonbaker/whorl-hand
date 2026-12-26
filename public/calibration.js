import {layout} from './field-rig.js'
const clamp=(v,l,h)=>Math.min(h,Math.max(l,v))
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
function solve(A,b){
 const rows=A.map((r,i)=>[...r,b[i]])
 for(let j=0;j<b.length;j++){
  let pivot=j
  for(let i=j+1;i<b.length;i++)if(Math.abs(rows[i][j])>Math.abs(rows[pivot][j]))pivot=i
  ;[rows[pivot],rows[j]]=[rows[j],rows[pivot]]
  const row=rows[j],d=row[j]
  if(Math.abs(d)<1e-9)throw Error('Move the corners farther apart.')
  for(let k=j;k<=b.length;k++)row[k]/=d
  for(let i=0;i<b.length;i++)if(i!==j){
   const m=rows[i][j]
   for(let k=j;k<=b.length;k++)rows[i][k]-=row[k]*m
  }
 }
 return rows.map(r=>r.at(-1))
}
// Planar rectification using the four virtual sharp corners on the back.
export function plane(corners,device,side){
 const flip=side==='left'?1:-1,w=device.w/2,h=device.h/2
 for(let i=0;i<4;i++){
  const a=corners[i],b=corners[(i+1)%4],c=corners[(i+2)%4]
  const cross=((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]))
  if(cross<.46*dist(a,b)*dist(b,c)||cross<24)throw Error('Check the corners. Start at the top left and go clockwise.')
 }
 const aspect=(dist(corners[1],corners[2])+dist(corners[0],corners[3]))/(dist(corners[0],corners[1])+dist(corners[2],corners[3]))
 if(aspect<1.23||aspect>3.3)throw Error('Use a more direct view of an upright phone.')
 const box=[[flip*w,h],[-flip*w,h],[-flip*w,-h],[flip*w,-h]]
 function map(src,dst){
  const A=[],b=[]
  src.forEach(([x,y],i)=>{
   const [u,v]=dst[i]
   A.push([x,y,1,0,0,0,-x*u,-y*u],[0,0,0,x,y,1,-x*v,-y*v])
   b.push(u,v)
  })
  const m=solve(A,b)
  return ([x,y])=>{
   const d=x*m[6]+y*m[7]+1
   return [(x*m[0]+y*m[1]+m[2])/d,(x*m[3]+y*m[4]+m[5])/d]
  }
 }
 return {project:map(box,corners),rectify:map(corners,box)}
}
// Index through little nail centres, and the section where palm meets wrist.
export function anchors(hand,rest){
 const groups=Array.from({length:5},()=>[0,0,0])
 for(let i=0;i<hand.length/4;i++){
  const j=16*i,d=rest[j+11]
  let k=-1
  if(d>0&&rest[j+15]>.5&&Math.abs(rest[j+8]-.5)<.28&&Math.abs(rest[j+9]-.47)<.25)k=d-1
  if(d<0&&rest[j+3]<.05&&Math.abs(rest[j+14])<2.5)k=4
  if(k<0)continue
  const a=groups[k]
  a[0]+=hand[4*i];a[1]+=hand[4*i+1];a[2]++
 }
 return groups.map(([x,y,n])=>[x/n,y/n])
}
const bounds=[[-32,21],[-3.8,1.25],[-.109,.109],[-.18,.18],...Array.from({length:4},()=>[-.117,.117]),[-.065,.49]]
export function unpack(x){
 const [height,inset,angle,wrist,...fan]=x.slice(0,8).map((v,i)=>clamp(v,...bounds[i]))
 // Adjacent pads cannot close independently beyond the available spacing.
 for(let n=0;n<10;n++)for(let i=0;i<3;i++){
  const diff=fan[i+1]-fan[i]
  if(diff>.012){fan[i]+=(diff-.012)/2;fan[i+1]-=(diff-.012)/2}
 }
 return {height,inset,angle,wrist,fan,roll:clamp(x[8]??0,...bounds[8])}
}
export function readFit(fit){
 if(!fit)return null
 const x=[fit.height,fit.inset,fit.angle,fit.wrist,...fit.fan,fit.roll??0]
 if(x.length!==9||x.some((v,i)=>!Number.isFinite(v)||v<bounds[i][0]||v>bounds[i][1]))throw Error('Invalid grip fit')
 // Preserve a previously fitted scene exactly. Reject non-physical fan
 // spacing outside solver tolerance instead of accumulating projection drift.
 for(let i=4;i<7;i++)if(x[i+1]-x[i]>.026)throw Error('Invalid finger spacing')
 return {height:x[0],inset:x[1],angle:x[2],wrist:x[3],fan:x.slice(4,8),roll:x[8]}
}
// Bounded damped least squares. Re-run the actual contact solve for each
// Jacobian column so each estimate includes the raised camera and rail.
export function matchGrip(data,state,side,observations){
 const profile=state.profiles[side]
 const config={...state,grip:'reach',side}
 const marks=observations.map((p,i)=>p&&[i,p]).filter(Boolean)
 if(marks.filter(([i])=>i<4).length<2)throw Error('Mark at least two visible nails.')
 if(marks.some(([i,[x,y]])=>!Number.isFinite(x+y)||Math.abs(y)>170||Math.abs(x)>180||i<4&&(Math.abs(y)>92||Math.abs(x)>69)))throw Error('Check the phone corners and nail locations.')
 for(let i=1;i<marks.length;i++)if(marks[i][0]!==4&&marks[i][1][1]>marks[i-1][1][1]-4)throw Error('Check the nail order from index to little finger.')
 const evaluate=x=>{
  const fit=unpack(x)
  // Read the same nail-bed and wrist parameters as the surface generator.
  // No polygonization during the nonlinear solve.
  const {digits,wrist}=layout({...profile,gripFit:fit},side,'reach',null,null,config)
  const positions=digits.slice(1).map(({base,forward,top,root,free,depth})=>{
   const c=base.clone().addScaledVector(forward,root+(free-root)*.47).addScaledVector(top,depth+.25)
   return [c.x,c.y]
  })
  positions.push([wrist.x,wrist.y])
  const residual=marks.flatMap(([i,p])=>positions[i].map((v,k)=>(v-p[k])*(i===4?.56:1)))
  const error=Math.sqrt(marks.reduce((a,[i,p])=>a+dist(p,positions[i])**2,0)/marks.length)
  return {positions,fit,residual,error}
 }
 const scale=[18,2,.06,.14,.085,.085,.085,.085,.23]
 const param=z=>z.map((v,i)=>v*scale[i])
 let z=Array(9).fill(0)
 const first=evaluate(param(z))
 let best=first
 for(let it=0;it<4;it++){
  const base=evaluate(param(z)),r=base.residual
  const cols=z.map((v,k)=>{
   const h=(v>0?-1:1)*.042
   const next=evaluate(param(z.map((w,i)=>k===i?w+h:w)))
   return r.map((u,j)=>(next.residual[j]-u)/h)
  })
  const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0)
  const M=cols.map((c,k)=>cols.map((d,i)=>dot(c,d)+(k===i?2.7:0)))
  const delta=solve(M,cols.map((c,i)=>-dot(c,r)-1.4*z[i]))
  z=z.map((v,k)=>clamp(v+delta[k]*.87,bounds[k][0]/scale[k],bounds[k][1]/scale[k]))
  const next=evaluate(param(z))
  if(next.error<best.error)best=next
  if(best.error<.24)break
 }
 return {...best,before:first.error,original:first.positions}
}
