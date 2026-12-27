import {fitWrist} from './wrist-fit.js'
import {graspSolve,separate} from './grasp-solve.js'
import {recruitment} from './motor.js'
import {palmField as palmEnvelope} from './palm-field.js'
import {armField,wristGirth} from './forearm.js'
import {nailField,nailBed} from './plate.js'
import {creature,PLACES,setClaw,reachOf,aimOf,rayOf,palmWidth} from './creature.js'
import {Vector3,Quaternion,Box3} from 'three'
import {GRIPS,place as placed} from './grips.js'
import {BASE as WRISTJOINT,palm as PALM,arm as ARM,nails as NAILS} from './guides.js'
import {forward,supports,LENGTHS} from './kinematics.js'
export {LENGTHS}
import {solid,sweep,tube,limb,outline,deviceField,ramp,unit,press} from './volume.js'
const v=a=>new Vector3(...a)
const axis=(a,b)=>b.clone().sub(a).normalize()
const at=(p,dir,d)=>p.clone().addScaledVector(dir,d)
const mix=(a,b,t)=>a.clone().lerp(b,t)

// Half width, dorsal and palmar depth at each station, mm at girth 1.
const DIGIT=[
 {ray:[7,5,7],metacarpal:[10.2,7.6,10.4],mcp:[11.2,8.6,11.3],shaft:[10.8,8.6,10.7],dip:[10.5,8.4,9.5],pad:[9.8,6.4,8.8],taper:[9.2,6.2,8.3],cap:[7.9,5.8,7]},
 {mcp:[9.9,9.4,9.4],shaft:[8.8,8.1,9.2],pip:[9.05,8.4,7.4],middle:[8.45,7.3,8.3],dip:[8.0,7.1,6.8],pad:[7.8,6.3,7.8],cap:[6.65,6.0,6.4]}]
// Outlines of real digits, mm at girth 1: [place, half width, back, pad side].
// Place 0 is the very tip, 1 the last joint, 2 the joint before it and 3 the end
// of that link. Widths and depths at the joints are those of 148 men and 211
// women (US Air Force hand surveys, 1970); what lies between them follows
// photographs of ten fingers from the back, the palm and the side, and between
// the middle and the end joint the outlines of 71 fingers on 28 hands.
const LINE=[
 [[0,0,2.3,-2.3],[.05,4.5,6.3,.9],[.1,6.2,6.75,2.55],[.2,7.75,6.5,4.7],[.3,8.6,6.15,6.15],[.45,9.5,5.95,7.45],[.55,9.85,6.25,8.1],[.65,10.1,7.15,8.45],[.8,10.25,8.05,8.85],[1,10.25,8.45,9.2],[1.2,10.1,8.55,9.45],[1.5,10.6,9.15,10.2],[1.75,11.15,9.75,10.7],[2,11.4,10,11.2],[2.4,10.6,9,10.4],[3,7,5,7]],
 [[0,0,1.9,-1.9],[.06,3.9,5.1,1.75],[.12,5,5.62,3],[.18,5.8,5.68,3.95],[.24,6.35,5.7,4.7],[.36,6.95,5.8,5.65],[.54,7.5,6.1,6.42],[.72,7.8,6.55,6.85],[.88,8.05,6.9,6.95],[1,8.2,7.15,6.85],[1.2,8.33,7.5,7],[1.45,8.6,8,7.5],[1.65,8.94,8.38,7.85],[1.83,9.4,8.66,8.05],[2,9.72,8.85,8.3],[2.2,9.6,9.05,8.8],[2.5,9.4,9.3,9.4],[3,10,9.5,9.4]],
 // The little finger has its own. It narrows more evenly: its end joint is .9 as
 // wide as the middle one (the others .85: the same surveys, and 2307 people in
 // the US Army's of 1991), and it is a tenth thicker where it leaves the palm
 // (Kwan 2021). So its outer side is one long soft line without a knob. Between
 // the joints it follows the middle of 48 photographed hands to .02 of its width.
 [[0,0,1.9,-1.9],[.06,3.9,5.1,1.75],[.12,5,5.62,3],[.18,5.8,5.68,3.95],[.24,6.35,5.7,4.7],[.36,6.95,5.8,5.65],[.54,7.72,6.1,6.42],[.72,8.35,6.55,6.85],[.88,8.76,6.9,6.95],[1,8.96,7.15,6.85],[1.2,8.98,7.5,7],[1.45,9.08,8,7.5],[1.65,9.26,8.38,7.85],[1.83,9.52,8.66,8.05],[2,9.72,8.85,8.3],[2.2,9.8,9.1,8.9],[2.5,9.95,9.45,9.65],[3,10.8,9.7,9.7]]]
// Seen from the back the four fingertips are not alike. The ring finger ends in a
// half circle as wide as the finger, the middle and the little finger nearly so,
// and the index finger runs in a little earlier. Half widths at places .06, .12,
// .18, .24, .36, .54, .72 and .88, index finger first, from the outlines of 28,
// 26, 17 and 40 photographed hands.
const TIPS=[null,[3.9,4.98,5.8,6.42,7.08,7.63,7.96,8.13],[4.17,5.41,6.3,7,7.61,7.9,8.02,8.16],[4.31,5.62,6.62,7.29,7.86,7.99,8.05,8.11],[4.18,5.41,6.34,7.01,7.87,8.35,8.7,8.92]]
// The index finger grows wider toward the palm: at the web it is 1.05 of its
// middle joint, the middle and ring fingers .97 to .98 of theirs (28, 26 and 17
// photographed hands). Its half widths at places 2.2, 2.5 and 3.
const FLARE={2.2:9.88,2.5:10.18,3:10.5}
// Seen from the side (22 thumbs, 5 fingers) a digit's joint stands out. From
// there its back runs in evenly to the root of the nail, most of all on the
// thumb, and the nail goes straight on from there. SEAT: how much closer to the
// bone such a nail lies than on a round digit, ROOT: how much nearer to the tip
// it starts, mm, thumb first. TILT: how much the thumb's nail rises toward its
// end, mm a mm.
const SEAT=[.85,.25,.25,.25,.25],ROOT=[2.1,1.8,2.2,2.1,-0.2],TILT=.05
// Soft valleys under the joints, on the pad side: how far behind the joint they
// lie (Bugbee and Botte, 1993), how deep, how wide, mm.
const FOLDS=[[[2,.4,2.6]],[[6.8,.45,2.7],[1.8,.48,2.7]]]
// The same stations on a cartoon digit: one round sausage with a full tip.
const ROUND=[
 {ray:[8,6.5,8],metacarpal:[10.4,8.6,10.6],mcp:[11,9.6,11],shaft:[10.7,10,10.7],dip:[10.5,9.7,10.2],pad:[9.9,8.9,9.5],taper:[9.6,8.6,9.2],cap:[8.7,7.9,8.4]},
 {mcp:[9.4,9.2,9.4],shaft:[9.2,9,9.2],pip:[9.2,9,9.1],middle:[9.2,8.9,9.1],dip:[9.2,8.8,9],pad:[9.2,8.5,8.9],cap:[8.4,7.8,8.2]}]
// Strength of the fine lengthwise ridges in the nails. Under studio light
// the full measured relief reads as painted stripes.
const FLUTE=.4
// A nail grows with its finger's width, not with the bone's length: it is laid
// out on this many mm at girth 1. On the thumb that is the end link itself.
const BED=19
// Nail outline against photographs, over the plain plate of plate.js: half width,
// cuticle and free edge arcs, sideways arch, root and free edge offset.
// A real nail takes .68 to .72 of the width its finger has there.
const SLIM=[.9,.96,.94,.935,.93]
const NAIL={width:[1.14,1.07,1.155,1.185,1.21],heel:1.3,smile:1.2,arch:.3,root:.5,free:.3}
// Height of the palm's soft relief, mm.
const RELIEF={thenar:2,ulnar:2.4,hollow:1.6,pads:2}
// With the thumb out to the side the palm is stretched, and its relief is lower
// and softer: a steep wall beside the thumb's muscle shades like a bruise.
// fill: height added along the foot of that wall, mm. at: how far that line
// lies toward the thumb, mm, at a height of mid above the wrist, lean: how much
// it turns with the life line, wide and long: its reach. hollow, ulnar, pads:
// how much is left of the hollow, of the little finger's cushion and of the
// pads under the fingers, padWide: how much wider those pads spread.
const OPEN={fill:1.1,at:12,lean:.5,mid:40,wide:9,long:25,hollow:.2,ulnar:.55,pads:.7,padWide:1.15}
// Seen from the side a hand is a wedge: thick at the heel, thinner all the way
// to the fingers, and its back slopes down toward the little finger. mm, on a
// palm 88 mm long. heel: how much thicker the heel is. from: where that starts,
// measured from the wrist, turn: how much later on the thumb side, rise: over
// what length, full and to: where it begins to fall and where it ends. front:
// how much thinner the palm is below the fingers, web: beside the index finger.
// back: how much lower the back lies at the little finger, side: from where to
// where across, on and off: from where to where along. sheet: how far the outer
// palm bones lie in front of the middle one, skin and rear: how far in front of
// and behind the bones the stretch ends; the flesh between gives way evenly.
// thumb: from where to where along the thumb's bone the thicker heel fades,
// dome: how much rounder its muscle is, snuff: the hollow behind that bone.
// fork: the web of the thumb ends in a narrow fork and not in a wide bay: how
// much deeper, where between the two knuckles (0 thumb, 1 index), how far past
// their line, how wide and how long.
// edge: how far the edge under the little finger moves toward the palm, so that
// it is widest there and slopes gently to the back; from where to where across,
// then where along it starts and where it ends.
const WEDGE={heel:6,from:-21,turn:.5,rise:40,full:13,to:61,front:1.2,web:1.6,back:3.2,side:[-4,38],on:[-3,27],off:[82,100],sheet:[9,4,40],skin:30,rear:15,thumb:[36,78],dome:2,snuff:2.4,fork:[5,.36,-1,8,15],edge:[4.3,10,32,-13,19,56,96]}
// Fine settings of an open human hand, from photographs of 48 hands. Where the
// digits start, how they fan out and how the nails are turned is in guides.js.
// A fitted hand adds what was measured on top. A phone grip, a creature and a
// closing finger keep their own.
// bands: the palm's width at the heel, halfway and below
// the fingers. edge: how far its outer edge moves at the same places, mm, outward
// positive, and how much more for each 1 of width. A real one runs outward in one
// soft line up to the little knuckle and on into the finger (21 hands).
const REST={bands:[1,.99,.975],edge:[-1.7,-3.8,.15],wider:[12,9,4]}
export const tuneRest=o=>Object.assign(REST,o)
// Try other heights without editing this file: {thenar:3,open:{fill:2}}
export const tuneRelief=({open={},wedge={},...rest})=>{for(const [set,o] of [[RELIEF,rest],[OPEN,open],[WEDGE,wedge]])for(const [k,v] of Object.entries(o)){if(!(k in set))throw Error('No relief '+k);set[k]=v}}
const Y=new Vector3(0,1,0),Z=new Vector3(0,0,1)
const ROOM={gap:1.5,steps:14,most:.2,lever:4,stout:1.15}
export const tuneRoom=o=>Object.assign(ROOM,o)
export const anatomyDefaults={palmWidth:1,wristWidth:1,tipTaper:1,film:0,stylize:0,pads:1,webbing:1,knuckles:1,thenar:1,forearm:1,plate:1,epidermis:1,dermis:1,fat:1,tension:1,slack:1,regional:1,recovery:1,joints:0,tendons:1,veins:0,wristbone:.5}
export const tissueControls={
 palmWidth:['Palm width',.85,1.15],wristWidth:['Wrist width',.77,1.15],tipTaper:['Tip width',.82,1.12],film:['Rounded cartoon',0,1],
 stylize:['Stylize',0,1],pads:['Fingertip pads',.87,1.14],knuckles:['Knuckle size',.87,1.14],
 webbing:['Finger webbing',.74,1.3],thenar:['Thumb muscle',.78,1.22],
 forearm:['Arm, slim to strong',.81,1.22],plate:['Nail width',.83,1.13],
 epidermis:['Epidermis',.56,1.65],dermis:['Dermis',.65,1.45],
 fat:['Fat pad depth',.54,1.42],tension:['Skin stiffness',.45,1.8],slack:['Skin slack',.65,1.4],
 regional:['Regional variation',0,1.5],recovery:['Recovery time',.4,2.4],
 joints:['Bony finger joints',0,1.5],tendons:['Tendons',0,2.5],veins:['Raised veins',0,1.5],wristbone:['Wrist bone',0,1.5]
}
export function anatomy(values={}){
 if(!values||typeof values!=='object'||Array.isArray(values))throw Error('Invalid anatomy profile')
 const params={...anatomyDefaults}
 for(const [k,x] of Object.entries(values)){
  if(!Object.hasOwn(tissueControls,k)||!Number.isFinite(x)||x<tissueControls[k][1]||x>tissueControls[k][2])
   throw RangeError('Invalid anatomy parameter '+k)
  params[k]=x
 }
 return params
}
// Opposition for free poses. The bend track only flexes the thumb in its
// own plane, so a closing hand left it pointing up beside the index. Swing
// the whole ray across the palm about the carpometacarpal joint, pronate
// it about the proximal phalanx so the pad faces the curled fingers, tuck
// the distal phalanx and lift the chain clear of the index middle phalanx.
// Every rotation is rigid, so link lengths and the nail frame are kept.
let CMC=new Vector3(...WRISTJOINT),THUMB_SWING=.25,THUMB_PRONATION=1.49,THUMB_TUCK=-.56,THUMB_LIFT=.9,THUMB_MCP=.55
export function tuneOpposition(o){({swing:THUMB_SWING=THUMB_SWING,pronation:THUMB_PRONATION=THUMB_PRONATION,tuck:THUMB_TUCK=THUMB_TUCK,lift:THUMB_LIFT=THUMB_LIFT,mcp:THUMB_MCP=THUMB_MCP}=o);if(o.cmc)CMC=new Vector3(...o.cmc)}
export function oppose(pts,top,bend){
 const opp=ramp(.2,1,bend)
 if(!opp)return 0
 for(const p of pts)p.sub(CMC).applyAxisAngle(Z,-THUMB_SWING*opp).add(CMC)
 top.applyAxisAngle(Z,-THUMB_SWING*opp)
 const u=axis(pts[0],pts[1])
 for(const p of pts.slice(1))p.sub(pts[0]).applyAxisAngle(u,THUMB_PRONATION*opp).add(pts[0])
 top.applyAxisAngle(u,THUMB_PRONATION*opp)
 const knuckle=u.clone().cross(top).normalize()
 for(const p of pts.slice(1))p.sub(pts[0]).applyAxisAngle(knuckle,-THUMB_MCP*opp).add(pts[0])
 top.applyAxisAngle(knuckle,-THUMB_MCP*opp)
 const flex=axis(pts[1],pts[2]).cross(top).normalize()
 pts[2].sub(pts[1]).applyAxisAngle(flex,THUMB_TUCK*opp).add(pts[1])
 top.applyAxisAngle(flex,THUMB_TUCK*opp)
 for(const p of pts)p.z+=THUMB_LIFT*opp
 return opp
}
// Thumb spread, the second axis of the carpometacarpal joint. The bend
// track and opposition above move the thumb along one path, so on their
// own a wide-open flat thumb, or one laid across a fist, cannot be reached.
// bends[5] in -1..1 swings the whole ray about the same joint in the plane
// of the palm, independent of the curl: positive opens the first web away
// from the index, negative brings the thumb toward and across the fingers.
// The rotation is rigid, so links and the nail frame are kept.
let SPREAD_OUT=.6,SPREAD_IN=.4
export function tuneSpread(out=SPREAD_OUT,inward=SPREAD_IN){SPREAD_OUT=out;SPREAD_IN=inward}
// A straight thumb meets the side of a curled index sooner, so it can only
// come half as far inward there before it would pass through the finger.
export function spreadThumb(pts,top,spread,thumb=0,index=0){
 const inward=SPREAD_IN*(1-.5*(1-ramp(.1,.3,thumb))*ramp(.2,.5,index))
 const a=spread>0?spread*SPREAD_OUT:spread*inward
 if(!a)return
 for(const p of pts)p.sub(CMC).applyAxisAngle(Z,a).add(CMC)
 top.applyAxisAngle(Z,a)
}
let FINGER_CONVERGE=[0,.066,0,-.03,-.13]
export function tuneConverge(a){FINGER_CONVERGE=a}
// What each joint of a finger adds to its bend track in a closed fist,
// radians, and how far a finger's envelope may
// sink into its neighbour or the palm. Flesh flattens there (see press).
let TUCK=[0,.44,.44,.44,.44],FIST=[null,[.144,.333,.25],[.084,.02,.38],[.034,.09,.36],[.004,.14,.33]],FIST_GAP=-2.4,FIST_SHARE=[0,1,1,1,1],FIST_PALM=[0,-5,-4,-4,-4],FIST_FROM=.45,CREVICE=2.2,FLESH={bulge:[0,0,5],widen:[2,.6,2.2,1.2]},PRESS=[0,.8,.9,.8]
// How creature hands squeeze, which stays as it was drawn.
const OLD={bulge:[4,2,5],widen:[0,1.2,2.2,1.2]}
let FOLD=10,KNUCKLE=[0,9,12.5,12,10],PIVOT=[0,0,0,0,0],HEAD=[9,3,5,14,3]
export const tuneKnuckle=o=>{PIVOT=o.pivot??PIVOT;HEAD=o.head??HEAD;FOLD=o.fold??FOLD}
let THUMB_GROUP=true,THUMB_GAP=3.5,WRAP={ray:[-18,18,32],first:[4,14,26],last:[19.5,10.7,6],nail:[-.1,-.25,1],gap:1.7,rest:.4,flex:1.05,via:[[-24,18,26],[-7,14,29],[0,8,25]],turn:.5,from:.6,seat:.6,index:5}
// The last part of closing a human fist. From a bend of .62 the joints move on
// to these rolls and thumb directions, until the tips lie on the palm and the
// thumb lies across the index and reaches the middle finger. Below that bend,
// and on a cartoon or creature hand, nothing here has any effect. The index
// takes these rolls only when the middle finger closes with it. While the thumb
// stays out it has its own (SNUG.free and SNUG.alone), or the pose guard would
// find too little room on its pad side.
// The base of a person's thumb: how far its web sinks (mm, then along the
// thumb and the index finger), how thin the web is, and the palm bone, which
// lies just under the skin behind the knuckle: its offset, girth, and where the
// mound of the thumb ends along it. knuckle: how thick the flesh and the bone
// are where they reach the knuckle, tail: how far along the next link the palm
// thins out into the thumb (1 its end) and to what, or the outline has a corner;
// then how far it stands out of the palm at the knuckle and at its end, and how
// softly it blends. mid: the middle of the thumb's mound with the thumb held
// wide, moved back, outward and out of the palm, mm.
// flank: the muscle along the outer edge of the hand ends on the side of the
// little finger's first bone: how far along it (1 the middle joint), how far to
// the side, how thick there, how soft, mm. Without it the edge has a dent of
// 4 mm below that finger, which 46 of 47 photographed hands do not have.
const BASE={web:[18,.6,.75,.75],bone:[0,.95,.2,.9],knuckle:[9.2,8.8],tail:[.62,4.5,3.5,2,8],mid:[0,3,-2],flank:[.6,2.3,7,6]},PLAIN={web:[0,0,0,1],bone:[-4.5,1,.46,1],knuckle:[9.74,9.5]}
export const tuneBase=o=>Object.assign(BASE,o)
let SNUG={from:.62,free:[.2,.08,.4],alone:[.24,.18,.3],rolls:[null,[-.019,.152,.042],[.083,.197,.491],[.08,.25,.45],[.05,.3,.5]],crevice:2.2,ray:[-5.48,30.28,32.84],first:[10.01,37.41,22.92],last:[27.63,18.01,-30.61],rest:0,heap:[0,-3,3.4,6,6],wide:[10,12],under:.75,fold:[0,8,10,10,9],folds:[9,6],between:.5,web:9,gap:.5,nailRoom:1.6,nail:[-.2,.35,.9],plump:1.7}
export function tuneSnug(o){SNUG={...SNUG,...o}}
export function tuneWrap(o){WRAP={...WRAP,...o}}
export function tuneThumbGroup(on,gap=THUMB_GAP){THUMB_GROUP=on;THUMB_GAP=gap}
export function tuneTuck(a){TUCK=a}
export function tuneFist(a,g=FIST_GAP,share=FIST_SHARE){FIST=a;FIST_GAP=g;FIST_SHARE=share}
// One control from a real hand (0) to a cartoon one (1): shorter, thicker,
// rounder digits on a broader palm, with the fine relief fading out. It acts
// on the measurements, so bones, poses and rig stay the same.
const blend=(a,b,s)=>Object.fromEntries(Object.entries(a).map(([k,r])=>[k,r.map((v,i)=>v+(b[k][i]-v)*s)]))
let BASIC={digits:[-.14,-.3,-.36,-.31,-.2],girth:[.36,.4,.4,.46,.56],width:.2,palm:-.12,depth:.12,wrist:-.14,relief:1,head:0,melt:3,back:.22,deep:5.5,lift:.18,plate:-.08,ease:.2,untuck:.7,onset:8,gap:5,web:[16,20,36,.25],early:3,reach:.35}
export function tuneStyle(o){BASIC={...BASIC,...o}}
// Cross sections for the smooth cartoon. Each station is a distance
// in finger links from the tip, with lateral, dorsal and pad radii.
// These drive the same continuous field and joints as the human hand.
const FILM={style:{digits:[-.04,-.17,-.2,-.18,-.12],girth:[.42,.36,.36,.38,.42],width:.13,palm:-.04,depth:.13,wrist:-.2,back:.1,deep:5,melt:4,lift:0,plate:0},
 thumb:{ray:[9,7.5,9.5],metacarpal:[11.6,9.6,12],mcp:[11,9.6,11.4],shaft:[10.3,9.3,10.6],dip:[9.7,8.7,10],pad:[9,8,9.4],taper:[8.5,7.5,8.9],cap:[7.4,6.5,7.7]},
 finger:{mcp:[10.7,9.8,10.7],shaft:[10.1,9.4,10.1],pip:[9.5,8.9,9.6],middle:[8.9,8.3,9.1],dip:[8.3,7.7,8.7],pad:[7.8,7.1,8.3],cap:[6.7,6,7.1]},
 // One line per digit: place (0 the tip, 1 the end joint, 2 the next, 3 the knuckle), half width, back, pad.
 lines:[
  [[0,0,.4,-.4],[.04,3.6,3.7,3],[.09,5.3,5.1,4.9],[.16,6.7,6.2,6.5],[.25,7.8,7,7.9],[.36,8.7,7.6,9],[.5,9.4,8,9.8],[.7,9.95,8.3,10.2],[1,10.4,8.7,10.4],[1.5,11,9.4,11],[2,11.1,9.2,10.6],[2.4,10.2,7.6,9.4],[3,7,5,7]],
  [[0,0,.3,-.3],[.04,3.3,3.2,2.9],[.09,4.8,4.5,4.6],[.16,5.9,5.4,6],[.25,6.75,6.1,7.1],[.36,7.3,6.5,8],[.5,7.75,6.9,8.6],[.7,8.2,7.3,8.9],[1,8.8,7.9,9],[1.5,9.7,8.7,9.6],[2,10.4,9.1,10.1],[2.5,10.6,7.8,9],[3,9,3.8,6.2]]],
 join:5.5,nail:{wide:4.7,root:-6.2,free:2.2,high:6.5,heel:4,smile:3,arch:.7}}
const lerpStyle=(base,round,t)=>Array.isArray(base)?base.map((v,i)=>lerpStyle(v,round[i],t)):base+(round-base)*t
function styled(p,s,STYLE){
 if(!s)return p
 return {...p,digits:p.digits.map((v,d)=>v*(1+STYLE.digits[d]*s)),girth:p.girth.map((v,d)=>v*(1+STYLE.girth[d]*s)),
  width:p.width*(1+STYLE.width*s),palm:p.palm*(1+STYLE.palm*s),depth:p.depth*(1+STYLE.depth*s),wrist:p.wrist*(1+STYLE.wrist*s),
  anatomy:{...p.anatomy,stylize:s,plate:(p.anatomy.plate??1)*(1+STYLE.plate*s)},foldDepth:(p.foldDepth??1)*(1-.92*s),traceMix:(p.traceMix??1)*(1-s)}
}
// Fill in what follows from the number of fingers: each one's length by its
// place in the hand, and a palm wide enough to carry them side by side.
function populate(p){
 const n=p.creature.fingers,last=(row,d)=>row[Math.min(d,n)]
 const digits=p.digits.map((v,d)=>d?last(p.digits,d)*reachOf(n,Math.min(d,n)):v),girth=p.girth.map((_,d)=>last(p.girth,d))
 const scale=p.size/185,size=p.size/(88*p.palm+97*digits[2])
 const width=palmWidth(n,p.width,Math.max(...girth.slice(1,n+1))*scale,size)
 return {...p,digits,girth,width,wrist:p.wrist*(p.width/width)**(width<p.width?.2:.5)}
}
// A thin pad can still hang above the palm even at full curl.
// Find the missing travel against this hand's palm.
// Bend within the finger's own plane, preserving lengths and nail attitude.
// The small overlap is taken up by the paired flesh fields below.
function seatPad(nodes,top,field,R,load,stop){
 const normal=axis(nodes[0],nodes[1]).cross(axis(nodes[1],nodes[2]))
 if(normal.lengthSq()<.01)return
 normal.normalize()
 const gap=()=>{
  let g=Infinity
  for(let j=0;j<=6;j++){
   const p=mix(nodes[2],nodes[3],j/6)
   g=Math.min(g,field.distance(p.x,p.y,p.z)-(7.65-.84*j/6)*R)
  }
  return g
 }
 const bend=angle=>{
  for(const [k,share] of [[0,.32],[1,.68]]){
   for(let i=k+1;i<=3;i++)nodes[i].sub(nodes[k]).applyAxisAngle(normal,angle*share).add(nodes[k])
  }
  top.applyAxisAngle(normal,angle)
 }
 let distance=gap()
 const target=distance+load*(.91*stop-distance)
 const reach=nodes[1].distanceTo(nodes[3])
 for(let i=0;i<10&&distance>target+.02*R;i++){
  const angle=Math.min(.03,(distance-target)/reach)
  bend(angle)
  const next=gap()
  if(next>=distance){bend(-angle);break}
  distance=next
 }
}
// Leave the palm unsampled until someone asks. The live hand never does.
let LAZY=false
export function tuneLazy(on){LAZY=on}
export function layout(profile,side,pose,bends,joint,state,drive){
 const film=profile.creature?0:(profile.anatomy?.film??0)
 const cartoon=film+(1-film)*(profile.anatomy?.stylize??0)
 const STYLE=film?{...BASIC,...Object.fromEntries(Object.entries(FILM.style).map(([k,v])=>[k,lerpStyle(BASIC[k],v,film/cartoon)]))}:BASIC
 profile=styled(profile,cartoon,STYLE)
 if(profile.creature)profile=populate({...profile,creature:creature(profile.creature)})
 // The scanner's width calibrates the whole hand. These relative
 // adjustments belong to this solve only, never to the saved scan.
 const opt=anatomy(profile.anatomy),armBreadth=profile.width
 if(opt.palmWidth!==1)profile={...profile,width:profile.width*opt.palmWidth}
 const snug=(...ds)=>profile.creature?0:(1-Math.min(1,STYLE.onset*cartoon))*ramp(SNUG.from,1,Math.min(...ds.map(d=>bends?.[d]??(pose==='curl'?1:0))))
 const grip=!!state,wide=pose==='landscape',classic=pose==='classic'
 const thumbSpread=bends?.[5]??0,indexBend=bends?.[1]??0
 if(bends?.length>5)bends=bends.slice(0,5)
 const flip=side==='right'?-1:1
 const size=profile.size/(88*profile.palm+97*profile.digits[2])
 const held=grip||pose==='point'?placed(GRIPS[pose]):null,ref=held??{arm:ARM,palm:PALM},loosened=pose==='classic'?placed(GRIPS.loose):null
 const scale=profile.size/185
 const width=grip?(wide?state.device.h:state.device.w):0
 const reach=pose==='reach'?profile.gripFit:null
 const anchor=grip?new Vector3(-.5*(wide?150.2:72.7),0,-4):new Vector3()
 const offset=grip?new Vector3(-width*.5+(reach?.inset||0),classic?state.offset:reach?.height||0,-state.device.t*.5):new Vector3()
 const arm=ref.arm,W=arm[0]
 const along=axis(arm[1],W),across=axis(ref.palm[0][0],ref.palm[3][0])
 const normal=across.clone().cross(along).normalize()
 across.crossVectors(along,normal).normalize()
 function project(p){
  if(!grip)return new Vector3(p.x*profile.width,p.y*profile.palm,p.z*profile.depth).multiplyScalar(size)
  const delta=p.clone().sub(anchor)
  const out=delta.clone().multiplyScalar(1+.48*(scale-1))
  out.addScaledVector(across,delta.dot(across)*(profile.width-1)*.64)
  out.addScaledVector(along,delta.dot(along)*(profile.palm-1)*.52)
  out.addScaledVector(normal,delta.dot(normal)*(profile.depth-1)*.57)
  if(reach)out.applyAxisAngle(Y,-(reach.roll??0)).applyAxisAngle(Z,reach.angle)
  return out.add(offset)
 }
 const human=!profile.creature
 const scan=profile.scanShape,rest=human?REST:null
 const palm=ref.palm.map(row=>row.map((p,j)=>{
  const q=project(p)
  const band=(scan?.bands[j]??1)*(grip||!rest?1:rest.bands[j])
  if(band!==1)q.addScaledVector(across,q.clone().sub(project(W)).dot(across)*(band-1)*(grip?.62:1))
  return q
 }))
 // Fewer fingers share the places of four, so no gap or knuckle is left.
 const beast=profile.creature,count=beast?.fingers??4,fewer=count<4
 const lost=d=>!!beast&&(d?d>count:!beast.thumb),ray=i=>beast?rayOf(count,i):i+1
 const between=(row,c)=>{const i=Math.max(0,Math.min(row.length-2,Math.floor(c)));return mix(row[i],row[i+1],c-i)}
 if(fewer){
  const was=palm.map(row=>row.map(p=>p.clone())),p=PLACES[count],from=count>1?p[1]:2.05,to=count>1?p[count]:2.95
  for(const i of [0,1,2,3])for(const j of [0,1,2])palm[i][j]=between(was.map(r=>r[j]),from+(to-from)*i/3-1)
 }
 // The heel tapers into the wrist. Carry the little-finger edge upward
 // to avoid a separate spherical bump at the first palm station.
 palm[3][0].addScaledVector(across,-2.2*scale*profile.width)
 // It follows the root of the little finger where that has been moved.
 const inset=scan?.roots?.[4][0]??0
 // A hand can bring its own edge. Otherwise it follows from the width.
 const edge=grip?[0,0,0]:scan?.edge??(rest?rest.edge.map((v,j)=>v+rest.wider[j]*(profile.width-1)):[0,0,0])
 palm[3][0].addScaledVector(across,edge[0]*scale)
 palm[3][1].addScaledVector(across,(4.4*profile.width+.35*inset+edge[1])*scale)
 palm[3][2].addScaledVector(across,(4.2*profile.width+.75*inset+edge[2])*scale)
 const fore=arm.map(project)
 if(reach)for(const p of fore.slice(1))p.sub(fore[0]).applyAxisAngle(Z,reach.wrist).add(fore[0])
 const wrist=fore[0],long=axis(fore[1],wrist),cross=axis(palm[0][0],palm[3][0])
 const up=cross.clone().cross(long).normalize()
 cross.crossVectors(long,up).normalize()
 const release=classic?1-state.strength:0
 const motor=recruitment(pose,bends,drive,profile,state)
 const active=motor.contact?null:forward(pose,bends,0,bends?joint:null,motor)
 if(active)bends=motor.fingers.map(f=>f.travel[0])
 // Unopposed thumbs sit higher and closer to the plane of the palm.
 // Roll this correction off during opposition, preserving every link.
 const open=active?1-ramp(.07,.69,bends?.[0]??(pose==='curl'?1:pose==='relax'?.41:0)):0
 const X=new Vector3(1,0,0)
 const tops=[],heads=[]
 const roots4=beast&&active?[1,2,3,4].map(d=>project(active[d].nodes[0].clone())):null
 const rows=Array.from({length:5},(_,d)=>{
  const turn=[0,-.147,.014,.069,.056][d]*ramp(.3,.76,bends?bends[d]:pose==='curl'?1:0)
  let pts,top
  if(active){
   pts=active[d].nodes
   // A creature's fingers all face straight back, so claws sit on their middle.
   top=(d&&profile.creature?new Vector3(0,.05,-1).normalize():NAILS[d].clone()).applyQuaternion(active[d].rotations.at(-1)).applyAxisAngle(Y,turn)
   if(!d&&pose!=='point')oppose(pts,top,bends?.[0]??(pose==='curl'?1:pose==='relax'?.41:0))
   if(!d&&thumbSpread&&pose!=="point")spreadThumb(pts,top,thumbSpread,bends?.[0]??0,indexBend)
  }else{
   pts=held.nodes[d].map(p=>p.clone())
   top=held.nails[d].clone()
   if(classic){
    pts=pts.map((p,k)=>p.lerp(loosened.nodes[d][k],release))
    top.lerp(loosened.nails[d],release).normalize()
   }
  }
  const base=pts[0],root=roots4&&d?between(roots4,PLACES[count][Math.min(d,count)]-1):project(base)
  // The roots stand nearly level.
  if(roots4&&d)root.y+=(roots4.reduce((a,q)=>a+q.y/4,0)-root.y)*.6
  const loose=active?1-ramp(.08,.74,bends?.[d]??(pose==='curl'?1:pose==='relax'?.33:0)):0
  // The finger flexion axes are oblique, so curling digits converge on
  // the scaphoid and a fist closes without gaps. Tilt each flexion plane
  // about the metacarpal axis at the MCP. All children and the nail follow.
  if(d&&active&&loose<1){
   const a=FINGER_CONVERGE[d]*(1-loose)
   for(const p of pts.slice(1))p.sub(pts[0]).applyAxisAngle(Y,a).add(pts[0])
   top.applyAxisAngle(Y,a)
  }
  // Deviations are local hinge rotations. Every child and its nail
  // follow the parent. Reduce lateral freedom as the finger flexes.
  if(d&&loose&&!beast&&scan?.deviation){
   for(let k=1;k<=2;k++){
    const pivot=pts[k],splay=loose*(scan.deviation[d-1][k-1])
    for(let j=k+1;j<pts.length;j++)
     pts[j].sub(pivot).applyAxisAngle(Z,splay).add(pivot)
    top.applyAxisAngle(Z,splay)
   }
  }
  if(!d&&active&&scan?.thumbBend){
   const tilt=scan.thumbBend*open
   pts[2].sub(pts[1]).applyAxisAngle(Z,tilt).add(pts[1])
   top.applyAxisAngle(Z,tilt)
  }
  let fan=active?(scan?.fan[d]??0)*(1-ramp(.04,.68,bends?.[d]??(pose==='curl'?1:pose==='relax'?.44:0))):0
  if(beast)fan+=((d?aimOf(count,Math.min(d,count),beast.spread):0)-beast.splay[d])*(d?1-ramp(.1,.9,bends?.[d]??0):open)
  if(grip&&!classic){
   if(d===0)fan=Math.atan2(state[side+'Thumb']-6,41)
   else fan=reach?.fan[d-1]||0
  }
  if(active&&scan?.roots){
   const w=d?1-ramp(.04,.68,bends?.[d]??(pose==='curl'?1:pose==='relax'?.44:0)):open
   const by=scan.roots[d];root.x+=by[0]*scale*w;root.y+=by[1]*scale*w
  }
  // A person's first link starts at the knuckle joint itself and is as long as
  // the bone, so the finger turns about its own root. A creature keeps the
  // shorter old guides: its knuckle bends about a point inside the palm, behind
  // the root. Swing the root around it, so a fist gets its full first link.
  if(d&&active&&!grip&&pose!=='point'){
   const dir=axis(pts[0],pts[1]),a=Math.atan2(-dir.z,dir.y),b=(beast?KNUCKLE[d]:PIVOT[d])*size*profile.digits[d]
   heads[d]={p:root.clone(),b,t:0}
   const t=Math.max(0,Math.abs(a)-.15),sgn=Math.sign(dir.z)
   root.y+=b*(Math.cos(t)-1);root.z+=sgn*b*Math.sin(t)
   heads[d].p.y-=b;heads[d].t=ramp(.2,1.1,t)
  }
  if(fan)top.applyAxisAngle(Z,fan)
  // An open finger also rests turned about its own length: the little one by
  // some 9 degrees, its pad toward the thumb (Tan 2008). scan.roll adds to that,
  // index to little, pad toward the thumb positive. A fist keeps its own.
  const twist=d&&active&&!grip&&!beast?(scan?.roll?.[d-1]??0)*(1-ramp(.04,.68,bends?.[d]??(pose==='curl'?1:pose==='relax'?.44:0))):0
  if(twist)top.applyAxisAngle(pts.at(-1).clone().sub(base).applyAxisAngle(Y,turn).applyAxisAngle(Z,fan).normalize(),-twist)
  tops.push(top)
  const nodes=pts.map(p=>{
   const delta=p.clone().sub(base).applyAxisAngle(Y,turn).applyAxisAngle(Z,fan)
   if(reach)delta.applyAxisAngle(Z,reach.angle)
   return root.clone().add(delta.multiplyScalar(size*profile.digits[d]))
  })
  return nodes
 })
 const chains=supports(profile,rows,false,1-open)
 // The thumb's palm bone keeps the length it has in the open hand. The older
 // guides bring its knuckle up to 8 mm too close while the thumb crosses the palm.
 if(human&&active&&!grip&&pose!=='point'){
  const g=forward('custom',[0,0,0,0,0])[0].nodes,cmc=project(CMC),r=project(g[0]),by=scan?.roots?.[0]??[0,0]
  r.x+=by[0]*scale;r.y+=by[1]*scale
  const dir=g[1].clone().sub(g[0]).applyAxisAngle(Z,scan?.fan[0]??0).normalize()
  r.addScaledVector(dir,-.23*(chains[0].lengths[0]-g[0].distanceTo(g[1])*size*profile.digits[0]))
  const out=chains[0].nodes[0].clone().sub(cmc),length=out.length()
  for(const p of chains[0].nodes)p.addScaledVector(out,r.distanceTo(cmc)/length-1)
 }
 // The bones of a missing digit ride along inside its neighbour.
 const follow=()=>{for(const [d,to] of [[0,1],[2,count],[3,count],[4,count]])if(lost(d)){
  chains[d]={...chains[to],nodes:chains[to].nodes.map(p=>p.clone()),lengths:chains[to].lengths.slice()};tops[d]=tops[to].clone()
  if(d)heads[d]=heads[to];else chains[0].nodes.forEach(p=>p.addScaledVector(cross,-.5))
 }}
 follow()
 const girth=beast?[1.036,1,1,1,1]:[1.036,1,1.03,.943,.826]
 // The thumb's distal phalanx and nail are clearly broader than a finger's.
 // Its base stays close to the index so the first web keeps its saddle.
 const tipWidth=[1.11,1,1,1,1].map(w=>w*opt.tipTaper)
 // The opposed thumb rests on the curled fingers rather than through them.
 // Move it rigidly until the swept digit envelopes (the same samples as the
 // pose guard) clear by a small gap. A first pass pivots the whole ray at
 // the carpometacarpal joint before the thenar is built. A second pass,
 // after the curled pads have cleared the palm, pivots at the MCP only.
 const settle=!lost(0)&&active&&!grip&&pose!=='point'&&ramp(.2,1,bends?.[0]??(pose==='curl'?1:0))>0
 // The guard's own distance between the thumb and the fingers.
 const crowded=()=>{
  const row=i=>{
   const n=chains[i].nodes,w=scale*profile.girth[i]*girth[i]*tipWidth[i]*(scan?.taper[i][2]??1),out=[]
   for(let l=0;l<n.length-1;l++)for(let j=l?1:4;j<=8;j++){const u=j/8,k=l+(i?0:1);out.push([n[l].clone().lerp(n[l+1],u),(k===0?9.05:k===1?8.57-1.05*u:(7.46-.81*u)*opt.pads)*w])}
   return out
  }
  const own=row(0)
  return [1,2,3,4].some(i=>row(i).some(([p,r])=>own.some(([q,s])=>p.distanceTo(q)<r+s+1.45*scale)))
 }
 function clearThumb(atMCP,palmField=null,settleJoint=0,lift=false){
  const R=chains.map((_,d)=>profile.girth[d]*girth[d]*tipWidth[d]*scale*(scan?.taper[d][2]??1))
  const samples=(d)=>{
   const {nodes}=chains[d],row=[]
   for(let l=0;l<nodes.length-1;l++){
    const k=l+(d===0?1:0)
    for(let j=l?1:4;j<=8;j++){
     const u=j/8,r=k===0?9.05:k===1?8.57-1.05*u:(7.46-.81*u)*opt.pads
     // The pulp sits palmar of the distal axis, as the bulb part does.
     const pulp=l===nodes.length-2?-.94*R[d]*Math.min(1,u/.64):0
     row.push([nodes[l].clone().lerp(nodes[l+1],u).addScaledVector(tops[d],pulp),r*R[d]])
    }
   }
   return row
  }
  const fingers=[1,2,3,4].flatMap(samples)
  const target=(THUMB_GAP+(WRAP.gap-THUMB_GAP)*wrap+(SNUG.gap-WRAP.gap)*snug(0,1,2)+STYLE.gap*Math.min(1,2*cartoon)*(1-wrap))*scale
  // Gaps are measured against the target so the palm, a smooth surface,
  // can use a smaller allowance than the separately swept digits.
  const contacts=()=>{
   const out=[],row=samples(0)
   for(const [a,r] of row)for(const [b,s2] of fingers)out.push([a,a.clone().sub(b),a.distanceTo(b)-r-s2])
   if(palmField)for(const [a,r] of row.slice(5)){
    const f=(x,y,z)=>palmField.distance(x,y,z),e=.25*scale,d=f(a.x,a.y,a.z)
    const n=new Vector3(f(a.x+e,a.y,a.z)-d,f(a.x,a.y+e,a.z)-d,f(a.x,a.y,a.z+e)-d)
    out.push([a,n,d-.92*r+target-3.2*scale])
   }
   return out
  }
  const gap=()=>contacts().reduce((m,c)=>Math.min(m,c[2]),Infinity)
  // Bend one joint towards the fingers until the thumb comes to rest.
  if(settleJoint){
   const j=settleJoint,q=chains[0].nodes,p=q[j].clone(),u=axis(p,q[j+1]),n=u.clone().cross(up.clone().negate()).normalize()
   const turn=a=>{for(const x of q.slice(j+1))x.sub(p).applyAxisAngle(n,a).add(p);tops[0].applyAxisAngle(n,a)}
   const least=Math.min(gap(),target),stepped=.04
   let total=0
   while(total<(WRAP.rest+(SNUG.rest-WRAP.rest)*snug(0,1,2))*ramp(WRAP.seat,1,wrap)&&axis(q[j-1],p).angleTo(axis(p,q[j+1]))<WRAP.flex){turn(stepped);if(gap()<least||human&&crowded()){turn(-stepped);break}total+=stepped}
   return
  }
  const t=chains[0].nodes,pivot=atMCP?t[0].clone():project(CMC)
  // Resolve like a contact: each overlapping pair pushes its thumb sample
  // out along the separating direction. Sum those pushes as a torque about
  // the pivot and take a bounded rigid rotation. At the base, a small
  // palmar translation within the play of the trapeziometacarpal capsule
  // absorbs pushes that pass through the pivot.
  const turn=(n,a)=>{for(const p of t)p.sub(pivot).applyAxisAngle(n,a).add(pivot);tops[0].applyAxisAngle(n,a)}
  const shift=a=>{for(const p of t)p.addScaledVector(up,a)}
  // First prefer the smallest rigid steps that keep the thumb across the
  // fingers: lift palmar, swing about the palm normal or, at the base,
  // shift palmar. Take whichever opens the narrowest gap most.
  let m=gap(),spin=0
  // At its knuckle a thumb turns only so far for a little more room.
  const most=atMCP&&human?Math.max(.1,3*(target-m)/t[0].distanceTo(t[1])):Infinity
  for(let k=0;k<40&&m<target;k++){
   const hinge=axis(pivot,t.at(-1)).cross(up).normalize()
   const step=Math.min(.06,Math.max(.012,(target-m)/pivot.distanceTo(t.at(-1))))
   let best=null
   const moves=lift?[[hinge,step]]:[[hinge,step],[up,step],[up,-step]]
   if(!atMCP)moves.push([null,.6*scale])
   for(const [n,a] of moves){
    if(n)turn(n,a);else shift(a)
    const g=gap()
    if(n)turn(n,-a);else shift(-a)
    if(!best||g>best[2])best=[n,a,g]
   }
   if(best[2]<=m||spin+step>most)break
   spin+=step
   if(best[0])turn(best[0],best[1]);else shift(best[1])
   m=best[2]
  }
  // A thumb wedged between curled fingers can trap those steps in a local
  // minimum. Then resolve like a contact instead.
  let moved=0
  for(let k=0;k<60&&m<target;k++){
   const torque=new Vector3(),push=new Vector3()
   let worst=Infinity,lever=0
   for(const [a,dir,g] of contacts()){
    if(g<worst)worst=g
    if(g>=target)continue
    const n=dir.normalize(),depth=target-g
    const arm=a.clone().sub(pivot)
    torque.addScaledVector(arm.clone().cross(n),depth)
    push.addScaledVector(n,depth)
    lever=Math.max(lever,arm.length())
   }
   m=worst
   if(worst>=target)break
   const step=Math.min(.05,(target-worst)/Math.max(lever,10*scale))
   if(spin+step>most)break
   spin+=step
   if(torque.lengthSq()>1e-9){
    const n=torque.normalize()
    for(const p of t)p.sub(pivot).applyAxisAngle(n,step).add(pivot)
    tops[0].applyAxisAngle(n,step)
   }
   if(!atMCP&&moved<6*scale&&push.lengthSq()>1e-9){
    const d=Math.min(.5*scale,6*scale-moved)
    push.normalize().multiplyScalar(d);moved+=d
    for(const p of t)p.add(push)
   }
  }
  if(lift)for(let k=0;k<25&&crowded();k++)turn(axis(pivot,t.at(-1)).cross(up).normalize(),.012)
 }
 // The bend track stops near DIP 40 degrees, a hook. Roll a closing fist
 // further in each finger's flexion plane, children and nail following.
 // Most of the roll is distal: past about 85 degrees the palmar PIP fold
 // changes pattern in one step. Roll each finger only as far as its
 // envelope keeps clear of its neighbours, so curled pads stay separate
 // surfaces. Palm clearance later opens any pad that reaches the palm.
 if(active&&!grip&&pose!=='point')for(let d=1;d<5;d++){
  const close=FIST_SHARE[d]*unit(-.08+1.08*(bends?.[d]??(pose==='curl'?1:0)))**(d===1?WRAP.index:1)
  if(!close)continue
  const {nodes}=chains[d],rest=nodes.map(p=>p.clone()),top0=tops[d].clone()
  const plane=nodes[2].clone().sub(nodes[1]).cross(nodes[1].clone().sub(nodes[0]))
  if(plane.lengthSq()<1e-6)continue
  plane.normalize()
  // The fingertips tuck under last, once the fist is almost closed.
  const turns=FIST[d].map((a,k)=>(d===1&&human?a+(SNUG.alone[k]-a)*(1-Math.min(1,STYLE.onset*cartoon)):a)+(k===2?TUCK[d]*ramp(.83,1,close)*(1-STYLE.untuck*Math.min(1,STYLE.onset*cartoon)):k===1?-STYLE.ease*Math.min(1,STYLE.onset*cartoon):0)),tight=d===1?snug(1,2):snug(d)
  // The thumb presses the index down. Without it the index stays a little higher.
  const pressed=d===1&&tight?snug(0):1,goal=SNUG.rolls[d].map((a,k)=>pressed<1?SNUG.free[k]+(a-SNUG.free[k])*pressed:a)
  if(tight)turns.forEach((a,k)=>turns[k]=a+(goal[k]-a)*tight)
  // A finger that is short for its thickness folds less, skin meets skin sooner.
  // The index comes closest to the guard's joint limit, so it alone needs this.
  if(d===1&&human)turns[1]-=tight*Math.max(0,ROOM.stout*(profile.girth[d]*LENGTHS[d]/profile.digits[d]-1)-.03)
  // Use the same tip width as the final clearance test. Using the
  // shaft width here can cancel an entire curl on a tapered finger.
  const R=k=>profile.girth[k]*girth[k]*tipWidth[k]*scale
  const envelope=(k,from)=>{
   const out=[],n=chains[k].nodes
   for(let l=from;l<n.length-1;l++)for(let j=l?1:4;j<=8;j++){
    const u=j/8,r=l===0?9.05:l===1?8.57-1.05*u:(7.46-.81*u)*opt.pads
    out.push([n[l].clone().lerp(n[l+1],u),r*R(k)])
   }
   return out
  }
  const roll=s=>{
   nodes.forEach((p,i)=>p.copy(rest[i]));tops[d].copy(top0)
   for(let k=0;k<3;k++){
    const pivot=nodes[k].clone(),a=-turns[k]*close*s
    for(const p of nodes.slice(k+1))p.sub(pivot).applyAxisAngle(plane,a).add(pivot)
    tops[d].applyAxisAngle(plane,a)
   }
  }
  const gap=()=>{
   let m=Infinity
   const own=envelope(d,1)
   for(const k of [d-1,d+1])if(k>0&&k<5)for(const [b,s2] of envelope(k,0))for(const [a,r] of own)
    m=Math.min(m,a.distanceTo(b)-r-s2)
   return m
  }
  const need=Math.min(gap(),FIST_GAP*scale)
  let lo=0,hi=1
  roll(1)
  if(gap()<need){
   for(let i=0;i<8;i++){const mid=(lo+hi)/2;roll(mid);if(gap()>=need)lo=mid;else hi=mid}
   roll(lo)
  }
 }
 // Closing fingers lean towards each other, but only as far as there is room.
 // The pose guard wants 1.45 mm between their swept envelopes (limits.js), and
 // a hand that is broader in the finger or narrower in the palm than the
 // default one has less. Turn such a finger back about its knuckle.
 if(human&&active&&!grip&&pose!=='point')for(const [d,k] of [[1,2],[3,2],[4,3]]){
  const {nodes}=chains[d],swept=i=>{
   const out=[],n=chains[i].nodes,R=profile.girth[i]*girth[i]*tipWidth[i]*scale
   for(let l=0;l<n.length-1;l++)for(let j=l?1:4;j<=8;j++){
    const u=j/8,r=l===0?9.05:l===1?8.57-1.05*u:(7.46-.81*u)*opt.pads
    out.push([n[l].clone().lerp(n[l+1],u),r*R*(scan?.taper[i][2]??1)])
   }
   return out
  }
  const mate=swept(k)
  for(let i=0,total=0;i<ROOM.steps&&Math.abs(total)<ROOM.most;i++){
   let m=Infinity,near=null
   for(const [a,r] of swept(d))for(const [b,q] of mate){const g=a.distanceTo(b)-r-q;if(g<m){m=g;near=[a,b]}}
   if(m>=1.45*scale)break
   const [a,b]=near,lever=long.clone().cross(a.clone().sub(nodes[0])).dot(a.clone().sub(b).normalize())
   if(Math.abs(lever)<ROOM.lever*scale)break
   const turn=Math.max(-.03,Math.min(.03,(ROOM.gap*scale-m)/lever)),p0=nodes[0].clone()
   for(const p of nodes.slice(1))p.sub(p0).applyAxisAngle(long,turn).add(p0)
   tops[d].applyAxisAngle(long,turn);total+=turn
  }
 }
 // Across a fist the thumb lies on the middle links of the index and middle
 // fingers. Turn each of its three links towards that rest, joint by joint,
 // so lengths hold. Vectors are in the hand's frame: across, along, palmar.
 const wrap=settle?ramp(WRAP.from,1,Math.min(...[0,1,2].map(d=>bends?.[d]??(pose==='curl'?1:0))))*(1-Math.max(0,thumbSpread)):0
 if(wrap){
  const t=chains[0].nodes,C=project(CMC),tight=snug(0,1,2),goal=k=>tight?WRAP[k].map((a,i)=>a+(SNUG[k][i]-a)*tight):WRAP[k],vec=([a,b,c])=>cross.clone().multiplyScalar(a).addScaledVector(long,b).addScaledVector(up,c).normalize()
  // It first swings out from the palm beside the index finger, then across,
  // so it passes over the fingers and never between or under them.
  const out=ramp(0,WRAP.turn,wrap),over=ramp(WRAP.turn,1,wrap),toward=(a,b,x)=>a.clone().applyQuaternion(new Quaternion().slerp(new Quaternion().setFromUnitVectors(a,b),x))
  const aim=(from,pivot,moved,via,goal)=>{
   const q=new Quaternion().setFromUnitVectors(from,over?toward(vec(via),vec(goal),over):toward(from,vec(via),out))
   for(const p of moved)p.sub(pivot).applyQuaternion(q).add(pivot)
   tops[0].applyQuaternion(q)
  }
  aim(axis(C,t[0]),C.clone(),t,WRAP.via[0],goal('ray'))
  aim(axis(t[0],t[1]),t[0].clone(),t.slice(1),WRAP.via[1],goal('first'))
  aim(axis(t[1],t[2]),t[1].clone(),t.slice(2),WRAP.via[2],goal('last'))
  const u=axis(t[1],t[2]),flat=p=>p.addScaledVector(u,-u.dot(p)).normalize(),a=flat(tops[0]),b=flat(vec(goal('nail')))
  a.applyAxisAngle(u,wrap*Math.atan2(a.clone().cross(b).dot(u),a.dot(b)))
 }
 // Once it lies across the fingers the thumb only lifts over them. A long index
 // finger can trap one that swings aside, and changing over is a jump.
 if(settle)clearThumb(false,null,0,human&&wrap>WRAP.turn)
 if(wrap)clearThumb(true,null,1)
 const obstacle=grip?deviceField(width,wide?state.device.w:state.device.h,state.device.t,state.device.r,flip):null
 const envelopeWidths=()=>chains.map((_,d)=>scale*profile.girth[d]*girth[d]*tipWidth[d]*(scan?.taper[d][2]??1))
 if(grip){
  const widths=envelopeWidths()
  const wristFit=fitWrist(chains,obstacle,widths,state,scale)
  motor.wrist=wristFit
  const center=new Vector3(),shift=v(wristFit.shift)
  for(const c of chains)center.addScaledVector(c.nodes[0],.2)
  const place=p=>p.sub(center).applyAxisAngle(Z,wristFit.roll).add(center).add(shift)
  for(const c of chains)c.nodes.forEach(place)
  for(const row of palm)row.forEach(place)
  fore.forEach(place)
  for(const dir of [along,across,normal,long,cross,up,...tops])dir.applyAxisAngle(Z,wristFit.roll)
  // Anticipatory recruitment based on the required normal load. Keep
  // explicit release and full pressure exact. Share load in landscape.
  const {mass=200,friction=.58}=state.physics??{}
  const requested=state.gripPressure??.65
  const demand=.00980665*mass/(friction*(wide?2:1))
  const squeeze=requested+requested*(1-requested)*.86*ramp(1,10,demand)
  motor.squeeze=squeeze
  const action={...state,gripPressure:squeeze}
  chains.forEach((c,d)=>graspSolve(c,tops[d],obstacle,widths[d],d,motor.fingers[d],action))
  separate(chains,tops,widths,scale,opt.pads,motor,obstacle,cartoon?80:14)
 }
 follow()
 const parts=[],digits=[]
 function add(a,b,r,s,k,dir=null,aspect=1,belly=0){
  const part=sweep(a,b,r*scale,s*scale,k*scale,dir,aspect,belly*scale)
  parts.push(part)
  return part
 }
 const breadth=profile.width,depth=profile.depth
 const fw=profile.wrist*armBreadth*opt.wristWidth,thickness=Math.sqrt(profile.wrist)*depth
 const elbow=at(fore[2],axis(fore[1],fore[2]),33*scale)
 // Only the end of the forearm goes through the palm filter, so the wrist
 // turns without a ring. Farther down the plain shaft takes over.
 const shaft=wrist.distanceTo(elbow),stub=Math.min(.9*shaft,58*scale),girthAt=t=>(16.1+(22*opt.forearm-16.1)*t/shaft)*thickness
 const fore0=sweep(elbow,wrist,22*thickness*opt.forearm*scale,16.1*thickness*scale,0,cross,1.69*fw/thickness)
 add(at(wrist,axis(wrist,elbow),stub),wrist,girthAt(stub),16.1*thickness,8,cross,1.69*fw/thickness)
 // Medial paths follow each metacarpal, from its carpal origin through
 // the palm pads. Their overlap determines the web, independently of bend.
 // A creature's webs hang lower and rounder the farther its fingers stand
 // apart.
 const apart=d=>beast&&d>0&&d<count?Math.max(0,chains[d].nodes[0].distanceTo(chains[d+1].nodes[0])/scale-9.3*(profile.girth[d]*girth[d]+profile.girth[d+1]*girth[d+1])):0
 for(let i=0;i<4;i++){
  const [a,b,c]=palm[i],m=chains[ray(i)].nodes[0]
  const start=at(wrist,cross,[-16,-5,6,17][i]*fw*scale)
  const r=[12.85,13,12.9,11.84][i]*depth
  const t=[13.55,12.95,12.9,12.38][i]*depth
  add(start,a,12.8*thickness,r,8.5,cross,breadth/depth)
  add(a,b,r,t,6.8,cross,breadth/depth)
  add(b,c,t,t*.94,6.3,cross,breadth/depth)
  add(c,m,t*.94,[10.8,11.2,10.45,9.2][i]*depth,4.6,cross,breadth/depth)
  // The distal palmar pads follow the ray and soften before the web.
  const link=chains[ray(i)].nodes
  const distal=at(mix(link[0],link[1],.115),up,4.2*scale)
  add(at(c,up,4.1*scale),distal,8.13*depth,(i===3?6.46:7.12)*depth,4.1,cross,1.16)
  if(i<3){
   const next=chains[ray(i+1)].nodes
   const lift=(grip?1.1:[4.15,5.1,1.45][i])*(1-.35*ramp(.5,.95,bends?.[i+1]??(pose==='curl'?1:0)))
   const point=d=>at(d[0],axis(d[0],d[1]),(5+lift+16*(opt.webbing-1)-.22*apart(ray(i)))*scale)
   add(point(chains[ray(i)].nodes),point(next),6.95*depth,7.16*depth,7.3)
  }
 }
 // A continuous aponeurotic layer bridges the valleys between the rays.
 // Sample three intermediate paths along the transverse arch.
 for(let i=0;i<3;i++){
  const a=palm[i],b=palm[i+1]
  const start=at(wrist,cross,(i-1)*12*fw*scale)
  const path=[start,...a.map((p,j)=>mix(p,b[j],.5)),mix(chains[ray(i)].nodes[0],chains[ray(i+1)].nodes[0],.5)]
  const r=[12.1,13.3,13.2,12.5,8.6]
  for(let k=0;k<4;k++)add(path[k],path[k+1],r[k]*depth,r[k+1]*depth,4.9,cross,1.08*breadth/depth)
 }
 const thumb=chains[0].nodes[0]
 const heel=at(mix(wrist,palm[0][0],.68),up,4.5*scale)
 const pad=at(mix(palm[0][1],thumb,.38),up,3.8*scale)
 // A wide thumb carries the thenar mass outward and the web along
 // with the metacarpal. Preserve the distinct saddle of the first web.
 const mound=(scan?.mound??0)*(.23+.77*open)*scale
 const web=(scan?.web??0)*open*scale
 pad.addScaledVector(cross,-mound*.94)
 heel.addScaledVector(cross,-mound*1.02)
 const bridge=mix(pad,thumb,.55+.19*open)
 const saddle=mix(palm[0][2],chains[1].nodes[0],.42*open)
 const out=axis(thumb,chains[1].nodes[0]).cross(up).normalize()
 if(out.dot(long)<0)out.negate()
 const spread=open*ramp(15,35,-thumb.clone().sub(chains[1].nodes[0]).dot(cross)/scale)
 if(web){
  bridge.addScaledVector(out,web*.76);saddle.addScaledVector(out,web*.9)
 }
 const base=beast||cartoon?PLAIN:BASE,[flesh,stem]=grip?PLAIN.knuckle:base.knuckle
 if(base.mid&&!grip)pad.addScaledVector(long,-base.mid[0]*spread*scale).addScaledVector(cross,-base.mid[1]*spread*scale).addScaledVector(up,base.mid[2]*spread*scale)
 add(heel,pad,12.7*depth*opt.thenar,13.94*depth*opt.thenar,9.35)
 add(pad,thumb,12.8*depth*opt.thenar,flesh*profile.girth[0],8.2)
 if(base.tail&&!grip){
  const [reach,slender,near=0,far=0,soft=6]=base.tail
  add(at(thumb,up,near*spread*scale),at(mix(thumb,chains[0].nodes[1],reach),up,far*spread*scale),flesh*profile.girth[0],slender*profile.girth[0],soft)
 }
 // The first metacarpal itself. The eminence lies in front of it, so without
 // the bone the knuckle of the thumb stands alone with a notch behind it.
 const carpal=at(mix(wrist,thumb,.12),cross,-9*scale)
 const [aside,stout,ends,slim]=base.bone
 const shaftMid=at(mix(carpal,thumb,.52),cross,aside*scale*(.35+.65*open))
 add(carpal,shaftMid,11.2*thickness,11.4*depth*stout,7,null)
 add(shaftMid,thumb,11.4*depth*stout,stem*profile.girth[0],6,null)
 const belly=mix(heel,pad,.33).addScaledVector(cross,-.45*Math.max(mound,0))
 add(mix(heel,pad,.08).lerp(belly,spread),mix(pad,thumb,ends),12.42*depth,11.32*profile.girth[0]*slim,6.25)
 const ra=(8.42-.96*open)*opt.webbing,rb=(8.53-.31*open)*opt.webbing
 if(open>0){
  // The first web turns into the proximal phalanges on both sides.
  // Follow their tangents and distribute the margin over the intervening
  // span, instead of putting an isolated capsule across the saddle.
  const t=chains[0].nodes,f=chains[1].nodes
  const gap=t[0].distanceTo(f[0])/scale
  const lift=(.85+2.35*ramp(30,46,gap))*scale
  // A person's first web bottoms out level with the knuckle of the thumb:
  // 42 mm below the web of the index and middle finger on a 197 mm hand (US
  // Air Force hands of 1970), .47 of the palm's width in nine photographs.
  const [low,ta,tb,thin]=base.web
  const a=mix(bridge,mix(t[0],t[1],.325+.11*spread-ta*spread),open)
  const b=mix(saddle,mix(f[0],f[1],.09+.24*spread-tb*spread),open)
  const u=axis(t[0],t[1]),v=axis(f[0],f[1])
  const reach=Math.min(26,gap*.54)*open*scale
  const c=at(mix(a,b,.31*(1-open)),u,-reach*(.845+.32*spread))
  const e=at(mix(b,a,.31*(1-open)),v,-reach*(1.065-.19*spread))
  const span=lift+web*.84-low*spread*scale
  const path=s=>{
   const m=1-s
   const p=a.clone().multiplyScalar(m*m*m).addScaledVector(c,3*m*m*s)
         .addScaledVector(e,3*m*s*s).addScaledVector(b,s*s*s)
   return p.addScaledVector(out,4*m*s*span*open)
  }
  const r=s=>(ra+(rb-ra)*s+open*(1.18-3.04*Math.sin(s*Math.PI))*opt.webbing)*(1-(1-thin)*spread)
  let prev=a
  for(let i=1;i<=7;i++){
   const next=path(i/7)
   add(prev,next,r((i-1)/7),r(i/7),i===1?6.35:2.33)
   prev=next
  }
 }else add(bridge,saddle,ra,rb,6.35)
 add(at(palm[3][0],up,3.9*scale),at(palm[3][2],up,2*scale),8.65*depth,8.81*depth,6.7)
 // The muscle along the outer edge does not stop at the knuckle: it ends on the
 // side of the little finger's first bone, so the edge runs on without a corner.
 if(base.flank&&!grip){
  const [reach,out,slender,soft]=base.flank,[k,j]=chains[4].nodes,dir=axis(k,j),side=cross.clone().addScaledVector(dir,-dir.dot(cross)).normalize(),on=1-ramp(.04,.68,bends?.[4]??(pose==='curl'?1:pose==='relax'?.44:0))
  if(on)add(at(palm[3][2],up,2*scale),at(mix(k,j,reach*on),side,out*on*scale),8.81*depth,slender*profile.girth[4],soft)
 }
 // The living relief of the palm, in the same frame as the crease map: two
 // eminences around a hollow, and soft pads below the three finger webs.
 const closing=ramp(.3,1,((bends?.[1]??0)+(bends?.[2]??0)+(bends?.[3]??0))/3)
 const mid=chains[2].nodes[0].clone().sub(wrist),py=mid.addScaledVector(cross,-mid.dot(cross)).normalize(),pz=cross.clone().cross(py).normalize()
 if(pz.dot(up)<0)pz.negate()
 const webs=[1,2,3].map(d=>{const q=mix(chains[d].nodes[0],chains[d+1].nodes[0],.5).sub(wrist);return [q.dot(cross)/scale,q.dot(py)/scale]})
 const hump=(u,v,a,b)=>Math.exp(-u*u/(a*a)-v*v/(b*b))
 // In a tight fist the palm folds up under the last three fingertips and
 // fills the hollow there.
 const heap=[1,2,3,4].flatMap(d=>{
  const on=lost(d)?0:snug(d),n=chains[d].nodes,set=(q,t,wide)=>{q.sub(wrist);return t?[[q.dot(cross)/scale,q.dot(py)/scale,t,...wide]]:[]}
  if(!on)return []
  // The pad at the finger's own root folds up between its first and last link.
  return [...set(mix(n[2],n[3],SNUG.under),on*SNUG.heap[d],SNUG.wide),...set(mix(mix(n[0],n[1],.5),mix(n[2],n[3],.5),SNUG.between),on*SNUG.fold[d],SNUG.folds)]
 })
 const relief=(x,y,z)=>{
  const X=x-wrist.x,Y=y-wrist.y,Z=z-wrist.z,W=(X*pz.x+Y*pz.y+Z*pz.z)/scale
  if(W<1)return 0
  const U=(X*cross.x+Y*cross.y+Z*cross.z)/scale,H=(X*py.x+Y*py.y+Z*py.z)/scale
  const flat=k=>1+(OPEN[k]-1)*open
  let r=opt.thenar*((1-open)*RELIEF.thenar*hump(U+21+.22*(H-36),H-36,13,25)+open*OPEN.fill*hump(U+OPEN.at+OPEN.lean*(H-OPEN.mid),H-OPEN.mid,OPEN.wide,OPEN.long))
   +RELIEF.ulnar*flat('ulnar')*hump(U-23,H-34,12,27)-RELIEF.hollow*flat('hollow')*hump(U-2-.12*(H-48),H-48,11,26)
  for(const [u,h] of webs)r+=RELIEF.pads*flat('pads')*hump(U-u,H-h+3,7.5*flat('padWide'),9)
  return (1-cartoon*STYLE.relief)*r*opt.fat*ramp(1,9,W)*(1-.45*closing)*scale
 }
 const smooth=palmEnvelope(parts,scale,3+Math.round(3*cartoon),relief,grip||LAZY),down=axis(wrist,elbow)
 // A phone lies in a palm that was fitted without the wedge, and creatures and
 // cartoon hands have a build of their own.
 const wedged=grip||beast?0:(1-cartoon)*scale,far=88*scale/chains[2].nodes[0].clone().sub(wrist).dot(py)
 // Every step here bends evenly, without corners: in low light a palm shows any straight line in its formula.
 const even=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*t*(t*(6*t-15)+10)},ease=t=>t>=1?1:1-(1-t)**3
 const wedge=(U,H,W)=>{
  const {sheet,side,on,off,thumb,edge,full,to}=WEDGE,u=U/breadth,h=H*far,w=W-sheet[0]*even(sheet[1],sheet[2],Math.abs(u))
  // The edge under the little finger moves with the palm as one piece, so it stays round: widest toward the palm, sloping gently to the back.
  const lift=edge[0]*even(edge[1],edge[2],u)*even(edge[3],edge[4],h)*(1-even(edge[5],edge[6],h)),from=(t,to)=>lift+ease(t)*(to-lift)
  if(w<0)return from(-w/WEDGE.rear,WEDGE.back*even(side[0],side[1],u)*even(on[0],on[1],h)*(1-even(off[0],off[1],h))+WEDGE.snuff*hump(u+27,h-16,10,12))
  const v=28*Math.tanh((u+5)/28)-5,start=WEDGE.from-WEDGE.turn*v
  return from(w/WEDGE.skin,(1-even(thumb[0],thumb[1],.68*(h-8)-.73*(u+12)))*(1-.45*closing)*(WEDGE.dome*hump(u+27,h-35,13,17)+WEDGE.heel*even(start,start+WEDGE.rise,h)*(1-even(full-.36*v,to-.24*v,h))
   -WEDGE.front*hump(0,h-74,1,13)-WEDGE.web*hump(u+31,h-70,10,13)))
 }
 // The line between the knuckles of the thumb and the index finger, and the way
 // out of the web, both in the plane of the palm.
 const flat=p=>{const q=p.clone().sub(wrist);return [q.dot(cross)/scale,q.dot(py)/scale]},[t0,t1]=flat(thumb),[i0,i1]=flat(chains[1].nodes[0]),span=Math.hypot(i0-t0,i1-t1),e0=(i0-t0)/span,e1=(i1-t1)/span
 const [fork,part,past,fw0,fl]=WEDGE.fork,k0=t0+(i0-t0)*part-e1*past,k1=t1+(i1-t1)*part+e0*past
 const leaning=!wedged?smooth:{...smooth,bounds:smooth.bounds.clone().expandByScalar(3*scale),distance(x,y,z){
  const X=x-wrist.x,Y=y-wrist.y,Z=z-wrist.z,U=(X*cross.x+Y*cross.y+Z*cross.z)/scale,H=(X*py.x+Y*py.y+Z*py.z)/scale,d=wedged*wedge(U,H,(X*pz.x+Y*pz.y+Z*pz.z)/scale)
  const a=(U-k0)*e0+(H-k1)*e1,b=(H-k1)*e0-(U-k0)*e1,s=fork*spread*wedged*hump(a,b,fw0,fl),su=-s*e1,sh=s*e0
  return smooth.distance(x-d*pz.x+su*cross.x+sh*py.x,y-d*pz.y+su*cross.y+sh*py.y,z-d*pz.z+su*cross.z+sh*py.z)
 }}
 // The heap fades out above the palm, so the field stays continuous.
 const filtered=!heap.length?leaning:{...leaning,distance(x,y,z){
  const f=leaning.distance(x,y,z),near=1-ramp(9,26,f/scale);if(!near)return f
  const X=x-wrist.x,Y=y-wrist.y,Z=z-wrist.z,W=ramp(1,9,(X*pz.x+Y*pz.y+Z*pz.z)/scale);if(!W)return f
  const U=(X*cross.x+Y*cross.y+Z*cross.z)/scale,H=(X*py.x+Y*py.y+Z*py.z)/scale
  let rise=0;for(const [u,h,t,a,b] of heap)rise+=t*hump(U-u,H-h,a,b)
  return f-rise*W*near*scale
 }}
 // A person's arm has its own shape from the wrist down (forearm.js). How thick
 // the wrist is follows from the hand, and the slider goes from slim to strong.
 const lower=beast||cartoon>=1?null:personArm()
 function personArm(){
  const girth=190.8*Math.hypot(armBreadth*81.5,depth*35.7)/Math.hypot(81.5,35.7),strong=.5+2.6*(opt.forearm-1)
  const round=wristGirth(girth)*(1.44*profile.wrist*opt.wristWidth+Math.sqrt(profile.wrist))/2.44
  return armField(filtered.distance,{from:wrist,to:elbow,cross,up,unit:183/180*scale,wrist:round,most:round*(1.482+.237*strong),
   flat:Math.min(1.9,Math.max(1.1,1.44*Math.sqrt(profile.wrist)*armBreadth*opt.wristWidth/depth)),bone:1.6*opt.wristbone,tendon:.7*opt.tendons,muscle:.2+strong})
 }
 const old=(x,y,z)=>{
  const t=((x-wrist.x)*down.x+(y-wrist.y)*down.y+(z-wrist.z)*down.z)/scale
  if(t<28)return filtered.distance(x,y,z)
  const d=fore0.distance(x,y,z)
  if(t>46)return d
  return d+(filtered.distance(x,y,z)-d)*(1-ramp(28,46,t))
 }
 const armBox=lower&&new Box3().setFromPoints(lower.box().map(p=>new Vector3(...p))).expandByScalar(2*scale)
 const envelope={spec:()=>({palm:filtered.spec(),fore:fore0.spec(),down,wrist,cross,py,pz,scale,webs,
  amount:[RELIEF.thenar*opt.thenar,RELIEF.ulnar,RELIEF.hollow,RELIEF.pads],gain:(1-cartoon*STYLE.relief)*opt.fat*(1-.45*closing)}),join:filtered.join,rate:beast?0:2,bounds:lower?filtered.bounds.clone().union(armBox).union(fore0.bounds):filtered.bounds.clone().union(fore0.bounds),
  distance:!lower?old:!cartoon?lower.distance:(x,y,z)=>{const d=lower.distance(x,y,z);return d+(old(x,y,z)-d)*cartoon}}
 parts.splice(0,parts.length,envelope)
 // The metacarpal heads, left standing as the fingers swing around them.
 // They go on after the palm's smoothing, which would fill their valleys.
 for(let i=0;i<4;i++){
  const head=heads[i+1];if(film===1||!head?.t||lost(i+1))continue
  const m=chains[i+1].nodes[0],w=(HEAD[0]+[0,.3,-.4,-1.2][i])*depth-4*(1-head.t)-STYLE.head*2*cartoon,p=at(head.p,up,(STYLE.deep*cartoon-HEAD[1])*scale)
  add(at(p,long,-HEAD[3]*scale),p,w-HEAD[4],w,HEAD[2]+STYLE.melt*cartoon,cross,1)
  add(p,m,w,w-.6,HEAD[2]+STYLE.melt*cartoon,cross,1)
 }
 const palmField=solid(parts.slice())
 const clench=active&&!grip&&pose!=='point'&&!joint?snug(1,2,3,4):0
 // The thumb blends into its own copy of the palm. Thumb and fingers
 // then meet with a hard minimum, so a thumb laid across curled fingers
 // touches them without a smooth-union web.
 if(THUMB_GROUP)for(const p of parts.slice())parts.push({...p,group:1})
 for(const [d,{nodes}] of chains.entries()){
  const R=profile.girth[d]*girth[d]*tipWidth[d]*scale*(scan?.taper[d][2]??1)
  // Keep a curling pad from welding to the thenar eminence. Open the
  // intermediate hinge toward the palm normal until its distal envelope
  // clears the palm field. Rotate all descendants, including the nail.
  if(!grip&&d&&pose!=='point'){
   if(clench&&!lost(d))seatPad(nodes,tops[d],palmField,R,clench,FIST_PALM[d]*Math.min(scale,R))
   const pivot=nodes[1],tip=nodes[3]
   const dir=axis(pivot,tip)
   if(dir.dot(long)<0){
    const rot=dir.clone().cross(up).normalize()
    for(let k=0;k<9;k++){
     let gap=100
     for(let j=0;j<=6;j++){
      const p=mix(nodes[2],tip,j/6)
      gap=Math.min(gap,palmField.distance(p.x,p.y,p.z)-(7.65-.84*j/6)*R)
     }
     const rest=1.65+(FIST_PALM[d]-1.65)*FIST_SHARE[d]*ramp(FIST_FROM,1,bends?.[d]??(pose==='curl'?1:0))
     if(gap>rest*scale)break
     const angle=Math.max(.004,Math.min(.05,((rest+.11)*scale-gap)/pivot.distanceTo(tip)))
     for(const node of nodes.slice(2))node.sub(pivot).applyAxisAngle(rot,angle).add(pivot)
     tops[d].applyAxisAngle(rot,angle)
    }
   }
  }
 }
 follow()
 const shut=d=>lost(d)?0:grip||pose==='point'?0:ramp(.6,.9,bends?.[d]??(pose==='curl'?1:0))
 // Full pads on a large hand can still crowd here. Swing the outer finger of
 // a crowded pair sideways from its knuckle until both have their room.
 if(active&&!grip&&pose!=='point')for(const [d,k] of [[1,2],[4,3]]){
  if(!(unit(bends?.[d]??(pose==='curl'?1:0))>.6))continue
  const row=i=>{
   const n=chains[i].nodes,w=scale*profile.girth[i]*girth[i]*tipWidth[i]*(scan?.taper[i][2]??1),out=[]
   for(let l=0;l<n.length-1;l++)for(let j=l?1:4;j<=8;j++){const u=j/8;out.push([n[l].clone().lerp(n[l+1],u),(l===0?9.05:l===1?8.57-1.05*u:(7.46-.81*u)*opt.pads)*w])}
   return out
  }
  for(let i=0;i<12;i++){
   let short=0,a,b
   for(const [p,r] of row(d))for(const [q,s] of row(k)){const x=r+s+1.5*scale-p.distanceTo(q);if(x>short){short=x;a=p;b=q}}
   if(short<.04*scale)break
   const {nodes}=chains[d],o=nodes[0].clone(),arm=a.clone().sub(o),turn=arm.clone().cross(a.clone().sub(b)).dot(up)
   const angle=Math.sign(turn)*Math.min(.02,short/Math.max(12*scale,arm.length()))
   for(const p of nodes.slice(1))p.sub(o).applyAxisAngle(up,angle).add(o)
   tops[d].applyAxisAngle(up,angle)
  }
 }
 // A narrow palm can crowd the middle pair even when fully open. Turn
 // both fingers about their own knuckles without changing the palm,
 // lengths or radii. Device grips already solve this against the phone.
 const refit=human&&!grip&&(film||opt.palmWidth!==1||opt.tipTaper!==1||
  !cartoon&&(depth!==1||profile.girth.some(g=>g!==1)))
 if(refit){
  separate(chains,tops,envelopeWidths(),scale,opt.pads,null,null,48)
 }
 if(settle)clearThumb(true,palmField)
 if(wrap)clearThumb(true,palmField,1)
 // The pad used to seat the thumb is offset from the bone. Check the
 // swept bones too, after seating, including a wide pointing hand.
 if(refit&&crowded())separate(chains,tops,envelopeWidths(),scale,opt.pads,null,null,16,true)
 for(const [d,chain] of chains.entries()){
  const {nodes}=chain
  const [baseWidth,midWidth,padWidth]=scan?.taper[d]??[1,1,1]
  const g=profile.girth[d]*girth[d],R=g*scale*padWidth*tipWidth[d]
  const proximal=g*baseWidth*(d===4?1.045:1),middle=g*midWidth*(1+.35*(tipWidth[d]-1)),distal=g*padWidth*tipWidth[d]
  const hinge=.53*proximal+.47*middle,neck=.52*middle+.48*distal
  const forward=axis(nodes.at(-2),nodes.at(-1))
  const top=tops[d].addScaledVector(forward,-tops[d].dot(forward)).normalize()
  // Opening the first web rolls the thumb out of opposition. Estimate
  // axial rotation from abduction. The photo does not measure nail twist.
  if(!d&&spread)top.applyAxisAngle(forward,-.56*spread)
  const lateral=top.clone().cross(forward).normalize()
  const frames=[]
  for(let k=0;k<nodes.length-1;k++){
   const dir=axis(nodes[k],nodes[k+1])
   const side=lateral.clone().addScaledVector(dir,-dir.dot(lateral)).normalize()
   frames.push({dir,side,back:dir.clone().cross(side).normalize(),a:nodes[k],b:nodes[k+1],length:chain.lengths[k]})
  }
  // One tube per digit, from outlines measured on eight people: the width
  // falls steadily from the web to the pad with no step at a joint, and the
  // tip closes on a rounded, slightly flattened cap.
  const cushion=.28*(opt.fat-1)+.095*(opt.dermis-1),kn=opt.knuckles,pads=opt.pads
  const p1=nodes.at(-2),p2=nodes.at(-1),dip=frames.at(-1),len=dip.length,guide=d&&!beast?BED*R:len
  const tip=len+(d?[0,5.37,5.37,5.28,5.14][d]:5.46)*R*pads
  const round=film?blend(ROUND[d?1:0],FILM[d?'finger':'thumb'],film):ROUND[d?1:0]
  const T=cartoon?blend(DIGIT[d?1:0],round,cartoon):DIGIT[d?1:0],cap=(T.cap[1]+T.cap[2])/2*distal*pads*scale,core=tip-cap
  const at0=(s,row,g)=>[s,(row[0]+.8*cushion)*g*scale,row[1]*g*scale,(row[2]+cushion)*g*scale]
  const L0=d?frames[0].length:0,L1=frames.at(-2).length,joint=L0+L1,rows=[]
  // A folding thumb flattens where it lies on the palm, so the two never
  // weld around a gap.
  const flat=d?0:grip?.6:ramp(.3,.85,bends?.[0]??(pose==='curl'?1:0)),soft=(row,a)=>[row[0],row[1],row[2]-a*flat]
  // The pads of a closing finger are squeezed between its links and bulge.
  const BULGE=beast?OLD.bulge:FLESH.bulge,WIDEN=beast?OLD.widen:FLESH.widen
  const squeeze=shut(d)*(d?1:0),last=d?squeeze*ramp(.9,1,bends?.[d]??(pose==='curl'?1:0)):0,fat=(row,a,k=-1)=>[row[0]+(k<0?0:WIDEN[k]*squeeze+PRESS[k]*last),row[1],row[2]+a*squeeze]
  if(d)rows.push(at0(0,[T.mcp[0],T.mcp[1]*(1-STYLE.back*cartoon*(beast?.35:1)),T.mcp[2]],proximal*Math.sqrt(kn)),at0(L0*.5,fat(T.shaft,BULGE[0],0),proximal),at0(L0,fat(T.pip,BULGE[1],1),hinge*kn),at0(L0+L1*.5,fat(T.middle,BULGE[2],2),middle),at0(joint,fat(T.dip,0,3),neck))
  else rows.push(at0(0,T.mcp,g*baseWidth*kn),at0(L1*.5,soft(T.shaft,1.9),g*baseWidth),at0(joint,soft(T.dip,1),g*midWidth*Math.sqrt(kn)))
  if(d)rows.push(at0(joint+core*.5,T.pad,distal*pads))
  else rows.push(at0(joint+core*.45,T.pad,distal*pads),at0(joint+core*.76,T.taper,distal*pads))
  rows.push(at0(joint+core,T.cap,distal*pads))
  // Bony digits: wider over the joints, waisted between them.
  const bony=beast?0:opt.joints
  if(bony)(d?[[0,0],[-.075,-.05],[.075,.05],[-.065,-.045],[.035,.03]]:[[.02,.02],[-.05,-.03],[.06,.05]]).forEach(([w,h],i)=>{const row=rows[i];row[1]*=1+w*bony;row[2]*=1+h*bony;row[3]*=1+.4*h*bony})
  if(beast){
   // Taper runs from the web to the tip; the bulb gathers just before it.
   const total=joint+core
   for(const row of rows){
    const s=row[0]/total,k=1+beast.taper*(.45-s)
    for(let j=1;j<4;j++)row[j]*=k
   }
   // The bulb is a ball at the very end, however long the last link is.
   const B=beast.bulb,ball=13.5*distal*scale*Math.min(1,B),back=d?[1.9,.55]:[1.9,.95,.42],from=rows.length-1-back.length
   if(B)back.forEach((k,i)=>{const row=rows[from+i];row[0]=Math.max(row[0],total-k*ball)})
   const swell=[...(d?[1,1-.1*B,1-.1*B,1-.02*B,1+.16*B]:[1,1-.14*B,1-.12*B]),...(d?[1+.52*B]:[1+.32*B,1+.48*B]),1+.62*B]
   rows.forEach((row,i)=>{for(let j=1;j<4;j++)row[j]*=swell[i]})
   // Level off before the round cap, or its edge shows as a ring.
   const end=rows.at(-1),pad=rows.at(-2)
   for(let j=1;j<4;j++)end[j]=Math.max(end[j],.995*pad[j])
   rows.splice(-1,0,[pad[0]+.7*(end[0]-pad[0]),...end.slice(1)])
  }
  const tubeFrames=frames.map((f,i)=>i<frames.length-1?f:{...f,length:core,b:at(f.a,f.dir,core)})
  // The thumb's outline runs on down its metacarpal, so the knuckle at its
  // base is part of one flare and not the round end of a cylinder.
  let lead=0
  if(!d){
   const a=at(mix(wrist,nodes[0],.3),up,2*scale),dir=axis(a,nodes[0]),side=lateral.clone().addScaledVector(dir,-dir.dot(lateral)).normalize()
   lead=a.distanceTo(nodes[0])
   tubeFrames.unshift({dir,side,back:dir.clone().cross(side).normalize(),a,b:nodes[0],length:lead})
   for(const row of rows)row[0]+=lead
   rows.unshift(at0(0,T.ray,g*baseWidth),at0(lead*.6,T.metacarpal,g*baseWidth))
  }
  // A creature's finger runs on inside its palm and thins out there, so even
  // a thick one flows out of the palm and never looks like a tube pushed in.
  if(d&&beast){
   const from=wrist.clone().addScaledVector(cross,.55*nodes[0].clone().sub(wrist).dot(cross)),a=mix(from,nodes[0],.4),dir=axis(a,nodes[0]),side=lateral.clone().addScaledVector(dir,-dir.dot(lateral)).normalize()
   lead=a.distanceTo(nodes[0])
   tubeFrames.unshift({dir,side,back:dir.clone().cross(side).normalize(),a,b:nodes[0],length:lead})
   const root=rows[0].slice(1),deep=Math.min(...root.slice(1),8.5*depth*scale)
   for(const row of rows)row[0]+=lead
   rows.unshift([0,deep*.9,deep*.8,deep*.8],[lead*.55,...root.map(r=>.5*r+.45*deep)])
  }
  const base=d?(beast?Math.min(15,Math.max(4.45*Math.max(1,g),.62*Math.max(apart(d-1),apart(d)))):4.45+film*(FILM.join-4.45))+(d===1?5.74*spread*open+FOLD*(heads[1]?.t??0):0):4+4.5*spread*open,run=d?L0/(beast?1:1.2):L1
  const joinAt=s=>(1.1+(base+(d?0:2*ramp(lead,0,s))-1.1)*(1-ramp(.3*run,.9*run,s-lead)))*scale,real=!beast&&(!cartoon||film>0)
  const part=real?natural():tube(tubeFrames,rows,joinAt,beast?.95*9.2*g*scale:0,d&&beast?1:0)
  function natural(){
   const pick=(x,...p)=>{let i=0;while(i<p.length-2&&x>p[i+1][0])i++;const [a,u]=p[i],[b,w]=p[i+1];return u+(w-u)*ramp(a,b,x)},g0=d?distal*pads:g*padWidth*pads
   const size=x=>d?pick(x,[.6,g0],[1,neck],[1.5,middle],[2,hinge*kn],[2.5,proximal],[3,proximal*Math.sqrt(kn)]):pick(x,[.6,g0],[1,g*midWidth*Math.sqrt(kn)],[1.5,g*baseWidth],[2,g*baseWidth*kn],[2.4,g*baseWidth])
   // Closing fingers bulge between the joints; a folding thumb lies flatter.
   const swell=x=>d?squeeze*pick(x,[1,0],[1.5,BULGE[2]],[2,BULGE[1]],[2.5,BULGE[0]],[3,0]):-flat*pick(x,[.6,0],[1,1],[1.5,1.9],[2,0])
   const spread=x=>d?pick(x,[.8,0],[1,WIDEN[3]*squeeze+PRESS[3]*last],[1.5,WIDEN[2]*squeeze+PRESS[2]*last],[2,WIDEN[1]*squeeze+PRESS[1]*last],[2.5,WIDEN[0]*squeeze+PRESS[0]*last],[3,0]):0
   const bone=x=>bony?bony*(d?pick(x,[.6,0],[1,.035],[1.5,-.065],[2,.075],[2.5,-.075],[3,0]):pick(x,[.6,0],[1,.06],[1.5,-.05],[2,.02])):0
   const law=outline(LINE[d===4?2:d?1:0].map(([x,w,a,b],i)=>{
    w=TIPS[d]?.[i-1]??(d===1?FLARE[x]:null)??w
    const k=size(x)*scale,c=cushion*unit(x/.12),e=bone(x)
    return [x,(w*(1+e)+.8*c+spread(x))*k,a*(1+.8*e)*k,(b*(1+.3*e)+c+swell(x))*k]
   }))
   const end=lead+joint+tip,place=s=>{const t=s-lead;return t>=joint?(end-s)/tip:d&&t<L0?2+(L0-t)/L0:!d&&t<0?2-t/lead:1+(joint-t)/L1}
   const line=tubeFrames.slice(),core=tip-.27*(tip+guide-len);line[line.length-1]={...dip,length:core,b:at(dip.a,dip.dir,core)}
   const valleys=FOLDS[d?1:0].map(([back,deep,wide],i)=>[lead+(d?[joint,L0][i]:joint)-back*g*scale,deep*g*scale*(1-.5*squeeze),wide*g*scale])
   if(!film)return limb(line,s=>law(place(s)),end,valleys,joinAt)
   const soft=outline(FILM.lines[d?1:0].map(([x,...r])=>{
    const t=ramp(2.5,.6,x),taper=1+(opt.tipTaper-1)*t
    const scanWidth=pick(x,[.6,padWidth],[1.5,midWidth],[2.5,baseWidth])
    return [x,...r.map(v=>v*g*(d===4?.97:1)*scale*taper*scanWidth)]
   }))
   const radius=x=>film===1?soft(x):lerpStyle(law(x),soft(x),film)
   return limb(line,s=>radius(place(s)),end,film===1?[]:valleys.map(([p,h,w])=>[p,h*(1-film),w]),joinAt)
  }
  if(!d&&THUMB_GROUP)part.group=1
  if(lost(d))Object.assign(part,{distance:()=>1e3,beyond:()=>1e3,bounds:new Box3(nodes[0].clone(),nodes[0].clone())})
  parts.push(part)
  digits.push({d,folds:real?FOLDS[d?1:0].map(f=>f[0]*g*scale):null,missing:lost(d),bare:beast?beast.tip==='none'||lost(d):profile.bare===true,tipAt:tip,nodes,knuckle:heads[d]?at(heads[d].p,Y,heads[d].b):null,frames,forward,top,lateral,R,end:p2,base:p1,len,
   width:[5.55,5.07,5.17,5.09,4.84][d]*R*opt.plate*(.49+.51*opt.pads)*NAIL.width[d]*(beast?1:1-(1-SLIM[d])*(1-cartoon)),
   root:len-guide*(d?.6:.65)+(NAIL.root+(real?ROOT[d]:0))*R,drawn:real,tilt:real&&!d?TILT:0,free:len+(4.4+NAIL.free+profile.trim)*R,uncut:len+(4.4+NAIL.free)*R,
   depth:(real?5.86-SEAT[d]:5.16)*R*opt.pads*(T.pad[1]/DIGIT[d?1:0].pad[1])*(1+STYLE.lift*cartoon),flute:FLUTE*(1-cartoon),skew:[.26,.18,-.09,-.26,-.31][d],
   arch:[.85,.995,.97,1.04,1.11][d]+NAIL.arch,shell:[.668,.586,.603,.584,.569][d],
   heel:[3.18,3.54,3.32,3.46,3.58][d]*NAIL.heel,smile:[2.41,2.53,2.34,2.51,2.62][d]*NAIL.smile})
 }
 if(film)for(const b of digits){
  const N=FILM.nail,k=b.d?1:1.12
  const cut={width:N.wide*k*b.R*opt.plate,root:b.len+N.root*k*b.R,free:b.len+(N.free+profile.trim)*b.R,
   uncut:b.len+N.free*b.R,depth:N.high*b.R,skew:0,heel:N.heel,smile:N.smile,arch:N.arch,flute:0,tilt:0}
  for(const [key,value] of Object.entries(cut))b[key]=lerpStyle(b[key],value,film)
  if(film===1)b.folds=null
 }
 if(beast?.claw)for(const b of digits)if(!b.bare){
  // Measure the finished finger where the claw will lie. All its sizes follow.
  const f=parts[parts.length-5+b.d].distance,q=new Vector3(),reach=(dir,t)=>{
   let r=0;for(let i=0;i<60;i++){q.copy(b.base).addScaledVector(b.forward,t).addScaledVector(dir,r);const v=f(q.x,q.y,q.z);if(v>-.01)break;r-=v}
   return r}
  const wide=t=>(reach(b.lateral,t)+reach(b.lateral.clone().negate(),t))/2,rough=wide(b.tipAt-7*b.R),t=b.tipAt-1.4*rough
  setClaw(b,beast.claw,wide(t),reach(b.top,b.tipAt-2*beast.claw.seat*rough))
 }
 // Keep the unloaded thumb and palm for the last part of the squeeze.
 // Copy the part records before hollow() replaces their distance functions.
 const freePalm=clench?solid(parts.slice(0,-4).map(p=>({...p}))).distance:null
 const skins=parts.slice(-5).map(p=>p.distance)
 // Closing digits press on each other and on the palm.
 const tubes=[0,1,2,3,4].map(d=>({d,part:parts[parts.length-5+d],on:shut(d)})).filter(t=>t.on)
 if(tubes.length){
  const palmAt=parts[0].distance,crevice=(t,...ds)=>(CREVICE+(SNUG.crevice-CREVICE)*snug(...ds)-10*(1-t))*scale,near=4*scale
  // The thumb can meet any finger past its first link, a finger only its
  // neighbours.
  const web=tubes[1]?.d===1&&!tubes[0].d?snug(0,1,2):0,plump=web*SNUG.plump*scale
  const raw=tubes.map(t=>t.part.distance),full=tubes.map(t=>t.part.distance)
  // How wide each crevice is, and how far a point lies outside a digit's box,
  // told low: nothing nearer than that can touch it.
  const toPalm=tubes.map(t=>crevice(t.on,t.d)-(t.d?1.52*scale*clench:0)),between=tubes.map(t=>tubes.map(o=>crevice(Math.min(t.on,o.on),t.d,o.d)))
  const away=({min:a,max:b},x,y,z)=>.6*Math.max(a.x-x,x-b.x,a.y-y,y-b.y,a.z-z,z-b.z)
  const meets=tubes.map((t,i)=>tubes.flatMap((o,j)=>j!==i&&(!t.d||!o.d||Math.abs(t.d-o.d)===1)?[j]:[]))
  const hollow=(x,y,z)=>{
   let p=palmAt(x,y,z)
   if(p<near)for(const [i,t] of tubes.entries())if(t.d){
    if(away(t.part.bounds,x,y,z)>Math.max(5*scale,toPalm[i]-p))continue
    const e=t.part.beyond(x,y,z)
    p=press(p,e,toPalm[i])
    // A nail does not flatten as flesh does. The palm gives way to its edge.
    const b=digits[digits.length-5+t.d]
    if(!beast&&!grip&&e<5*scale&&!b.bare)p=Math.max(p,(SNUG.nailRoom-10*(1-t.on))*scale-nailField(b,x,y,z))
   }
   return p
  }
  for(const p of parts)if(p.distance===palmAt)p.distance=hollow
  tubes.forEach((t,i)=>{
   // Skin keeps its material address where the digit is pressed flat.
   digits[digits.length-5+t.d].free0=full[i]
   const own=full[i],{joinLast,segLast}=t.part,bed=digits[digits.length-5+t.d],firm=!beast&&!grip
   let join=0
   t.part.distance=(x,y,z)=>{
    let d=own(x,y,z);join=joinLast()
    // The index nail lands beside the web, where the thumb blends into the
    // palm. The blend thins out there, so the nail does not sink into it.
    if(web&&!t.d&&d<near)join*=1-web*(1-ramp(0,SNUG.web*scale,raw[1](x,y,z)))
    if(d>near)return d
    const seg=segLast(),d0=d
    for(const j of meets[i])if(seg||!t.d||tubes[j].d){
     const room=between[i][j]
     if(away(tubes[j].part.bounds,x,y,z)>Math.max(6.5*scale,room-d+plump))continue
     const e=(t.d?raw[j]:tubes[j].part.beyond)(x,y,z)
     // The pad of a thumb held against the fingers spreads until it meets them.
     if(plump&&!t.d&&tubes[j].d<3)d-=plump*ramp(0,1.6*plump,d+e-room)*(1-ramp(2.5*scale,6.5*scale,e))*(1-ramp(1.5*scale,near,d))
     d=press(d,e,room)
     // The thumb gives way to a finger's nail. The nail keeps its own flesh.
     const nail=digits[digits.length-5+tubes[j].d]
     if(firm&&!t.d&&!nail.bare&&e<5*scale)d=Math.max(d,(SNUG.nailRoom-10*(1-Math.min(t.on,tubes[j].on)))*scale-nailField(nail,x,y,z))
    }
    if(seg&&t.d)d=Math.max(d,press(d0,palmAt(x,y,z),toPalm[i]))
    if(firm&&t.d&&!bed.bare&&d>d0){
     const n=nailField(bed,x,y,z)
     if(n<SNUG.nailRoom*scale)d=d0+(d-d0)*ramp(.15*scale,SNUG.nailRoom*scale,n)
    }
    return d
   }
   t.part.joinLast=()=>join
  })
 }
 // A thick thumb meets the side of a curled index in a sharp corner above the
 // web. Round that corner, near the web only, so the two never look glued.
 let fillet=null
 const curled=cartoon&&!grip&&THUMB_GROUP?ramp(.4,.8,bends?.[1]??(pose==='curl'?1:0)):0
 if(curled){
  const [size,near,far,share]=STYLE.web,k=size*Math.min(1,STYLE.early*cartoon)*curled*(1-wrap)*scale,m=mix(chains[0].nodes[0],chains[1].nodes[0],share),r=far*scale
  const thumbSkin=skins[0],indexSkin=skins[1]
  fillet={bounds:new Box3(m.clone().addScalar(-r),m.clone().addScalar(r)),amount:(x,y,z)=>{
   const w=1-ramp(near*scale,r,Math.hypot(x-m.x,y-m.y,z-m.z))
   // At a full wrap the round has no width left, and 0/0 would spoil the skin.
   if(!w||k<=0)return 0
   const a=thumbSkin(x,y,z),b=indexSkin(x,y,z),h=Math.max(0,k-Math.abs(a-b))/k,c=Math.max(0,1-Math.max(0,a,b)/(STYLE.reach*k))
   return w*c*c*h*h*k/4
  }}
 }
 const model=solid(parts,obstacle,fillet)
 if(freePalm)model.freePalm=freePalm
 model.digits=digits;model.smooth=!!beast
 model.distanceWithNails=(x,y,z)=>{
  let d=model.distance(x,y,z),keratin=Infinity
  for(const b of digits){
   d=nailBed(b,x,y,z,d)
   keratin=Math.min(keratin,nailField(b,x,y,z))
  }
  return Math.min(obstacle?Math.max(d,.24-obstacle(x,y,z)):d,keratin)
 }
 // The same surface with only some parts: bits 0 to 4 keep a digit, bit 5 the
 // palm. Skin that touches another part in a pose still follows its own.
 const only=[]
 model.distanceOf=mask=>only[mask]??=mask===63?model.distanceWithNails:(()=>{
  const keep=parts.filter((p,i)=>{const d=i-parts.length+5;return d>=0?mask>>d&1:mask>>5&1&&(!p.group||mask&1)})
  const some=solid(keep,obstacle,fillet),beds=digits.filter(b=>mask>>b.d&1)
  return (x,y,z)=>{
   let d=some.distance(x,y,z),keratin=Infinity
   for(const b of beds){d=nailBed(b,x,y,z,d);keratin=Math.min(keratin,nailField(b,x,y,z))}
   return Math.min(obstacle?Math.max(d,.24-obstacle(x,y,z)):d,keratin)
  }
 })()
 const musclePaths=[[heel,pad,10.4*opt.thenar],[pad,thumb,8.1*opt.thenar],
  [palm[3][0],palm[3][2],8.4],[palm[0][1],thumb,6.9]]
 for(let d=1;d<=3;d++)musclePaths.push([mix(palm[d-1][0],palm[d][0],.5),
   mix(chains[d].nodes[0],chains[d+1].nodes[0],.47),5.7])
 return {model,chains,digits,scale,wrist,up,long,cross,fore,palm,grip,flat:open,musclePaths,missing:[0,1,2,3,4].filter(lost),columns:[1,2,3,4].map(d=>beast&&d<=count?[0,1,2,3].find(i=>ray(i)===d&&(d<count||i===3)):d-1),motor,profile:{...profile,anatomy:opt},side,flip,wide,pose}
}

export function tunePress(o){({crevice:CREVICE=CREVICE,palm:FIST_PALM=FIST_PALM,bulge:FLESH.bulge=FLESH.bulge,widen:FLESH.widen=FLESH.widen,swell:PRESS=PRESS,gap:FIST_GAP=FIST_GAP,from:FIST_FROM=FIST_FROM}=o)}
