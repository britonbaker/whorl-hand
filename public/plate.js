import {clawField,clawBed} from './creature.js'
// All dimensions in the rigid distal frame. The parametric boundary and
// field query share the very same height, footprint and edge roundover.
const clip=x=>Math.min(1,Math.max(0,x))
const ramp=(a,b,x)=>{const v=clip((x-a)/(b-a));return v*v*(3-2*v)}
const sq=x=>x*x
const softMin=(a,b,r)=>Math.min(a,b)-sq(Math.max(0,r-Math.abs(a-b)))*.25/r
const softMax=(a,b,r)=>-softMin(-a,-b,r)
// Different tuft breadth, pulp volume and axis tilt for each digit.
export function tipShape(d,R,len,pads){
 const roll=[.265,.254,.135,-.18,-.24][d]*R
 const cap=[6.65,6.46,6.49,6.45,6.32][d]*R*pads
 const end=len-[1.24,1.09,1.12,1.17,1.18][d]*R
 const h=[.74,.66,.64,.68,.62][d]*R
 const width=[1.16,1.083,1.094,1.067,1.065][d]
 return {roll,cap,end,h,width}
}
// Trimming moves the cutting plane only. Use a fixed growth axis in
// units of digit scale for the fold, cross section and underlying bed.
const arc=u=>{const s=u*u;return .55*s+.19*s**3+.26*s**7}
const heel=(b,u)=>b.heel*(.59*u*u+.23*u**4+.18*u**10)+b.skew*u*(1.5-u*u)
const smile=(b,u)=>b.smile*arc(u)-.43*b.skew*u
const axis=(b,t)=>Math.max(0,Math.min(1.2,(t-b.root)/(b.len+3.66*b.R-b.root)))
const widthAt=(b,q)=>b.width*(1-.139*sq(1-q)-.119*ramp(.667,1.044,q)-.14*ramp(1,1.4,q))
const offset=(b,q)=>b.skew*b.R*q*(1.1-.22*q)
export const longitudinal=(b,u,v)=>b.root+(b.free-b.root)*v+b.R*((1-v)*heel(b,u)-v*smile(b,u))
export function quick(b,u){
 const start=longitudinal(b,u,0),stop=longitudinal(b,u,1)
 const end=b.len+b.R*(3.035-.703*smile(b,u)-.425*u*u+.104*Math.sin(1.7*b.d)+.081*Math.sin(4.1*u+1.2*b.d))
 return Math.min(.986,(end-start)/(stop-start))
}
export function transverse(b,u,t){
 const q=axis(b,t)
 return widthAt(b,q)*u+offset(b,q)
}
function height(b,u,t){
 const r=u*u,q=axis(b,t),s=(t-b.root)/b.R-heel(b,u)
 // Rounded transverse arch, quiet lengthwise crown, modest downward
 // slope past the tuft. The proximal plate disappears into the fold.
 const roll=(b.arch+.143*(1-q))*r+.356*r*r+.224*r*r*r
 const root=.55*sq(1-ramp(-.17,1.83,s))
 const turn=.091*ramp(.856,1.05,q)+.114*ramp(.72,.91,q)*ramp(.81,1,Math.abs(u))
 const flute=(b.flute??1)*(.0097*Math.sin(20*u+.42*q+b.d)+.0051*Math.sin(36*u-.7*q+3*b.d))
 return b.depth+(b.tilt??0)*(t-(b.root+(b.uncut??b.free))/2)+b.R*(.135+.228*Math.sin(Math.PI*(.988*q+.03))-.528*q**3-turn-root-roll+.097*u*(q-.42)+flute)
}
function bevel(b,u,v){
 const length=longitudinal(b,u,1)-longitudinal(b,u,0)
 const s=Math.max(0,Math.min((1-Math.abs(u))*b.width,length*Math.min(v,1-v)))
 return .128*b.R*sq(1-clip(s/(.242*b.R)))
}
export function crown(b,u,v){return height(b,u,longitudinal(b,u,v))-bevel(b,u,v)}
function gauge(b,q){return b.shell-.192*q+.041*(1-q)**3}
export function thickness(b,v,u=0){return b.R*gauge(b,axis(b,longitudinal(b,u,v)))-2*bevel(b,u,v)}

function local(b,x,y,z){
 const ax=x-b.base.x,ay=y-b.base.y,az=z-b.base.z
 const t=ax*b.forward.x+ay*b.forward.y+az*b.forward.z
 const h=ax*b.top.x+ay*b.top.y+az*b.top.z
 const q=axis(b,t)
 const u=(ax*b.lateral.x+ay*b.lateral.y+az*b.lateral.z-offset(b,q))/widthAt(b,q)
 const a=Math.max(-1,Math.min(1,u))
 const start=longitudinal(b,a,0),stop=longitudinal(b,a,1)
 const v=(t-start)/(stop-start)
 return {t,h,u,v,start,stop}
}

export function nailField(b,x,y,z){
 if(b.bare)return Infinity
 if(b.claw)return clawField(b,x,y,z)
 const {h,t,u,v,start,stop}=local(b,x,y,z)
 const s=clip(v),a=Math.max(-1,Math.min(1,u)),cap=crown(b,a,s)
 return Math.max((Math.abs(u)-1)*b.width,start-t,t-stop,h-cap,cap-thickness(b,s,a)-h)
}

// Seat the keratin in living tissue. An inward cut alone leaves an empty
// tunnel under the lateral plate. Build the bed up from the pulp first.
// The lateral and proximal rolls turn back over the plate, and the support
// falls away under the distal free edge independently of the trim.
export function nailBed(b,x,y,z,skin){
 if(b.bare)return skin
 if(b.claw)return clawBed(b,x,y,z,skin)
 const {R}=b
 const {h,t,u,v,start}=local(b,x,y,z),a=Math.abs(u)
 if(h<0||h>10*R||t<b.root-6*R||t>b.len+6*R||a>1.72)return skin
 const side=(a-1)*b.width/R,dist=(t-start)/R
 const station=axis(b,t),q=Math.max(-1,Math.min(1,u))
 const distal=(t-b.len)/R+smile(b,q)*.74
 // Meet the proximal plate almost tangentially. Continue this slope
 // back to the finger instead of adding a raised band around the root.
 const reveal=Math.min(1.68,.115*((b.len-start)/R+3.1-smile(b,q)))
 const delta=reveal-dist
 const ridge=height(b,q,t+R*softMax(0,delta+.23,.62))
 const seat=gauge(b,station)-.157
 // Broaden the blend behind the corners where the root bends sharply.
 const run=delta-.52*ramp(.63,1,a)*ramp(.25,3.4,delta)
 const base=.122*run+.037*sq(Math.max(0,run))-.014-.28*ramp(0,1.31,-delta)
 // The flank follows the transverse slope where it leaves the plate.
 // Converge on one surface at the corners, without stacking the folds.
 const ledge=seat+.116
 const lateral=ledge*ramp(-.848,.068,side)*(1-ramp(2.21,3.72,distal))
 const shelf=softMax(base,-seat+lateral,.205+.219*ramp(.821,.95,a))
 const out=softMax(0,side,.26)
 const roof=ridge+R*(shelf-.43*out-.255*out*out-.208*sq(Math.max(0,distal-2.63)))
 const edge=Math.max(side-.7,distal-4.23,-dist+1.08)
 const bolster=softMax(h-roof,Math.max(edge*R,.2*R-h),.64*R)
 const f=softMin(skin,bolster,.94*R)
 const mask=(1-ramp(.15,2.21,side))*(1-ramp(2.52,4.38,distal))
 const clipped=softMax(f,h-roof-(1-mask)*.917*R,.32*R)
 // A digit drawn from photographs has the right height behind its root already,
 // so the fold ends there. On a round one it is worked out further back.
 const blend=ramp(0,1.7*R,h)*(1-ramp(8.1*R,10*R,h))*(b.drawn?ramp(-1.6,.2,dist):ramp(-6,-3.1,dist))*(1-ramp(1.46,2.58,side))*(1-ramp(4.5,5.5,distal))
 // The folds shape the free finger only. Where it is pressed flat, or skin
 // of another part lies against it, filling them would glue the two together.
 // Only at the free corners: the rest of the plate always keeps its bed.
 const own=b.free0&&blend&&clipped<skin?1-ramp(.15*R,.7*R,Math.abs(b.free0(x,y,z)-skin)):1
 return skin+(clipped-skin)*blend*(1-(1-own)*ramp(.77,.84,v)*ramp(.88,.98,a))
}

