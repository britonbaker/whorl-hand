// Profile controls are the public fitting interface. Only plain JSON crosses
// the scene boundary. No renderer or DOM is needed to validate a proposal.
export const controls={
 covering:['Tissue depth',.55,1.75,1],
 cushion:['Soft tissue',.3,1.8,1],
 perfusion:['Blood color',0,1.6,1],
 response:['Pressure response',0,1.6,1],
 refill:['Refill time',.12,2.4,.74],
 vein:['Vein visibility',0,1.8,1],
 density:['Fine hair',0,2,.82],
 length:['Hair length',.25,1.8,1],
 melanin:['Hair pigment',0,1,.64],
 seal:['Cuticle width',.3,1.7,1],
 dry:['Cuticle dryness',0,1,.42],
 gloss:['Plate gloss',0,1,.54],
 scatter:['Light scattering',0,1.6,1],
 grain:['Skin grain',0,1.75,1]
}
export function biology(values={}){
 if(!values||Array.isArray(values)||typeof values!=='object')throw Error('Invalid hand material')
 const out={}
 for(const [name,[,min,max,base]] of Object.entries(controls)){
  const value=Object.hasOwn(values,name)?values[name]:base
  if(!Number.isFinite(value)||value<min||value>max)throw Error('Invalid hand material setting '+name)
  out[name]=value
 }
 return out
}
export function fitBiology(profile,patch){
 for(const k of Object.keys(patch))if(!Object.hasOwn(controls,k))throw Error('Unknown hand material setting '+k)
 return {...profile,biology:biology({...profile.biology,...patch})}
}
// Bind shared uniforms for the forearm, hand and separate nail plate.
export function optics(){
 return Object.fromEntries(Object.keys(controls).map(k=>['bio_'+k,{value:controls[k][3]}]))
}
export function applyOptics(mesh,profile){
 const params=biology(profile.biology)
 for(const mat of mesh.material)for(const [k,v] of Object.entries(params))
  mat.userData.biology['bio_'+k].value=v
 return params
}

