// A reduced quasi-static tendon system. q is normalized hinge travel along
// the measured rotation tracks. A row is tendon excursion per hinge travel
// in cm at template scale. Gains are tuning constants, not measured forces.
const clamp=x=>Math.max(0,Math.min(1,x))
const total=row=>row.reduce((a,b)=>a+b,0)
const relaxed=[.42,.135,.186,.237,.317]
export function recruitment(pose,bends,drive,profile,state){
 const contact=!!state||pose==='point'
 const target=bends??(pose==='curl'?[1,1,1,1,1]:pose==='relax'?relaxed:
  pose==='point'?[.3,0,.45,.52,.61]:state?[.45,.67,.71,.75,.77]:[0,0,0,0,0])
 const fingers=target.map((a,d)=>{
  const deep=drive?.deep?.[d]??1,ext=drive?.extensor?.[d]??0
  if(!Number.isFinite(a)||a<0||a>1||!Number.isFinite(deep)||deep<0||deep>1.4||
     !Number.isFinite(ext)||ext<0||ext>1)throw RangeError('Invalid tendon command')
  const width=profile.girth[d],scale=profile.size/185
  const D=d?[.97,1.12,.78]:[.91,.85],S=d?[.97,.96,0]:[.83,0]
  const I=d?[.94,-.22,-.18]:[.84,.16],E=d?[-.98,-.89,-.73]:[-.9,-.73]
  const rows=[D,S,I,E],n=D.length
  const stiffness=[1.18,1,.85,1.1]
  // Motor units shorten series springs. Deep flexion crosses all hinges.
  // The short flexor ends earlier. The hood opposes the distal flexors.
  const stroke=[(total(D)+.31)*a*deep,(total(S)+.23)*a,(total(I)+.19)*a,
   total(E)*a+ext*2.14]
  const passive=D.map((x,k)=>(.31*1.18*x+.23*S[k]+.19*.85*I[k])*width**.6)
  const q=Array(n).fill(0),force=[0,0,0,0],torque=q.slice()
  const couple=1.65
  let residual=0
  // Minimize joint spring + differential coupling + unilateral tendon
  // energies. A projected step enforces the rotation stops at both ends.
  for(let pass=0;pass<192;pass++){
   for(let j=0;j<4;j++){
    let stretch=stroke[j]
    for(let k=0;k<n;k++)stretch-=rows[j][k]*q[k]
    force[j]=Math.max(0,stretch)*stiffness[j]
   }
   residual=0
   for(let k=0;k<n;k++){
    let t=-passive[k]*q[k]
    for(let j=0;j<4;j++)t+=force[j]*rows[j][k]
    if(k)t+=couple*(q[k-1]-q[k])
    if(k<n-1)t+=couple*(q[k+1]-q[k])
    torque[k]=t
    residual=Math.max(residual,Math.abs(clamp(q[k]+t)-q[k]))
   }
   if(residual<1e-8)break
   for(let k=0;k<n;k++)q[k]=clamp(q[k]+.077*torque[k])
  }
  const effort=clamp(.56*a+.32*force[2]+.22*force[0]+.21*force[3])
  return {travel:q,force,effort,residual,excursionMM:rows.map(row=>10*scale*row.reduce((s,r,k)=>s+r*q[k],0))}
 })
 return {contact,fingers}
}

