// Hands that are not human: fewer fingers, other proportions, claws or bare
// tips. Everything sits in profile.creature. Without it nothing here runs.
import {ramp} from './volume.js'
const clip=x=>Math.min(1,Math.max(0,x)),sq=x=>x*x
const softMin=(a,b,r)=>Math.min(a,b)-sq(Math.max(0,r-Math.abs(a-b)))*.25/r
const softMax=(a,b,r)=>-softMin(-a,-b,r)
export const TIPS=['nail','claw','none']
// Every claw size is a share of the width of the finger it grows on, so claws
// keep their proportions whatever the finger. Length is measured from where
// the claw leaves the skin; curve is in radians over that length.
export const clawControls={scale:[.4,1.6],length:[.9,2.6],width:[.3,.85],thickness:[.2,.7],curve:[0,2],blunt:[0,1],seat:[.4,1.3]}
export const clawDefaults={scale:1,length:1.45,width:.6,thickness:.4,curve:1.1,blunt:.5,seat:.8}
const five=(v,a,b,name)=>{if(!Array.isArray(v)||v.length!==5||!v.every(x=>Number.isFinite(x)&&x>=a&&x<=b))throw RangeError('Invalid creature '+name);return v.slice()}
export const creatureDefaults={fingers:3,thumb:true,spread:1,splay:[0,0,0,0,0],taper:0,bulb:0,tip:'claw',claw:null}
export function creature(c){
 if(c==null)return null
 if(typeof c!=='object'||Array.isArray(c))throw Error('Invalid creature')
 for(const k of Object.keys(c))if(!(k in creatureDefaults))throw Error('Unknown creature setting '+k)
 const out={...creatureDefaults,...c}
 out.splay=five(out.splay,-.8,.8,'splay')
 if(![1,2,3,4].includes(out.fingers))throw RangeError('A creature has one to four fingers')
 if(typeof out.thumb!=='boolean')throw Error('Invalid creature thumb')
 for(const [k,a,b] of [['spread',0,2.5],['taper',-.4,.6],['bulb',0,1.2]])if(!(Number.isFinite(out[k])&&out[k]>=a&&out[k]<=b))throw RangeError('Invalid creature '+k)
 if(!TIPS.includes(out.tip))throw Error('Unknown fingertip')
 if(out.tip==='claw'){
  const {each,...own}=out.claw??{}
  out.claw={...clawDefaults,...own}
  for(const [k,v] of Object.entries(out.claw))if(!clawControls[k]||!(v>=clawControls[k][0]&&v<=clawControls[k][1]))throw RangeError('Invalid claw '+k)
  out.claw.each=five(each??[1,1,1,1,1],.4,2,'claw sizes')
 }else out.claw=null
 return out
}
// Where the fingers stand among the places of four, how long each place
// wants its finger, and which way it points.
export const PLACES=[null,[0,2.5],[0,1.7,3.3],[0,1.12,2.5,3.88],[0,1,2,3,4]]
const along=(row,p)=>{const x=Math.min(4,Math.max(1,p))-1,i=Math.min(2,Math.floor(x));return row[i]+(row[i+1]-row[i])*(x-i)}
const NATIVE=[.9,1,.95,.77],ARC=[.92,1,.97,.86],AIM=[-.27,-.06,.14,.33]
export const reachOf=(n,d)=>n===4?1:along(ARC,PLACES[n][d])/NATIVE[d-1]
// The turn that brings finger d from its own direction to its place's.
export const aimOf=(n,d,spread)=>{const mean=.035,to=along(AIM,PLACES[n][d]);return AIM[d-1]-(mean+(to-mean)*spread)}
// The metacarpal column i of four ends at this finger.
export const rayOf=(n,i)=>Math.round(i*(n-1)/3)+1
// A narrower palm for fewer fingers, but never too narrow for thick ones.
export function palmWidth(n,width,thick,unit){
 const p=PLACES[n],gap=n>1?p[2]-p[1]:0
 return Math.max(width*[0,.6,.78,.93,1][n],n>1?19.6*thick/(20*unit*gap):0)
}

// The claw is a horn along an arc in the finger's upright plane. It lies on
// the back of the last link like a nail, then bends over the tip and past it.
export function setClaw(b,c,half,back){
 const k0=c.scale*c.each[b.d],w=Math.min(.85,c.width*k0),W=w*half,T=2*c.thickness*k0*half/(1+under)
 const out=2*c.length*k0*half,buried=.55*half,L=out+buried,k=c.curve/out,lift=.12
 // At the root its edges meet the falling sides of the finger.
 const h=back-(1-Math.sqrt(1-w*w))*half-.1*half
 b.claw={W,T,L,k,s0:buried/L,blunt:c.blunt,lift:lift+k*buried,
  t0:b.tipAt-2*c.seat*half-buried*Math.cos(lift),h0:h-Math.sin(lift+k*buried*.5)*buried,rim:.13*half,half}
}
const under=.62
// Half width and height along the horn: widest just past the root, then an
// even taper to a rounded point.
function girth(c,s){
 const q=clip((s-c.s0)/(1-c.s0)),sharp=(1-q**1.7)**.85,round=Math.sqrt(Math.max(0,1-q**3.2))
 return Math.max(1e-3,sharp+(round-sharp)*c.blunt)*(.5+.5*ramp(-.25*c.s0,1.5*c.s0,s))
}
function centre(c,s){
 const a=c.lift-c.k*c.L*s,l=c.L*s
 // Integrate the arc from its root.
 return c.k>1e-6?[c.t0+(Math.sin(c.lift)-Math.sin(a))/c.k,c.h0+(Math.cos(a)-Math.cos(c.lift))/c.k,a]
  :[c.t0+l*Math.cos(c.lift),c.h0+l*Math.sin(c.lift),c.lift]
}
// Points of the surface: s from root to tip, angle around.
export function clawPoint(b,s,a){
 const c=b.claw,[t,h,dir]=centre(c,s),g=girth(c,s),x=c.W*g*Math.cos(a),y=Math.sin(a),z=c.T*g*(y>0?y:under*y)
 return [x,t-Math.sin(dir)*z,h+Math.cos(dir)*z]
}
function local(b,x,y,z){
 const ax=x-b.base.x,ay=y-b.base.y,az=z-b.base.z
 return [ax*b.lateral.x+ay*b.lateral.y+az*b.lateral.z,ax*b.forward.x+ay*b.forward.y+az*b.forward.z,ax*b.top.x+ay*b.top.y+az*b.top.z]
}
function section(c,u,t,h){
 // The angle on the arc gives the station directly.
 let s
 if(c.k>1e-6){
  const ct=c.t0+Math.sin(c.lift)/c.k,ch=c.h0-Math.cos(c.lift)/c.k
  s=(c.lift-Math.atan2(-(t-ct),h-ch))/(c.k*c.L)
 }else s=((t-c.t0)*Math.cos(c.lift)+(h-c.h0)*Math.sin(c.lift))/c.L
 const f=clip(s),[ct,ch,a]=centre(c,f),g=girth(c,f)
 const z=-(t-ct)*Math.sin(a)+(h-ch)*Math.cos(a),along=(t-ct)*Math.cos(a)+(h-ch)*Math.sin(a)
 const w=c.W*g,T=c.T*g*(z>0?1:under),r=Math.hypot(u/w,z/T),grad=Math.hypot(u/(w*w),z/(T*T))
 const d=r>1e-6?(r-1)*r/grad:-Math.min(w,T)
 return {s,d:s>=0&&s<=1?d:Math.hypot(Math.max(0,d),along),up:z/T}
}
export function clawField(b,x,y,z){return section(b.claw,...local(b,x,y,z)).d}
// Skin rises in a thin rim behind the root, runs out along both sides, and
// never stands more than the rim's height above the finger, so the fingertip
// keeps its own outline.
export function clawBed(b,x,y,z,skin){
 const c=b.claw,[u,t,h]=local(b,x,y,z),R=c.half
 if(skin>R||Math.abs(t-c.t0)>c.L+3*R)return skin
 const {s,d,up}=section(c,u,t,h),side=1-ramp(0,.8,up)
 const end=c.s0*1.12+side*.32,fade=(1-.9*ramp(c.s0,c.s0+.34,s))*ramp(-.9,-.1,up)*ramp(-1.1*R,-.1*R,t-c.t0)
 if(fade<.01)return skin
 const rim=c.rim*fade,collar=softMax(d-rim,(s-end)*c.L,.12*R)
 // Ease in with the fade, or its edge stands as a line around the finger.
 return skin+(softMax(softMin(skin,collar,.3*R),skin-rim,.05*R)-skin)*ramp(.01,.35,fade)
}
