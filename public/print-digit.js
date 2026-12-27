import {atlas,grow} from './whorl-pads.js'

// One tile in its own worker. Only the tile, its sparse pore mask and
// the measured pitch travel back. No reference photographs are inputs.
export function solveDigit({side,digit,profile}){
 const {d}=digit,map=atlas(2)
 const [info]=grow(map,{side,digits:[digit],profile})
 const {width,height,data}=map.image,w=width/3,h=height/2
 const pixels=new Uint8Array(w*h)
 for(let j=0;j<h;j++){
  const k=width*(Math.floor(d/3)*h+j)+d%3*w
  pixels.set(data.subarray(k,k+w),j*w)
 }
 return {info,pixels,openings:map.userData.fields[d].openings}
}
