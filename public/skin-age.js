// A relative appearance control, with the original hand in the middle.
// These sliders only affect Whorl's live material. Moving them never
// redraws a fingerprint, changes the bones or requires a new contour.
export const skinControls={
 wrinkles:'Wrinkles',spots:'Age spots',dryness:'Dryness'
}

export function skinDetails(age=0,edits={}){
 if(!Number.isFinite(age)||Math.abs(age)>1)throw RangeError('Age must be between -1 and 1')
 if(!edits||typeof edits!=='object'||Array.isArray(edits))throw TypeError('Invalid skin details')
 const young=Math.max(0,-age),old=Math.max(0,age)
 const d={
  wrinkles:.45-.32*young+.53*old,
  spots:.34*old*old,
  dryness:.43-.165*young+.222*old
 }
 for(const [k,v] of Object.entries(edits)){
  if(!Object.hasOwn(skinControls,k)||!Number.isFinite(v)||v<0||v>1)throw RangeError('Invalid skin detail '+k)
  d[k]=v
 }
 return d
}

// The shaded skin has its own faint vascular pattern. Let the raised
// veins in the SDF take over progressively when they become prominent.
export function skinForAge(age=0,edits={},cartoon=false){
 const {wrinkles,spots,dryness}=skinDetails(age,edits)
 const young=Math.max(0,-age),old=Math.max(0,age)
 const lined=Math.max(0,(wrinkles-.45)/.55),smooth=Math.max(0,(.45-wrinkles)/.45)
 if(cartoon)return {
  age:.1-.08*smooth+.76*lined,depth:.57*lined,dryness:.35+.58*(dryness-.43),
  spots:spots*.23,veins:0,shine:.4-.03*old,redness:.6,glow:.6
 }
 return {
  age:wrinkles,depth:1.14+.092*lined-.55*smooth,spots,dryness,
  veins:.30-.19*young-.225*old,glow:.51+.047*young-.045*old,
  redness:.56-.035*old,shine:.50-.032*young-.012*old
 }
}
