// Where each hand pose that touches something starts. Written by
// tools/fit-grips.mjs, which works them out from guides.js and a list of the
// places on a phone where the fingertips should rest. The grasp solver then
// closes the fingers on the phone that is really there.
// at: the wrist, mm from the middle of the glass. turn: the hand's turn as a
// rotation vector. thumb: share over the palm, first and last joint, side.
// fingers: side and three joints, index to little finger, degrees.
import {Vector3,Quaternion} from 'three'
import {thumb,finger,chain,nail,palm,arm} from './guides.js'
export const GRIPS={"classic":{"at":[-44.9,-72,-74.3],"turn":[0.079,-0.367,-0.931],"thumb":[1.33,-0.1,16.5,25.2],"fingers":[[12.1,21.3,22.6,31.5],[13.6,13.3,64.6,32.1],[16,16.3,66.7,42.8],[16.6,24.7,49.6,49]]},"reach":{"at":[-114.6,-53.1,12.2],"turn":[-0.205,1.062,-0.83],"thumb":[1.73,22.3,7.8,-25.9],"fingers":[[7.8,14.9,65.5,41.3],[11.4,43.6,38.9,25.1],[5.7,59.6,24,12],[-16.5,75,11.3,8.1]]},"landscape":{"at":[-143.1,-51.3,4.5],"turn":[-0.251,0.939,-0.794],"thumb":[1.71,22.2,10.4,-25.6],"fingers":[[-14.8,23.3,68.5,43.6],[10.2,40.9,45.7,26.9],[8.9,53.2,32.1,30.8],[-16.1,71.3,18.5,9.4]]},"loose":{"at":[-44.9,-72,-74.3],"turn":[0.079,-0.367,-0.931],"thumb":[1.33,-4.1,16.5,25.2],"fingers":[[12.1,21.3,17.6,25.5],[13.6,13.3,59.6,26.1],[16,16.3,61.7,36.8],[16.6,24.7,44.6,43]]},"point":{"thumb":[1,18,45,0],"fingers":[[-5,4,12,12],[0,46,46,28],[2,48,50,30],[4,50,52,32]]}}
export function place({at=[0,0,0],turn=[0,0,0],thumb:t,fingers}){
 const w=new Vector3(...turn),a=w.length(),q=new Quaternion().setFromAxisAngle(a?w.divideScalar(a):new Vector3(1,0,0),a),move=new Vector3(...at)
 const put=p=>p.clone().applyQuaternion(q).add(move),digits=[thumb(...t),...fingers.map((f,i)=>finger(i+1,...f))]
 return {nodes:digits.map((p,d)=>chain(d,p).map(put)),nails:digits.map((p,d)=>nail(d,p).applyQuaternion(q)),palm:palm.map(row=>row.map(put)),arm:arm.map(put)}
}
