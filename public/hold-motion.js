// A deterministic, physically inspired hold model for an assembly of both
// hands and the phone. The result is a bounded pose offset in millimetres and
// radians plus a signed grip squeeze delta. Sampling is a pure function of
// time: call order, elapsed frames and pauses cannot change the pose.
//
// Three layers make up the motion:
//  - postural drift from arm and breathing sway (0.04-0.3 Hz),
//  - physiological tremor at 8-12 Hz, well below a millimetre,
//  - smooth catch events when the grip is loaded or slips.
// There is no random walk, per-frame noise or state to integrate. The opening
// fade keeps the pose exactly neutral at time zero and the soft limits keep
// translation, rotation and squeeze strictly inside the requested bounds.
const TAU=Math.PI*2
// Requested bounds are 0.7 mm, .009 rad and .04 squeeze; the soft limits sit
// just inside them so rounding can never cross the contract.
const SOFT_POSITION=.62,SOFT_ROTATION=.0082,SOFT_SQUEEZE=.036
const OPENING=1.1
const zero=()=>({position:[0,0,0],rotation:[0,0,0],squeeze:0})
const clamp=x=>x<0?0:x>1?1:x
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const wave=(time,rate,phase)=>Math.sin(rate*time+phase)
// One soft, zero-mean catch per period. The bump is C1 at both edges, so a
// pause or a seek cannot expose a corner in the motion.
const bump=(time,period,phase)=>{
 const u=time/period+phase,x=2*(u-Math.floor(u))-1,q=1-x*x
 return q>0?q*q-.5333333333333333:-.5333333333333333
}
// Stable per-seed constants. Same seed always gives the same phases and
// slight frequency detune; fractional seeds are rounded down.
function unit(seed,index){
 let h=(seed^Math.imul(index+1,0x27d4eb2d))|0
 h=Math.imul(h^(h>>>16),0x7feb352d)
 h=Math.imul(h^(h>>>15),0x846ca68b)
 return ((h^(h>>>16))>>>0)/4294967296
}
function bounded(value,fallback,min,max,name){
 if(value===undefined)return fallback
 if(typeof value!=='number'||!Number.isFinite(value))throw new RangeError('holdMotion '+name+' must be a finite number')
 return value<min?min:value>max?max:value
}
function seeded(value){
 if(value===undefined)return 113
 if(typeof value!=='number'||!Number.isFinite(value))throw new RangeError('holdMotion seed must be a finite number')
 return Math.floor(value)|0
}
// tanh keeps the direction and approaches, but never reaches, the bound.
function squeezeLimit(value,limit){
 return value?limit*Math.tanh(value/limit):0
}
function vectorLimit(x,y,z,limit){
 const length=Math.sqrt(x*x+y*y+z*z)
 if(length<1e-12)return [x,y,z]
 const k=limit*Math.tanh(length/limit)/length
 return [x*k,y*k,z*k]
}

export function holdMotion(time,options={}){
 if(typeof time!=='number'||!Number.isFinite(time))throw new RangeError('holdMotion time must be a finite number of seconds')
 const o=options??{}
 const intensity=bounded(o.intensity,1,0,1,'intensity')
 const utilization=bounded(o.utilization,.45,0,1,'utilization')
 const slip=bounded(o.slip,.12,0,1,'slip')
 const seed=seeded(o.seed)
 if(time<=0||intensity===0)return zero()
 const key=unit.bind(null,seed)
 const rate=(base,index)=>TAU*base*(1+.055*(key(index)-.5))
 const phase=index=>TAU*key(40+index)
 // Arm sway grows a little with load, tremor a little more. Slip has its own
 // lateral compliance, so it does not change the resting sway.
 const sway=1+.16*utilization,tremor=1+.45*utilization,tilt=1+.2*utilization
 const f1=rate(.117,1),f2=rate(.183,2),f3=rate(.071,3),f4=rate(.249,4),f5=rate(.043,5)
 const t1=rate(8.7,6),t2=rate(9.8,7),t3=rate(11.2,8),breathe=rate(.23,9)
 const driftX=(.165*wave(time,f1,phase(10))+.092*wave(time,f2,phase(11))+.037*wave(time,f3,phase(12)))*sway
 const driftY=(.133*wave(time,f2,phase(13))+.074*wave(time,f3,phase(14))+.026*wave(time,f1,phase(15)))*sway
 const driftZ=(.050*wave(time,f4,phase(16))+.028*wave(time,f2,phase(17))+.016*wave(time,f5,phase(18))+.014*wave(time,breathe,phase(19)))*sway
 const tremorX=(.010*wave(time,t1,phase(20))+.0065*wave(time,t2,phase(21))+.0045*wave(time,t3,phase(22)))*tremor
 const tremorY=(.009*wave(time,t2,phase(23))+.0055*wave(time,t3,phase(24))+.0035*wave(time,t1,phase(25)))*tremor
 const tremorZ=(.0055*wave(time,t3,phase(26))+.0035*wave(time,t1,phase(27)))*tremor
 const catchX=.050*utilization*bump(time,3.4*(.92+.16*key(28)),key(29))
 const catchY=-.042*utilization*bump(time,4.3*(.92+.16*key(30)),key(31))
 const catchZ=.028*utilization*bump(time,5.8*(.92+.16*key(32)),key(33))
 const slideX=.045*slip*(wave(time,f3,phase(34))-.3*wave(time,f1,phase(35)))
 const slideY=-.030*slip*(wave(time,f2,phase(36))-.25*wave(time,f5,phase(37)))
 const slideZ=.011*slip*wave(time,f4,phase(38))
 const gain=intensity*smooth(time/OPENING)
 const position=vectorLimit(
  (driftX+tremorX+catchX+slideX)*gain,
  (driftY+tremorY+catchY+slideY)*gain,
  (driftZ+tremorZ+catchZ+slideZ)*gain,SOFT_POSITION)
 // Rotation is coupled to the same slow phases as the translation, so tilt
 // and sway read as one body rather than independent channels.
 const rotX=((.0019*wave(time,f2,phase(39))+.0007*wave(time,f3,phase(40)))*tilt+
  .00040*wave(time,t1,phase(41))+.0009*utilization*bump(time,3.1*(.92+.16*key(42)),key(43))+
  .0006*slip*wave(time,f3,phase(44)))*gain
 const rotY=((.0022*wave(time,f1,phase(45))+.0009*wave(time,f3,phase(46)))*tilt+
  .00035*wave(time,t2,phase(47))+.0012*utilization*bump(time,4.7*(.92+.16*key(48)),key(49)))*gain
 const rotZ=((.0014*wave(time,f3,phase(50))+.0006*wave(time,f4,phase(51)))*tilt+
  .00030*wave(time,t3,phase(52))+.0006*utilization*bump(time,5.3*(.92+.16*key(53)),key(54))+
  .0010*slip*(wave(time,f1,phase(55))-.4*wave(time,f2,phase(56))))*gain
 const rotation=vectorLimit(rotX,rotY,rotZ,SOFT_ROTATION)
 const tension=.0040*wave(time,rate(.87,57),phase(58))+.0022*wave(time,rate(1.33,59),phase(60))+
  .0007*wave(time,t2,phase(61))+.012*utilization+
  .006*utilization*bump(time,2.9*(.92+.16*key(62)),key(63))-
  .009*slip+.004*slip*wave(time,f3,phase(64))
 return {position,rotation,squeeze:squeezeLimit(tension*gain,SOFT_SQUEEZE)}
}
