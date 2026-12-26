import {reference} from './measure-reference.js'
// Capture only distances and relative angles. Never retain source pixels.
const norm=(x,y)=>Math.hypot(x,y)
const cap=(v,a,b)=>Math.max(a,Math.min(b,v))
const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1]
export function outline(ctx,p,span,mirror,side,back){
 const {width:w,height:h}=ctx.canvas,rgba=ctx.getImageData(0,0,w,h).data
 const dx=p[12][0]-p[0][0],dy=p[12][1]-p[0][1]
 const flip=(side==='right')!==back?-1:1
 const local=([x,y])=>[(-dy*(x-p[0][0])+dx*(y-p[0][1]))*flip/span**2,
  (dx*(x-p[0][0])+dy*(y-p[0][1]))/span**2]
 const sample=(x,y)=>{
  const i=Math.round(mirror?w-1-x:x),j=Math.round(y)
  if(i<0||i>=w||j<0||j>=h)return -1
  return 4*(j*w+i)
 }
 // A pair of edges must agree along a short strip. Reject texture inside
 // the hand, clipped lines and sections with inconsistent outer borders.
 function across(a,b,t,band,diameter,palm=false){
  const x=b[0]-a[0],y=b[1]-a[1],length=norm(x,y)
  if(length<3||diameter<9)return null
  const u=y/length,v=-x/length,delta=Math.max(1,diameter*(palm?.013:.037))
  const values=[]
  for(let n=-3;n<=3;n++){
   const s=t+band*n/3,X=a[0]+s*x,Y=a[1]+s*y
   function edge(sign){
    let peak=0,dist=0
    for(let r=Math.max(2,Math.floor(diameter*.21));r<.84*diameter;r++){
     const i=sample(X+sign*u*(r-delta),Y+sign*v*(r-delta))
     const j=sample(X+sign*u*(r+delta),Y+sign*v*(r+delta))
     if(i<0||j<0)continue
     const contrast=Math.hypot(rgba[i]-rgba[j],rgba[i+1]-rgba[j+1],rgba[i+2]-rgba[j+2])
     const score=contrast*Math.exp(-5*(r/diameter-.5)**2)
     if(contrast>29&&score>peak){peak=score;dist=r}
    }
    return dist
   }
   const l=edge(-1),r=edge(1)
   if(l&&r&&Math.abs(l-r)<diameter*.54)values.push((l+r)/span)
  }
  if(values.length<4)return null
  const m=median(values)
  if(m*span/diameter<.62||m*span/diameter>1.39||median(values.map(x=>Math.abs(x-m)))>.065*m)return null
  return +m.toFixed(5)
 }
 // Distances to the radial border of the thumb mound and to the
 // valley between the thumb and index. Measure the valley separately
 // from thumb length so neither is forced to explain the other.
 const ux=-dy*flip/span,uy=dx*flip/span
 function rim(a,b,l,r,x,y,expected){
  const out=[]
  for(let j=-3;j<=3;j++){
   const X=a+j*.006*span*y,Y=b-j*.006*span*x
   let best=0,hit
   for(let d=l;d<r;d+=1/span){
    const i=sample(X+(d-.008)*span*x,Y+(d-.008)*span*y)
    const k=sample(X+(d+.008)*span*x,Y+(d+.008)*span*y)
    if(i<0||k<0)continue
    const gradient=Math.hypot(rgba[k]-rgba[i],rgba[k+1]-rgba[i+1],rgba[k+2]-rgba[i+2])
    const score=gradient/(1+56*(d-expected)**2)
    if(score>best&&gradient>38){hit=d;best=score}
   }
   if(best>26)out.push(hit)
  }
  if(out.length<5)return null
  const m=median(out)
  return median(out.map(x=>Math.abs(x-m)))<.024?m:null
 }
 const mound=[.15,.21,.27].map(t=>rim(p[0][0]+dx*t,p[0][1]+dy*t,.113,.425,-ux,-uy,.243))
 const ax=p[5][0]-p[2][0],ay=p[5][1]-p[2][1],len=Math.max(1,norm(ax,ay))
 const web=rim(p[2][0]+.54*ax,p[2][1]+.54*ay,-.13,.145,ay*flip/len,-ax*flip/len,.028)
 const lengths=[],widths=[],angles=[]
 for(const [d,t] of [4,8,12,16,20].entries()){
  const start=t-(d?3:2),A=local(p[start]),B=local(p[t])
  const size=span*[.101,.089,.093,.084,.073][d]
  const ray=[]
  for(let j=start;j<t;j++)ray.push(norm(p[j][0]-p[j+1][0],p[j][1]-p[j+1][1])/span)
  lengths.push(ray)
  widths.push([across(p[start],p[start+1],d?.67:.28,d?.13:.105,size*1.12),
   across(p[t-2],p[t-1],.56,.18,size),across(p[t-1],p[t],.5,.15,size*.89)])
  angles.push(Math.atan2(B[0]-A[0],B[1]-A[1]))
 }
 const palm=[.43,.65,.84].map((t,i)=>across(p[0],p[9],t,.036,span*[.368,.429,.444][i],true))
 return {widths,lengths,angles,palm,points:p.map(local),mound,web}
}


const mean=a=>a.reduce((sum,x)=>sum+x,0)/a.length
const rounded=x=>+x.toFixed(5)
export const standard=(side,back)=>reference[(side==='right'?2:0)+(back?1:0)]

// Two views give two estimates, not an observation of hidden depth. Use
// consensus where available. Large disagreements retain a neutral section.
export function shapeFit(views,side,profile){
 const inputs=views.filter(v=>v.outline).map(v=>[v.outline,standard(side,v.back)])
 if(!inputs.length)return null
 let used=0
 function ratio(values){
  const valid=values.filter(x=>Number.isFinite(x)&&x>=.64&&x<=1.39)
  if(!valid.length||Math.max(...valid)-Math.min(...valid)>.24)return null
  used++
  return mean(valid)
 }
 const bands=[0,1,2].map(i=>{
  const r=ratio(inputs.map(([v,b])=>v.palm[i]?v.palm[i]/b.palm[i]:null))
  return r?rounded(cap(1+.56*(r/profile.width-1),.93,1.07)):1
 })
 const fan=[],segments=[]
 const taper=[0,1,2,3,4].map(d=>{
  const radii=[0,1,2].map(j=>ratio(inputs.map(([v,b])=>{
   const a=v.widths[d][j]
   return a?a/(b.widths[d][j]??[.121,.107][j]):null
  })))
  const good=radii.filter(Boolean)
  if(good.length)profile.girth[d]=rounded(cap(1+.91*(mean(good)-1),.84,1.16))
  const angles=inputs.map(([v,b])=>v.angles[d]-b.angles[d])
  fan.push(rounded(cap(-mean(angles)*.68,-.145,.145)))
  const relative=inputs.map(([v,b])=>{
   const ratios=v.lengths[d].map((x,j)=>x/b.lengths[d][j])
   const avg=mean(ratios)
   return ratios.map(x=>x/avg)
  })
  segments.push(relative[0].map((_,i)=>rounded(cap(1+.68*(mean(relative.map(r=>r[i]))-1),.86,1.14))))
  return radii.map(r=>r?rounded(cap(1+.88*(r/profile.girth[d]-1),.88,1.12)):1)
 })
 return {bands,segments,taper,fan,used}
}

// Reproject the measured changes into the neutral rig's coordinate
// system. Each view has its own detector offset, magnification and roll.
// Use the same wrist and middle tip registration as the review slider.
export function register(profile,views,side,layout){
 const rows=views.filter(v=>v.outline?.points).map(v=>[v.outline,standard(side,v.back),((side==='right')!==v.back)?-1:1,v.back])
 if(!rows.length)return
 const scan=profile.scanShape
 const rig=p=>layout({depth:1,wrist:1,trim:0,size:185,anatomy:{},...p},'left','palm').chains
 const baseline=rig({digits:[1,1,1,1,1],girth:[1,1,1,1,1],width:1,palm:1})
 function target(d,index,k){
  const p=baseline[d].nodes.at(k)
  const delta=rows.map(([a,b,sign,back])=>{
   const dx=a.points[index][0]-b.points[index][0],dy=a.points[index][1]-b.points[index][1]
   const angle=b.heading*sign,c=Math.cos(angle),s=Math.sin(angle)
   const mm=b.span*(1-p.z*(back?-1:1)/670)/2.98
   return [(dx*c+dy*s)*mm,(-dx*s+dy*c)*mm]
  })
  return [p.x+mean(delta.map(a=>a[0])),p.y+mean(delta.map(a=>a[1]))]
 }
 const delta=fn=>{
  const good=rows.map(([a,b])=>fn(a,b)).filter(Number.isFinite)
  return good.length&&Math.max(...good)-Math.min(...good)<.105?mean(good)*178:0
 }
 const changes=[0,1,2].map(i=>delta((a,b)=>a.mound[i]!=null&&b.mound[i]!=null?a.mound[i]-b.mound[i]:null))
 // Use the change of heading at the IP joint relative to the same
 // detector on the unloaded thumb. Keep out-of-plane twist separate.
 const turn=(p,start=2)=>{
  const [a,b,c]=p.slice(start,start+3)
  const x=b[0]-a[0],y=b[1]-a[1],u=c[0]-b[0],v=c[1]-b[1]
  return Math.atan2(x*v-y*u,x*u+y*v)
 }
 scan.thumbBend=rounded(cap(.68*mean(rows.map(([a,b])=>turn(a.points)-turn(b.points))),-.15,.21))
 // Resolve small in-plane departures from a straight ray after
 // removing the reference detector bias. Opposing views must agree.
 scan.deviation=[5,9,13,17].map(base=>[base,base+1].map(j=>{
  const values=rows.map(([a,b])=>turn(a.points,j)-turn(b.points,j))
  if(Math.max(...values)-Math.min(...values)>.19)return 0
  return rounded(cap(mean(values)*(values.length>1?.57:.38),-.071,.071))
 }))
 const m=rig(profile)
 scan.roots=m.map((c,d)=>{
  const p=c.nodes[0],[x,y]=target(d,d?d*4+1:2,0)
  return [rounded(cap((x-p.x)*(d?.75:.94),d?-4:-18,d?4:14)),
          rounded(cap((y-p.y)*(d?.54:.91),d?-3:-16,d?3:13))]
 })
 // Most outward travel is already accounted for by moving the thumb
 // root. Only fit the remaining contour error to the pad.
 scan.mound=rounded(cap(median(changes)+.38*scan.roots[0][0],-6,10))
 scan.web=rounded(cap(delta((a,b)=>a.web!=null?a.web-(b.web??.053):null)*.71,-6,6))
 const targets=m.map((_,d)=>target(d,4+4*d,-1))
 for(let iter=0;iter<2;iter++){
  const current=rig(profile)
  for(let d=0;d<5;d++){
   const links=current[d].nodes,p=links[0],q=links.at(-1)
   const dx=targets[d][0]-p.x,dy=targets[d][1]-p.y
   const a=q.x-p.x,b=q.y-p.y
   const turn=Math.atan2(a*dy-b*dx,a*dx+b*dy)
   const limit=d?.195:.36
   scan.fan[d]=rounded(cap(scan.fan[d]+.88*turn,-limit,limit))
   if(d===2)continue
   const ratio=Math.hypot(dx,dy)/Math.max(1,Math.hypot(a,b))
   const wanted=profile.digits[d]*(1+.69*(ratio-1))
   if(wanted<.8||wanted>1.2)profile.limited=true
   profile.digits[d]=rounded(cap(wanted,.8,1.2))
  }
 }
}

export function readShape(value){
 if(value==null)return null
 const list=(v,n,fn)=>{
  if(!Array.isArray(v)||v.length!==n)throw Error('Invalid scan proportions')
  return Array.from(v,fn)
 }
 const number=(v,lo,hi)=>{
  if(!Number.isFinite(v)||v<lo||v>hi)throw Error('Invalid scan measurement')
  return v
 }
 if(!Number.isInteger(value.used))throw Error('Invalid scan count')
 return {bands:list(value.bands,3,x=>number(x,.93,1.07)),
  segments:list(value.segments,5,(row,d)=>list(row,d?3:2,x=>number(x,.86,1.14))),
  taper:list(value.taper,5,row=>list(row,3,x=>number(x,.88,1.12))),
  fan:list(value.fan,5,(x,d)=>number(x,d?-.195:-.36,d?.195:.36)),
  roots:value.roots==null?null:list(value.roots,5,(row,d)=>list(row,2,(x,i)=>number(x,d?(i?-3:-4):(i?-16:-18),d?(i?3:4):(i?13:14)))),
  ...(value.edge==null?{}:{edge:list(value.edge,3,x=>number(x,-9,9))}),
  deviation:value.deviation==null?null:list(value.deviation,4,row=>list(row,2,x=>number(x,-.071,.071))),
  ...(value.roll==null?{}:{roll:list(value.roll,4,x=>number(x,-.35,.35))}),
  thumbBend:number(value.thumbBend??0,-.15,.21),web:number(value.web??0,-6,6),mound:number(value.mound??0,-6,10),used:number(value.used,0,18)}
}
