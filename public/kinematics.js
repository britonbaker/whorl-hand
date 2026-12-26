// Millimetres, local rotations. Only the root may translate. The hand surface
// is a child of this rig. Nothing in forward() reads a posed skin vertex.
import {Vector3,Quaternion} from 'three'
import {bind as rest,links,turns} from './guides.js'
// Bend a digit from the open hand. joint trims a single hinge within a narrow
// range; the links beyond it follow.
export function forward(name,bends,release=0,joint=null,motor=null){
 return rest.map((bind,d)=>{
  const own=motor?.fingers[d].travel??Array(3).fill(bends?.[d]??0)
  const travel=own.map((v,k)=>v+(k>0&&bends?(Array.isArray(joint)?joint[d===0?0:2*d+k-2]:
   joint?.digit===d&&joint.hinge===k?joint.offset:0):0))
  const {root,rotations}=turns(d,travel),nodes=[root]
  rotations.forEach((q,k)=>nodes.push(bind[k+1].clone().sub(bind[k]).applyQuaternion(q).add(nodes[k])))
  return {nodes,rotations,bind}
 })
}

// The default hand's own finger lengths, thumb first. The links in guides.js
// already have them, and a profile's digits count from them.
export const LENGTHS=[1,.955,1,1.09,1.01]
// A change in proportions sets the link lengths once. Device offsets or
// moving soft tissue may translate the chain, but cannot stretch a link.
export function supports(profile,points,tipAnchored=false,opposition=0){
 return points.map((row,d)=>{
  const nodes=[row[0]],lengths=[]
  const scale=profile.size/(88*profile.palm+97*profile.digits[2])*profile.digits[d]
  const shape=profile.scanShape?.segments[d]
  const lengthAt=k=>links[d][k]/LENGTHS[d]
  const total=shape?.reduce((x,_,k)=>x+lengthAt(k),0)
  const divisor=shape?shape.reduce((x,v,k)=>x+v*lengthAt(k),0)/total:1
  for(let k=1;k<row.length;k++){
   const length=lengthAt(k-1)*scale*(shape?.[k-1]??1)/divisor
   lengths.push(length)
   nodes.push(row[k].clone().sub(row[k-1]).setLength(length).add(nodes[k-1]))
  }
  if(!d){
   const previous=rest[0][1].distanceTo(rest[0][0])*scale
   const shift=nodes[0].clone().sub(nodes[1]).normalize()
    .multiplyScalar((lengths[0]-previous)*(.23+.42*opposition))
   for(const node of nodes)node.add(shift)
  }
  if(tipAnchored){
   // The device chart begins at the web, several mm distal to the MCP.
   // Work back from the two distal anchors. The proximal shaft extends
   // into the palm behind the chart rather than beyond the fingertip.
   const delta=row.at(-1).clone().sub(nodes.at(-1))
    .lerp(row.at(-2).clone().sub(nodes.at(-2)),.32)
   for(const node of nodes)node.add(delta)
  }
  // Conservative internal radii. These are geometric proxies, in mm.
  const width=profile.size/185*(.76+.24*profile.girth[d])
  const radii=[[5.1,4.2,2.9],[5.1,4.2,3.4,2.6],[5.3,4.35,3.5,2.7],
   [4.9,4.1,3.25,2.5],[4.45,3.58,2.85,2.08]][d].map((r,j)=>r*width*Math.sqrt(profile.scanShape?.taper[d][Math.min(j,2)]??1))
  return {nodes,lengths,radii}
 })
}

