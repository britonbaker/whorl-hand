// A palm chart in the same bind coordinates as the native HS91 crease field.
// Images are sampled only inside the palm. No photo texture or finger ridges
// are retained. Paths store a contrast weight and a series of x,y pairs.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const sq=x=>x*x
export function palmMap(p){
 const dx=(p[17][0]-p[5][0])/62,dy=(p[17][1]-p[5][1])/62
 const ux=(p[9][0]-p[0][0]+6*dx)/84,uy=(p[9][1]-p[0][1]+6*dy)/84
 // Correct the transverse slope for the downward step at the little finger.
 const X=dx+.07*ux,Y=dy+.07*uy
 const project=(x,y)=>[p[0][0]+x*X+y*ux,p[0][1]+x*Y+y*uy]
 const cross=X*uy-Y*ux
 const inverse=([x,y])=>[((x-p[0][0])*uy-(y-p[0][1])*ux)/cross,((y-p[0][1])*X-(x-p[0][0])*Y)/cross]
 return {project,inverse}
}
export function insidePalm(x,y){
 return y>5&&y<78-.006*x*x&&x> -Math.min(33,15+y*.54)&&x<Math.min(34,14+y*.49)
}
const W=288,H=336,S=4
const axes=[[1,0],[2,1],[1,1],[1,2],[0,1],[-1,2],[-1,1],[-2,1]].map(([x,y])=>{
 const r=Math.hypot(x,y);return [x/r,y/r]
})
const index=(x,y)=>Math.round(y)*W+Math.round(x)
export function traceFolds(image,points){
 const {data,width,height}=image
 const {project}=palmMap(points)
 const luma=new Float32Array(W*H),gray=luma.slice(),scores=luma.slice(),directions=new Uint8Array(W*H)
 function sample(x,y){
  const i=(y*width+x)*4
  return .27*data[i]+.61*data[i+1]+.12*data[i+2]
 }
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const [u,v]=project((x-W/2)/S,y/S)
  if(u<0||v<0||u>=width-1||v>=height-1)continue
  const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j
  const Y=(1-b)*((1-a)*sample(i,j)+a*sample(i+1,j))+b*((1-a)*sample(i,j+1)+a*sample(i+1,j+1))
  luma[y*W+x]=155*Math.log(30+Y)
 }
 for(let i=W+1;i<gray.length-W-1;i++){
  gray[i]=(4*luma[i]+2*(luma[i-1]+luma[i+1]+luma[i-W]+luma[i+W])+luma[i-W-1]+luma[i-W+1]+luma[i+W-1]+luma[i+W+1])/16
 }
 // Paired shoulders at three scales reject simple lighting gradients and edges.
 const kernels=axes.map(([tx,ty])=>[2.6,4.5,7].map(r=>[index(-ty*r,tx*r),index(tx*2.1,ty*2.1)]))
 const seeds=[]
 for(let y=10;y<H-10;y++)for(let x=10;x<W-10;x++){
  if(!insidePalm((x-W/2)/S,y/S))continue
  const i=y*W+x
  let best=0,dir=0
  for(let d=0;d<8;d++){
   const rows=kernels[d]
   for(let a=0;a<3;a++){
    const n=rows[a][0],t=rows[a][1]
    const c=(2*gray[i]+gray[i-t]+gray[i+t])*.25
    const hi=(2*gray[i+n]+gray[i+n-t]+gray[i+n+t])*.25-c
    const lo=(2*gray[i-n]+gray[i-n-t]+gray[i-n+t])*.25-c
    const score=(.74*Math.min(hi,lo)+.26*Math.max(hi,lo)-.15*Math.abs(hi-lo))*(1-a*.09)
    if(score>best){best=score;dir=d}
   }
  }
  scores[i]=best;directions[i]=dir
  if(best>4.1)seeds.push(i)
 }
 seeds.sort((a,b)=>scores[b]-scores[a])
 const blocked=new Uint8Array(W*H)
 const paths=[]
 for(const seed of seeds){
  if(blocked[seed]||paths.length>=72)continue
  const sx=seed%W,sy=(seed/W)|0,dir=directions[seed]
  const [vx,vy]=axes[dir]
  const normal=index(-2*vy,2*vx)
  if(scores[seed]<Math.max(scores[seed-normal],scores[seed+normal]))continue
  const grow=sign=>{
   let x=sx,y=sy,tx=sign*vx,ty=sign*vy
   const chain=[]
   for(let k=0;k<64;k++){
    let value=0,next
    for(let offset=-2;offset<=2;offset++){
     const u=x+tx*4-ty*offset,v=y+ty*4+tx*offset,i=index(u,v)
     if(blocked[i]||scores[i]<2.45)continue
     const [a,b]=axes[directions[i]],dot=tx*a+ty*b
     if(Math.abs(dot)<.62)continue
     const q=scores[i]*(.4+.6*dot*dot)/(1+.09*offset*offset)
     if(q>value){value=q;next=[u,v,Math.sign(dot)*a,Math.sign(dot)*b,i]}
    }
    if(!next)break
    const [u,v,a,b,i]=next
    const m=.49*tx+.31*a+.2*(u-x)/4,n=.49*ty+.31*b+.2*(v-y)/4,l=Math.hypot(m,n)
    tx=m/l;ty=n/l;x=u;y=v;chain.push([x,y,scores[i]])
    if(k>6&&Math.hypot(x-sx,y-sy)<5)break
   }
   return chain
  }
  const path=[...grow(-1).reverse(),[sx,sy,scores[seed]],...grow(1)]
  if(path.length<6)continue
  const avg=path.reduce((s,a)=>s+a[2],0)/path.length
  if(avg<3.3||avg<5&&path.length<9)continue
  const packed=[Math.round(100*clamp((avg-1)/13,.23,1))/100]
  path.forEach(([x,y],i)=>{
   const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)]
   if(i%2===0||i===path.length-1)packed.push(Math.round(((2*x+a[0]+b[0])*.25-W/2)*10/S)/10,Math.round((2*y+a[1]+b[1])*2.5/S)/10)
   for(let j=-6;j<=6;j++)for(let k=-6;k<=6;k++)if(j*j+k*k<=36)blocked[index(x+j,y+k)]=1
  })
  paths.push(packed)
 }
 return paths
}

// Build a continuous relief map, with soft shoulders around each groove.
// Strong observations replace nearby sections of the anatomical prior.
export function reliefMap(profile,N=512,side=0){
 const radius=clamp((185/profile.size)*Math.sqrt(profile.depth),.81,1.27)
 const scale=N/100,found=new Float32Array(N*N),prior=found.slice()
 const px=x=>scale*(x+50),py=y=>scale*(y+10)
 function stamp(dst,x,y,w,h){
  const f=1/(w*w),r=2.6*w
  for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(N-1,y+r);j++)
   for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(N-1,x+r);i++){
    const d=(sq(i-x)+sq(j-y))*f
    const n=j*N+i
    dst[n]=Math.max(dst[n],h*(.68*Math.exp(-d)+.32*Math.exp(-d*.24)))
   }
 }
 function trace(dst,path,width,phase=null){
  const n=path.length-2
  for(let i=1;i<n;i+=2){
   const a=path[i],b=path[i+1],u=path[i+2]-a,v=path[i+3]-b
   const steps=Math.max(1,Math.ceil(Math.hypot(u,v)*scale*1.65))
   for(let k=0;k<=steps;k++){
    const t=k/steps,p=(i-1+t*2)/(n-1)
    const w=Math.min(1,Math.sin(p*Math.PI)*3)**.62
    const x=px(a+t*u),y=py(b+t*v)
    // Preserve observed paths. Only estimated folds taper unevenly,
    // divide into branches and change depth along their material length.
    let depth=1,span=1
    if(phase!==null){
     const roll=Math.sin(13*p+phase)+.58*Math.sin(29*p-.7*phase)+.29*Math.cos(63*p+phase)
     const gap=Math.exp(-sq((p-.48-.22*Math.sin(phase))/.071))
     depth=clamp(.99+.16*roll-.32*gap,.46,1.1)
     span=1.02+.13*roll-.18*gap
    }
    stamp(dst,x,y,width*radius*scale*(.65+.35*w)*span,w*path[0]*depth)

   }
  }
 }
 for(const line of profile.lines||[])trace(found,line,.157+.169*line[0])
 // At full trace weight the displacement contains only accepted paths.
 // This also makes erasing a path remove the underlying groove.
 const mix=profile.traceMix??1,out=new Uint8Array(N*N)
 const traced=!!profile.lines?.length
 if(traced&&mix===1){
  for(let j=0;j<out.length;j++)out[j]=Math.round(255*Math.min(1,found[j]))
  return out
 }
 const shape=(profile.width/profile.palm-1),thumb=(profile.digits[0]-1)
 const hand=profile.scanShape
 const flare=clamp((hand?.mound??0)*.32-(hand?.roots?.[0]?.[0]??0)*.095,-2.6,4.8)
 const height=clamp((hand?.roots?.[0]?.[1]??0)*.26,-4,3)
 const drift=shape*7+thumb*4+(profile.wrist-1)*4-.58*flare
 const arch=clamp(((hand?.bands?.[2]??1)-1)*21+shape*3,-2.2,2.2)
 const bias=side?.72:-.58
 function arc(power,width,A,B,C,D,n=56){
  const line=[power]
  for(let j=0;j<=n;j++){
   const t=j/n,r=1-t
   for(let i=0;i<2;i++)line.push(r*r*r*A[i]+3*r*r*t*B[i]+3*r*t*t*C[i]+t*t*t*D[i])
  }
  // Vary a fold's depth and direction over several scales. Branches
  // share a root and tangent with the parent and taper at the far end.
  const seed=A[0]*.9+D[1]*.24+shape*4+bias*1.71+drift*.21
  const sx=D[0]-A[0],sy=D[1]-A[1],inv=1/Math.max(1,Math.hypot(sx,sy))
  for(let j=0;j<=n;j++){
   const t=j/n,q=Math.sin(Math.PI*t)
   const drift=q*(.77*Math.sin(10*t+seed)+.44*Math.sin(21*t-seed)+.13*Math.cos(57*t+seed))
   line[2*j+1]-=drift*sy*inv;line[2*j+2]+=drift*sx*inv
  }
  trace(prior,line,width,seed)
  if(power>.5)for(let j=0;j<9;j++){
   const start=3+Math.floor(j*4.58+1.5*Math.sin(seed+j*4.93)),fork=[power*(.23+.30*Math.cos(j+seed)**2)]
   const direction=Math.sin(j*17+seed)>0?1:-1
   const reach=Math.min(n-start,6+Math.floor(10*Math.abs(Math.sin(j*3+seed))))
   for(let k=0;k<=reach;k++){
    const m=start+k,t=k/reach
    const split=direction*(.21+Math.pow(t,1.6)*(2.65+4.6*Math.sin(seed+j)**2))+.31*Math.sin(6*t+seed)
    fork.push(line[2*m+1]-split*sy*inv,line[2*m+2]+split*sx*inv)
   }
   trace(prior,fork,.179+.031*Math.sin(seed+j),seed+j)
  }
  return line
 }
 // The transverse pair follows the pad arc and the thumb crease
 // departs from the web and turns around the base of the thumb.
 arc(.79,.355,[-17+bias,77+arch],[-6,66+arch],[17,58+bias],[42,67+arch])
 arc(.77,.35,[-35-flare,62+height],[-18,52+drift],[3,55+drift],[31,32+bias])
 arc(.78,.38,[-34-flare,62+height],[-12+drift,55+height],[1+drift,28],[-20,4])
 arc(.37,.206,[-17,72],[-5,73+arch],[-5,65],[10,64])
 arc(.39,.21,[-15,54],[-1,44],[6,46],[20,39+bias])
 arc(.37,.18,[-11,49],[-9,34],[-6,27],[-17,18])
 arc(.38,.22,[8,63],[23,60],[30,60],[40,63+arch])
 arc(.32,.23,[-9,8],[1,31],[-2,47],[-1,77])
 arc(.31,.24,[-20,70],[-9,63],[-4,63],[5,65])
 arc(.35,.19,[14,60],[19,68],[24,65],[27,74])
 arc(.35,.24,[-17,57],[-5,47],[-4,30],[-9,26])
 arc(.28,.25,[-26,11],[-6,25],[0,43],[13,63])
 arc(.34,.25,[-20,9],[-12,16],[-8,21],[-4,35])
 arc(.32,.24,[-34,58],[-20,53],[-11,59],[4,51])
 arc(.32,.21,[24,41],[26,39],[30,34],[34,33])
 arc(.25,.23,[28,15],[14,23],[6,43],[18,64])
 arc(.33,.24,[-25,71],[-14,68],[-9,68],[7,63])
 // Short, oblique secondary compression marks span the heel and pads.
 for(let i=0;i<24;i++){
  const seed=i*2.39996+bias
  const u=13*Math.sin(seed)+15*Math.cos(seed*.37)
  const v=37+28*Math.sin(seed*.7)
  const a=4.5+2.4*Math.cos(seed*.83),b=5*Math.sin(seed*2+.44)
  arc(.19+.12*Math.sin(seed)**2,.157,[u-a,v-b],[u-1,v-.3*b],[u+3,v+.6*b+1],[u+a,v+b],18)
 }
 for(let j=0;j<out.length;j++){
  const h=traced?prior[j]*(1-mix)+found[j]*mix:prior[j]
  out[j]=Math.round(255*Math.min(1,h))
 }
 return out
}

// Search both sides of the wrist at several cross sections. Require a
// repeatable transition and fall back to the fitted default on poor contrast.
export function measureWrist({data,width,height},{p,span}){
 const dx=(p[17][0]-p[5][0]),dy=p[17][1]-p[5][1],r=Math.hypot(dx,dy)
 const across=[dx/r,dy/r],along=[(p[0][0]-p[12][0])/span,(p[0][1]-p[12][1])/span]
 const sample=(x,y)=>{
  const a=Math.round(p[0][0]+(x*across[0]+y*along[0])*span/185)
  const b=Math.round(p[0][1]+(x*across[1]+y*along[1])*span/185)
  if(a<0||b<0||a>=width||b>=height)return null
  const i=(b*width+a)*4
  return [data[i],data[i+1],data[i+2]]
 }
 const values=[]
 for(const y of [0,2,4,6,8,10,12]){
  const distances=[]
  for(const sign of [-1,1]){
   let best=34,pos
   for(let x=16;x<39;x+=.5){
    const a=sample(sign*(x-1.3),y),b=sample(sign*(x+1.3),y)
    if(!a||!b)continue
    const score=Math.hypot(...a.map((v,k)=>v-b[k]))
    if(score>best){pos=x;best=score}
   }
   if(pos)distances.push(pos)
  }
  if(distances.length===2)values.push(distances[0]+distances[1])
 }
 if(values.length<4)return 1
 values.sort((a,b)=>a-b)
 const m=values[values.length>>1]
 if(values.filter(v=>Math.abs(v-m)<3).length<4)return 1
 const ratio=clamp(m/54,.86,1.15)
 return Math.round((1+(ratio-1)*.83)*100)/100
}
// Search along the flexion axis at each interphalangeal joint. Score
// transverse valleys over the width of the pad. A ring edge or a dark
// background fails the paired-shoulder test on most of the rays.
export function jointLines(image,{p,span},side){
 const {data,width,height}=image
 const mm=span/185
 function luma(x,y){
  const i=(Math.round(y)*width+Math.round(x))*4
  if(x<1||y<1||x>=width-1||y>=height-1)return NaN
  return 150*Math.log(32+.27*data[i]+.61*data[i+1]+.12*data[i+2])
 }
 return [null,3,6,7,10,11,14,15,18,19].map((k,index)=>{
  if(!k)return null
  const a=p[k-1],b=p[k+1],c=p[k],l=Math.hypot(b[0]-a[0],b[1]-a[1])
  if(l<mm*12)return null
  const s=side==='left'?1:-1
  const tx=(b[0]-a[0])/l,ty=(b[1]-a[1])/l
  function map(x,y){return [c[0]+mm*(tx*y-ty*x*s),c[1]+mm*(ty*y+tx*x*s)]}
  let best=3.9,choice=null
  for(let slope=-.3;slope<=.301;slope+=.075)for(let at=-5;at<=5;at+=.4){
   let sum=0,n=0
   for(let i=-5;i<=5;i++){
    const x=i*(index>7?.8:.97)
    const [u,v]=map(x,at+slope*x+.012*x*x)
    const mid=luma(u,v)
    const hi=luma(u+tx*1.35*mm,v+ty*1.35*mm)-mid
    const lo=luma(u-tx*1.35*mm,v-ty*1.35*mm)-mid
    const evidence=Math.min(hi,lo)*.8+Math.max(hi,lo)*.2
    if(evidence>2.3)n++
    sum+=clamp(evidence,-3,17)
   }
   const score=sum/11-.16*Math.abs(at)
   if(n<7||score<=best)continue
   best=score
   const params=[clamp(at*1.45,-6,6),slope,clamp(score/12,.28,1)].map(v=>Math.round(v*1000)/1000)
   choice={params,points:[-5,0,5].map(x=>map(x,at+slope*x+.012*x*x))}
  }
  return choice
 })
}