import {padShape as whorlShape,chartAt as whorlChart} from './whorl-pads.js'
import {tipShape} from './plate.js'
import {DataTexture,RedFormat,LinearFilter,LinearMipmapLinearFilter,Vector3} from 'three'
import {sweep,union,unit,ramp} from './volume.js'

// Material atlas, not a bitmap of a person's print. Each chart contains a
// straightened distal pad, its flanks, cap and part of the adjoining shaft.
// A pose moves the tissue with its print. Only a change of fit regrows it.
const W=113,H=129,N=W*H,K=5,TW=(W-1)*K,TH=(H-1)*K,TAU=2*Math.PI
const span=4.66,limit=1.51
export function padShape(b,profile){
 if(profile.print)return {...whorlShape(b,profile),whorl:true}
 const {R,len,d}=b,pads=profile.anatomy.pads
 const shaft=b.frames.at(-2).length,{cap,end,h,roll,width}=tipShape(d,R,len,pads)
 const start=.78*shaft,total=start+end+limit*cap
 return {d,R,len,cap,end,h,roll,width,start,total,shaft,pads,knuckle:Math.sqrt(profile.anatomy.knuckles)}
}
export function chartAt(a,i,p,x,z,s,w){
 if(p.whorl)return whorlChart(a,i,p,x,z,s,w)
 // x,z are dimensionless local coordinates. Put the cap pole at the
 // actual centre of the terminal sweep instead of the joint endpoint.
 const t=s<113?(s-113)*p.shaft/51:(s-113)*p.len/31
 const side=x*p.R/1.56-p.roll*ramp(0,p.end,t),front=-z*p.R/1.56-p.h*ramp(0,p.end,t)
 const theta=Math.atan2(side,front),rad=Math.sqrt(side*side+front*front)
 const beta=Math.atan2(Math.max(0,t-p.end),rad)
 const v=(p.start+Math.min(t,p.end)+beta*p.cap)/p.total
 a[i]=unit(theta/span+.5);a[i+1]=unit(v)
 a[i+2]=w*ramp(.012,.18,v)*(1-ramp(1.79,2.26,Math.abs(theta)))*(1-ramp(1.21,1.5,beta))
}

// Ray-intersect the same elliptical primitives as the distal SDF in an
// unflexed frame. The grid contracts on the dome. Measure both metric
// axes and shear in 3D rather than treating UV distance as millimetres.
function chart(p){
 const {R,shaft,cap,end,start,total,len,pads,knuckle}=p
 const v=(y,z=0)=>new Vector3(0,y,z)
 const m=v(-.41*shaft),base=v(0),b=new Vector3(.24*p.roll,.638*len,.94*R),c=new Vector3(p.roll,end,p.h),axis=new Vector3(1,0,0)
 const a0=sweep(v(-shaft),m,(p.d?8.61*knuckle*knuckle:9.56)*R,7.72*R,0,axis,.975)
 const a1=sweep(m,base,7.72*R,7.56*R*knuckle,1.8*R)
 const a2=sweep(base,b,7.46*R,6.91*R*pads,2.23*R,axis,1.043)
 const a3=sweep(b,c,6.94*R*pads,cap,1.6*R,axis,p.width)
 const xyz=new Float32Array(N*3)
 for(let j=0;j<H;j++){
  const t=total*j/(H-1)-start,u=Math.min(t,end),ang=(t-u)/cap
  const z0=p.h*ramp(0,end,t),x0=p.roll*ramp(0,end,t)
  for(let i=0;i<W;i++){
   const angle=(i/(W-1)-.5)*span,x=Math.sin(angle)*Math.cos(ang),y=Math.sin(ang),z=Math.cos(angle)*Math.cos(ang)
   let r=7*R
   for(let k=0;k<4;k++){
    const A=x0+r*x,B=u+r*y,C=z0+r*z
    let f=union(a0.distance(A,B,C),a1.distance(A,B,C),a1.join)
    f=union(f,a2.distance(A,B,C),a2.join)
    r-=union(f,a3.distance(A,B,C),a3.join)
   }
   const k=3*(i+j*W)
   xyz[k]=x0+r*x;xyz[k+1]=u+r*y;xyz[k+2]=z0+r*z
  }
 }
 return xyz
}
function metric(P,i,dx,dy){
 const k=3*i
 const x=(P[k+dx[1]]-P[k+dx[0]])*dx[2],y=(P[k+dx[1]+1]-P[k+dx[0]+1])*dx[2],z=(P[k+dx[1]+2]-P[k+dx[0]+2])*dx[2]
 const a=(P[k+dy[1]]-P[k+dy[0]])*dy[2],b=(P[k+dy[1]+1]-P[k+dy[0]+1])*dy[2],c=(P[k+dy[1]+2]-P[k+dy[0]+2])*dy[2]
 const u=Math.sqrt(x*x+y*y+z*z),h=(a*x+b*y+c*z)/u
 return [u,h,Math.sqrt(Math.max(.00001,a*a+b*b+c*c-h*h))]
}
const left=[0,3,1],right=[-3,0,1],middle=[-3,3,.5]
const lower=[0,3*W,1],upper=[-3*W,0,1],center=[-3*W,3*W,.5]
const blank=()=>new Float32Array(N)
const wave=Uint8Array.from({length:4096},(_,i)=>{
 const h=Math.cos(TAU*i/4096)
 return Math.round(128+119*h-8*Math.cos(TAU*i/2048)-5*Math.cos(TAU*i*3/4096))
})
// Sample sweat openings on ridge summits after phase relaxation. Use the
// surface metric for both exclusion radii and the small annular lip. Keep
// centres off the chart pole where one pixel spans almost no arc length.
function sweat(pixels,dx,dy,shear,id,openings){
 let seed=132847+id*174517,pores=0
 const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const occupied=new Uint8Array(pixels.length)
 for(let j=0;j<35400;j++){
  const x=5+Math.floor(next()*(TW-10)),y=5+Math.floor(next()*(TH-10)),o=x+y*TW
  if(occupied[o]||pixels[o]<234)continue
  const k=Math.floor(y/K)*W+Math.floor(x/K)
  const u=dx[k]/K,v=dy[k]/K,h=shear[k]/K
  if(u<.032||v<.032)continue
  const spacing=.32+next()*.24,diam=.087+next()*.06
  const rad=Math.min(17,Math.ceil(spacing/Math.min(u,v)*(1+Math.abs(h/v))))
  const depth=46+next()*64
  for(let b=-rad;b<=rad;b++)for(let a=-rad;a<=rad;a++){
   if(x+a<0||x+a>=TW||y+b<0||y+b>=TH)continue
   const r2=(a*u+b*h)**2+(b*v)**2
   if(r2>spacing*spacing)continue
   const i=o+b*TW+a
   occupied[i]=1
   const d=r2/(diam*diam)
   if(d>1.14)continue
   if(d<.5)openings[i]=Math.round(255*(depth/110)*Math.exp(-8*d))
   const delta=18*Math.exp(-4*d)-depth*Math.exp(-13*d)
   pixels[i]=Math.max(0,Math.min(255,Math.round(pixels[i]+delta)))
  }
  pores++
 }
 return pores
}
const cache=new Map()
function solve(p,id,slope){
 const P=chart(p),a=blank(),b=blank(),fx=blank(),fy=blank(),dx=blank(),dy=blank(),shear=blank()
 const pitch=[.466,.44,.451,.424,.406,.457,.445,.437,.432,.411][id]
 const whorl=[0,3,7].includes(id),arch=[4,8].includes(id),hand=id<5?1:-1
 const skew=Math.sin(id*27.9+.8),cx=(skew*.94+hand*.62)*p.R,cy=p.len*(.59+.063*skew)
 let seed=53917+id*373891
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const k=i+j*W,[u,h,v]=metric(P,k,i===0?left:i===W-1?right:middle,j===0?lower:j===H-1?upper:center)
  dx[k]=u;dy[k]=v;shear[k]=h
  const x=span*(i/(W-1)-.5)*7*p.R,t=p.total*j/(H-1)-p.start
  const X=(x-cx)/p.R,Y=(t-cy)/p.R
  // Half-index core / delta pairs determine the unoriented tangent line.
  let angle=0
  if(arch)angle=-.59*Math.sin(X*.255)*Math.exp(-Y*Y*.009)
  else{
   const pair=sign=>Math.atan2(Y,X-sign*(whorl?1.14:0))-Math.atan2(Y+5.4,X-sign*5.35)
   angle=.5*(whorl?pair(1)+pair(-1):pair(id===1?-hand:hand))
  }
  const onPad=ramp(-.33*p.len,.33*p.len,t)*(1-ramp(p.end,p.end+p.cap*1.25,t))
  let turn=.072*Math.sin(t*.29+id)+.10*hand+.055*skew
  turn+=.026*Math.sin(.91*x+.37*t+id)+.037*Math.sin(.44*x-.83*t)
  turn+=slope*(1-onPad)
  // Blend in doubled angles to avoid a seam at the branch cut.
  const w=onPad*(1-ramp(7,15,Math.abs(X)))
  angle=.5*Math.atan2(w*Math.sin(2*angle),1-w+w*Math.cos(2*angle))+turn
  const f=TAU/pitch*(1+.015*Math.sin(.45*t+.4*x))
  fx[k]=-Math.sin(angle)*f*u;fy[k]=(Math.cos(angle)*v-Math.sin(angle)*h)*f
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  const noise=seed*(TAU/4294967296)
  a[k]=Math.cos(noise);b[k]=Math.sin(noise)
 }
 // Parallel transport complex phase through the measured metric. Conjugate
 // across sign reversals of the line field. Independent stripes then meet
 // through phase relaxation, with endings where phase cannot line up.
 const cos=new Float32Array(N*4),sin=cos.slice(),sign=new Int8Array(N*4)
 for(let k=0;k<N;k++)for(let e=0;e<4;e++){
  const l=k+[1,-1,W,-W][e]
  if(l<0||l>=N||e===0&&k%W===W-1||e===1&&k%W===0)continue
  const flip=fx[k]*fx[l]+fy[k]*fy[l]<0?-1:1,f=e<2?fx:fy
  const step=(e%2?1:-1)*.5*(f[k]+flip*f[l])
  cos[4*k+e]=Math.cos(step);sin[4*k+e]=Math.sin(step);sign[4*k+e]=flip
 }
 const offsets=[1,-1,W,-W]
 for(let n=0;n<69;n++)for(let r=0;r<N;r++){
  const k=n%2?r:N-r-1
  let c=a[k]*.18,s=b[k]*.18
  for(let e=0;e<4;e++){
   const q=4*k+e,F=sign[q]
   if(!F)continue
   const l=k+offsets[e],A=a[l],B=F*b[l]
   c+=A*cos[q]-B*sin[q];s+=A*sin[q]+B*cos[q]
  }
  const f=1/Math.sqrt(c*c+s*s+1e-10)
  a[k]=c*f;b[k]=s*f
 }
 // Unwrap locally around each cell's predicted frequency. Evaluate at
 // subcell resolution so texture density never determines physical pitch.
 const pixels=new Uint8Array(TW*TH),values=[]
 let hash=2166136261
 for(let y=0;y<H-1;y++)for(let x=0;x<W-1;x++){
  const k=y*W+x,phi=Math.atan2(b[k],a[k])
  function unwrap(l,F){
   const dir=fx[k]*fx[l]+fy[k]*fy[l]<0?-1:1
   const phase=dir*Math.atan2(b[l],a[l])-phi
   return phase+TAU*Math.round((F-phase)/TAU)
  }
  const U=unwrap(k+1,fx[k]),V=unwrap(k+W,fy[k])
  const C=unwrap(k+W+1,U+V)-U-V
  if(x>W*.23&&x<W*.77&&y>H*.27&&y<H*.88){
   const h=U/dx[k],j=(V-h*shear[k])/dy[k]
   values.push(TAU/Math.hypot(h,j))
  }
  for(let j=0;j<K;j++){
   const v=(j+.5)/K,o=(y*K+j)*TW+x*K
   const base=phi+v*V,step=U+v*C
   for(let i=0;i<K;i++){
    const value=wave[Math.floor((base+step*(i+.5)/K)*4096/TAU)&4095]
    pixels[o+i]=value
   }

  }
 }
 const openings=new Uint8Array(TW*TH)
 const pores=sweat(pixels,dx,dy,shear,id,openings)
 for(const value of pixels)hash=Math.imul(hash^value,16777619)
 values.sort((a,b)=>a-b)
 const percentile=f=>+values[Math.floor(f*values.length)].toFixed(4)
 return {pixels,openings,info:{digit:p.d,side:id<5?'left':'right',family:arch?'arch':whorl?'whorl':'loop',
  pitch,pores,p10:percentile(.1),median:percentile(.5),p90:percentile(.9),signature:(hash>>>0).toString(16)}}
}
export function atlas(resolution=1){
 // Keep the exporter’s single-channel height field. The companion
 // texture identifies the openings in those very same ridges.
 const make=()=>{
  const width=3*TW*resolution,height=2*TH*resolution
  const t=new DataTexture(new Uint8Array(width*height),width,height,RedFormat)
  t.magFilter=LinearFilter;t.minFilter=LinearMipmapLinearFilter;t.generateMipmaps=true
  return t
 }
 const height=make()
 height.openings=make()
 height.addEventListener('dispose',()=>height.openings.dispose())
 return height
}
export function grow(texture,field){
 const info=[],keys=texture.userData.keys??=[],dst=texture.image.data
 let dirty=false
 for(const digit of field.digits){
  const p=padShape(digit,field.profile),d=p.d,id=d+(field.side==='right'?5:0)
  const line=field.profile.joints?.[2*d+1]
  const slope=line?line[1]*line[2]*field.profile.traceMix:0
  const key=[id,p.R,p.len,p.shaft,p.pads,p.knuckle,slope].map(v=>v.toFixed(5)).join('/')
  let item=cache.get(key)
  if(!item){
   item=solve(p,id,slope)
   if(cache.size>=30)cache.delete(cache.keys().next().value)
   cache.set(key,item)
  }
  info.push(item.info)
  if(keys[d]===key)continue
  keys[d]=key;dirty=true
  for(let r=0;r<TH;r++){
   const offset=(Math.floor(d/3)*TH+r)*TW*3+d%3*TW
   dst.set(item.pixels.subarray(r*TW,(r+1)*TW),offset)
   texture.openings.image.data.set(item.openings.subarray(r*TW,(r+1)*TW),offset)
  }
 }
 if(dirty)texture.needsUpdate=texture.openings.needsUpdate=true
 return info
}
