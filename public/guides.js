// The starting skeleton of the hand, worked out from published measurements.
// Millimeters, on a hand 185 long from the wrist crease to the middle fingertip.
// x runs from the thumb's side to the little finger's, y to the fingertips, z out
// of the palm. The origin is the wrist joint.
//
// BONES: mean lengths of the finger bones in the X-rays of 66 adults, thumb to
// little finger, first link first, and the flesh beyond the last bone (Buryanov
// and Kotiuk, Proportions of Hand Segments, Int. J. Morphol. 28(3), 2010).
// REACH: how far a fingertip reaches from the wrist crease along its own finger,
// as a share of the middle finger's, midway between 148 men and 211 women
// (Garrett, AMRL-TR-69-42 and 69-26, US Air Force, 1970).
// BREADTH: the hand across its knuckles as a share of its length, midway between
// 1304 women and 1003 men (Greiner, NATICK/TR-92/011, US Army, 1991).
import {Vector3,Quaternion} from 'three'
const HAND=185,CREASE=1.5
const BONES=[[31.57,21.67],[39.78,22.38,15.82],[44.63,26.33,17.4],[41.37,25.65,17.3],[32.74,18.11,15.96]],FLESH=[5.67,3.84,3.95,3.95,3.73]
const REACH=[0,.9466,1,.9543,.84],BREADTH=.4533,JOINT=[0,21.65,21,18.95]
// Those X-rays are of hands a little smaller than ours. The last joint of our
// skeleton is the middle of the round tip, 1.5 mm inside the bone's end.
const GROW=1.03,INSIDE=1.5
// Our own choices for an open hand at ease. SPLAY: how far each finger points to
// the side, degrees. SLOPE and EASE: how far the knuckles and the other joints
// bend. TWIST: each nail's turn about its finger, degrees. ARCH: the radius of the
// arch across the knuckles, its top at the middle finger, 2 behind the wrist joint.
const SPLAY=[-38,-13,0,6,18],SLOPE=[6,8,9,10,12],EASE=[4,2.5,2.5,2.5,2.5],TWIST=[80,7,0,-6,-8]
const ARCH=75,TOP=-2,FLANK=13.5
// A closed fist, before the tips tuck in: the knuckle and the middle joint of a
// finger bend by the same angle and the end joint by two thirds of it, just as far
// as brings the middle of the fingertip to REST in front of the palm bones.
const REST=42
// The thumb. BASE: its joint at the wrist. PALM: its palm bone, 46.2 mm on the
// same X-rays, measured to the middle of its round head. OUT: where that bone
// points in an open hand and OVER: with the thumb held over the palm. FOLD: how
// far its two joints bend, TURN: how far its pad turns toward the fingers.
export const BASE=[-30,22,12]
const PALM=46.2*GROW*.93,OUT=[-.7,.71,0],OVER=[-.42,.78,.48],FOLD=[15,25],TURN=-20
const rad=a=>a*Math.PI/180,X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1)
const unit=x=>Math.max(0,Math.min(1,x)),ramp=(a,b,v)=>{const t=unit((v-a)/(b-a));return t*t*(3-2*t)}
const turn=(v,a)=>new Quaternion().setFromAxisAngle(v,rad(a))
// Pointing to the side by a, then bent toward the palm by b.
const aim=(a,b)=>turn(Z,-a).multiply(turn(X,b))
// Length of each link, for a digit of length 1 in the profile.
export const links=BONES.map(row=>row.map((v,k)=>v*GROW-(k===row.length-1?INSIDE:0)))
const across=[0,1,2,3].map(i=>JOINT.slice(1,i+1).reduce((a,b)=>a+b,0)/JOINT.reduce((a,b)=>a+b)-.5).map(u=>u*(HAND*BREADTH-2*FLANK)+3)
export const roots=links.map((row,d)=>{
 if(!d)return new Vector3(...OUT).normalize().multiplyScalar(PALM).add(new Vector3(...BASE))
 const x=across[d-1],long=row.reduce((a,b)=>a+b)+INSIDE+FLESH[d]*GROW
 return new Vector3(x,(HAND*REACH[d]-long)*Math.cos(rad(SPLAY[d]))-CREASE,TOP+(x-across[1])**2/(2*ARCH))
})
// The thumb with its palm bone carried a share of the way over the palm, and its
// two joints bent, degrees. side: how much farther out it points.
export function thumb(over,first,last,side=0){
 const out=new Vector3(...OUT).normalize(),swing=new Quaternion().slerp(new Quaternion().setFromUnitVectors(out,new Vector3(...OVER).normalize()),over)
 const one=swing.clone().multiply(aim(SPLAY[0]-side,SLOPE[0])).multiply(turn(Y,TWIST[0]+TURN*over)).multiply(turn(X,first))
 return {root:out.applyQuaternion(swing).multiplyScalar(PALM).add(new Vector3(...BASE)),frames:[one,one.clone().multiply(turn(X,last))]}
}
// A finger that points to the side and bends its three joints, degrees.
export function finger(d,side,a,b,c){
 const one=aim(side,a),two=one.clone().multiply(turn(X,b))
 return {root:roots[d].clone(),frames:[one,two,two.clone().multiply(turn(X,c))]}
}
const CLOSED=links.map((row,d)=>{
 let low=60,high=100
 const front=a=>{let z=roots[d].z,bend=0;row.forEach((v,k)=>{bend+=k===2?a/1.5:a;z+=v*Math.sin(rad(bend))});return z}
 for(let i=0;i<30&&d;i++){const a=(low+high)/2;if(front(a)>REST)low=a;else high=a}
 return [low,low,low/1.5]
})
// Every digit at the travel of its joints, 0 open to 1 closed.
export function pose(d,t){
 const at=(k,a,b)=>a+(b-a)*unit(t[k])
 if(!d)return thumb(ramp(.05,.7,t[0]),FOLD[0]*t[0],at(1,EASE[0],FOLD[1]))
 return finger(d,SPLAY[d]*(1-.6*ramp(.04,.68,t[0])),at(0,SLOPE[d],CLOSED[d][0]),at(1,EASE[d],CLOSED[d][1]),at(2,EASE[d],CLOSED[d][2]))
}
const open=links.map((row,d)=>pose(d,[0,0,0]))
// The open hand: its joints, the way its nails face, the palm and the forearm.
export const chain=(d,{root,frames})=>{const nodes=[root];links[d].forEach((v,k)=>nodes.push(new Vector3(0,v,0).applyQuaternion(frames[k]).add(nodes[k])));return nodes}
export const nail=(d,{frames})=>new Vector3(0,0,-1).applyAxisAngle(Y,d?rad(TWIST[d]):0).applyQuaternion(frames.at(-1))
export const bind=open.map((p,d)=>chain(d,p)),nails=open.map((p,d)=>nail(d,p))
// Four palm bones, each at the wrist's end, in the middle and below the knuckle.
// RAYS: their lengths on the same X-rays. Side by side under the flesh of the
// palm, they stand in an arch. The heel of the hand fills it, so it is flatter there.
const RAYS=[68.12,64.6,58,53.69],HOLLOW=150
export const palm=RAYS.map((v,i)=>{
 const x=(i/3-.5)*(HAND*BREADTH-2*FLANK),top=roots[i+1].y
 return [[top-v*GROW,HOLLOW],[top-v*GROW/2,(HOLLOW+ARCH)/2],[top-.75*JOINT.reduce((a,b)=>a+b)/3,ARCH]].map(([y,r])=>new Vector3(x,y,TOP*y/top+x*x/(2*r)))
})
// The forearm runs straight on from the open hand.
export const arm=[new Vector3(0,0,0),new Vector3(0,-60,0),new Vector3(0,-120,0)]
// Turns from the open hand to where the joints are, one for each link.
export const turns=(d,t)=>{const p=pose(d,t);return {root:p.root,rotations:p.frames.map((q,k)=>q.clone().multiply(open[d].frames[k].clone().invert()))}}
