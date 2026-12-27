// Portable, uncompressed glTF 2.0. No runtime Whorl, Three.js or meshopt
// extension is needed to read the exported file. Positions are in metres.
import {frames,rotation as quat} from './game-rig.js'
import {reduceHand,quality} from './game-mesh.js'
export {quality}

const width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
const align=n=>(n+3)&~3
function bounds(a,n){
 const min=Array(n).fill(Infinity),max=Array(n).fill(-Infinity)
 for(let i=0;i<a.length;i++){
  const k=i%n
  if(!Number.isFinite(a[i]))throw RangeError('Non-finite glTF attribute')
  if(a[i]<min[k])min[k]=a[i]
  if(a[i]>max[k])max[k]=a[i]
 }
 return {min,max}
}

function binary(doc){
 const chunks=[]
 let length=0
 function view(array,target){
  const bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength)
  length=align(length)
  const v=doc.bufferViews.push({buffer:0,byteOffset:length,byteLength:bytes.length,...(target?{target}:{})})-1
  chunks.push({bytes,start:length});length+=bytes.length
  return v
 }
 function accessor(array,type,{target,normalized=false,range=false}={}){
  const componentType=array instanceof Float32Array?5126:array instanceof Uint32Array?5125:array instanceof Uint16Array?5123:5121
  const count=array.length/width[type]
  if(!Number.isInteger(count)||count<=0)throw Error('Malformed glTF attribute')
  return doc.accessors.push({bufferView:view(array,target),componentType,type,count,...(normalized?{normalized}:{}),...(range?bounds(array,width[type]):{})})-1
 }
 function finish(){
  doc.buffers=[{byteLength:length}]
  const json=new TextEncoder().encode(JSON.stringify(doc)),end=20+align(json.length)
  const buf=new Uint8Array(end+8+align(length)),d=new DataView(buf.buffer)
  const word=(offset,n)=>d.setUint32(offset,n,true)
  word(0,0x46546c67);word(4,2);word(8,buf.byteLength)
  word(12,end-20);word(16,0x4e4f534a)
  buf.set(json,20);buf.fill(32,20+json.length,end)
  word(end,align(length));word(end+4,0x004e4942)
  for(const {bytes,start} of chunks)buf.set(bytes,end+8+start)
  return buf
 }
 return {view,accessor,finish}
}

const nice=s=>s==='relax'?'Relaxed':s[0].toUpperCase()+s.slice(1)

export async function gameGLB(data,atlas,{level='game',triangles=quality[level]?.triangles,pose='open',separateNails=false,animations=true}={}){
 if(!Object.hasOwn(data.poses,pose))throw RangeError('Unknown hand pose')
 const parts=await reduceHand(data,atlas,{triangles,separateNails})
 const metrics={source:data.buffers.index.length/3,triangles:0,vertices:0,bones:data.bones.length,draws:parts.length,size:atlas.size}
 const doc={asset:{version:'2.0',generator:'Whorl Hand'},scene:0,scenes:[{name:'Whorl',nodes:[]}],
  nodes:[],meshes:[],skins:[],materials:[],textures:[],images:[],accessors:[],bufferViews:[],
  extras:{side:data.side,pose,print:atlas.print,unit:'m'}}
 const {view,accessor,finish}=binary(doc),roots=doc.scenes[0].nodes
 const worlds=frames(data,'open'),ibm=new Float32Array(16*data.bones.length)
 // Inverse binds always come from the straight, original rig. Installing a
 // new default pose must never turn a bent hand into a second rest shape.
 for(const [i,name] of data.bones.entries()){
  const selected=data.poses[pose][i],parent=data.parents[i]
  worlds[i].invert().toArray(ibm,16*i)
  doc.nodes.push({name,translation:selected.slice(0,3),rotation:quat(selected).toArray()})
  if(parent<0)roots.push(i)
  else (doc.nodes[parent].children??=[]).push(i)
 }
 doc.skins.push({name:'Whorl '+data.side,skeleton:0,joints:data.bones.map((_,i)=>i),inverseBindMatrices:accessor(ibm,'MAT4')})
 function texture(key){
  const im=atlas.images[key]
  if(!im?.bytes?.length||!['image/jpeg','image/png'].includes(im.type))throw Error('Missing '+key+' map')
  const source=doc.images.push({name:key,mimeType:im.type,bufferView:view(im.bytes)})-1
  return {index:doc.textures.push({source})-1}
 }
 let material
 if(atlas.plain){
  delete doc.images;delete doc.textures
  material={pbrMetallicRoughness:{baseColorFactor:atlas.tint,metallicFactor:0,roughnessFactor:.55}}
 }else{
  const color=texture('color'),normal=texture('normal'),rough=texture('orm')
  material={pbrMetallicRoughness:{baseColorTexture:color,metallicRoughnessTexture:rough,metallicFactor:0,roughnessFactor:1},
   normalTexture:normal,occlusionTexture:rough}
 }
 const meshNodes=[]
 const weightsFor=which=>data.targets.map(k=>data.poseWeights?.[which]?.[k]??Number(k===which))
 for(const part of parts){
  const {index,positions,normals,joints,weights,texcoord,delta}=part
  const ink=doc.materials.push({name:'MAT_Whorl_'+part.part,...material})-1
  const attr=(a,type,flags)=>accessor(a,type,{target:34962,...flags})
  const attributes={POSITION:attr(positions,'VEC3',{range:true}),NORMAL:attr(normals,'VEC3'),
   JOINTS_0:attr(joints,'VEC4'),WEIGHTS_0:attr(weights,'VEC4',{normalized:true})}
  if(atlas.plain)attributes.COLOR_0=attr(part.colors,'VEC4',{normalized:true})
  else{
   attributes.TANGENT=attr(part.tangents,'VEC4')
   attributes.TEXCOORD_0=attr(texcoord,'VEC2',{normalized:true})
  }
  const primitive={attributes,indices:accessor(index,'SCALAR',{target:34963}),material:ink}
  const mesh={name:'Whorl '+data.side+' '+part.part,primitives:[primitive]}
  if(delta.length){
   primitive.targets=delta.map(a=>({POSITION:attr(a,'VEC3',{range:true})}))
   mesh.weights=weightsFor(pose);mesh.extras={targetNames:data.targets.map(k=>nice(k)+' volume')}
  }
  const node=doc.nodes.push({name:mesh.name,mesh:doc.meshes.push(mesh)-1,skin:0})-1
  meshNodes.push(node);roots.push(node)
  metrics.vertices+=positions.length/3;metrics.triangles+=index.length/3
 }
 if(animations){
  doc.animations=[]
  function clip(name,times,keys){
   const samplers=[],channels=[]
   const input=accessor(Float32Array.from(times),'SCALAR',{range:true})
   const track=(nodes,path,values,type)=>{
    const output=accessor(Float32Array.from(values),type)
    const sampler=samplers.push({input,output,interpolation:'LINEAR'})-1
    for(const node of nodes)channels.push({sampler,target:{node,path}})
   }
   for(let i=0;i<data.bones.length;i++){
    const rows=keys.map(k=>data.poses[k][i])
    const values=[]
    let last
    for(const row of rows){
     const q=quat(row)
     if(last&&q.dot(last)<0)q.set(-q.x,-q.y,-q.z,-q.w)
     values.push(...q.toArray());last=q
    }
    track([i],'rotation',values,'VEC4')
    track([i],'translation',rows.flatMap(row=>row.slice(0,3)),'VEC3')
   }
   if(data.targets.length)track(meshNodes,'weights',keys.flatMap(weightsFor),'SCALAR')
   doc.animations.push({name,samplers,channels})
  }
  clip('Grip',[0,.18,.39,.78,1.04,1.43,1.64,1.82],['open','open','relax','fist','fist','relax','open','open'])
  for(const k of Object.keys(data.poses))clip(nice(k),[0,.5],[k,k])
  // Blender activates the first clip on import. Match the selected pose
  // even in importers that ignore the default transforms once animated.
  if(pose!=='open'){
   const selected=doc.animations.findIndex(c=>c.name===nice(pose))
   doc.animations.unshift(...doc.animations.splice(selected,1))
  }
 }
 const bytes=finish()
 return {bytes,metrics:{...metrics,bytes:bytes.length,clips:doc.animations?.map(c=>c.name)??[]}}
}
