// Snapshot the rest pose in a separate rig. The live hand may keep moving,
// switch pose or be disposed while Whorl unwraps the snapshot in its worker.
import {bindForm} from './form-hand.js'
import {finishOptions} from './form-skin.js'
import {filming,studioOptions} from './film-look.js'
import {BufferAttribute} from 'three'

function compress(c,type,q){
 return new Promise((resolve,reject)=>c.toBlob(async b=>{
  if(!b)return reject(Error('Texture compression failed'))
  try{resolve({type:b.type,bytes:new Uint8Array(await b.arrayBuffer())})}catch(e){reject(e)}
 },type,q))
}

export async function bakeForGame(data,options,renderer,{addWhorl,size=1024,lossless=false,progress=()=>{}}={}){
 if(typeof addWhorl!=='function')throw TypeError('Pass addWhorl from whorl-three to fit and bake the skin.')
 const model=bindForm(data,options.color)
 let baked,surface
 try{
  progress('Fitting skin')
  const base=finishOptions(options)
  const settings=filming(options)?studioOptions(base,data.profile.foldDepth):base
  const finish=await model.dress(addWhorl,settings)
  model.pose('open');model.scene.updateMatrixWorld(true);finish.update(0)
  surface=finish.surface
  const live=surface.geometry,count=live.attributes.position.count
  live.setAttribute('sourceVertex',new BufferAttribute(Uint32Array.from({length:count},(_,i)=>i),1))
  progress('Baking maps')
  baked=await finish.whorl.bake(renderer,{size,fine:2,small:!lossless})
  const layer=baked.hands[0],g=layer.mesh.geometry,from=g.attributes.sourceVertex.array
  if(g.index.count!==live.index.count||g.attributes.uv.count!==from.length)throw Error('Unexpected bake topology')
  for(let i=0;i<g.index.count;i++)if(from[g.index.array[i]]!==live.index.array[i])throw Error('UV cut lost a face')
  progress('Packing textures')
  const images={}
  for(const key of ['color','normal','orm']){
   const pixels=layer.maps[key].image
   images[key]=await compress(pixels,key==='normal'&&lossless?'image/png':'image/jpeg',lossless?.975:key==='normal'?.944:.913)
  }
  // The studio seats the skin below the free nail edge on a private copy.
  // Keep that fitted surface for export, leaving the editable field intact.
  return {position:live.attributes.position.array,from,index:Uint32Array.from(g.index.array),uv:g.attributes.uv.array,images,size,perMM:layer.pixelsPerMM,print:settings.print,
   notes:finish.whorl.notes,plates:!!finish.plates,groups:live.groups.map(({start,count,materialIndex})=>({start,count,materialIndex}))}
 }finally{
  baked?.undo()
  model.dispose()
 }
}
