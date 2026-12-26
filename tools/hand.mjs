// Generate a static, material-ready hand with the same solver as the studio.
// Run from an installed project with Node 22+. No browser, camera or key.
import {writeFile,readFile} from 'node:fs/promises'
import {createHand} from '../public/hand-kit.js'
import {GLTFExporter} from '../public/GLTFExporter.js'
import {exportSkin,packHands} from '../public/bridge.js'
import * as T from 'three'
const [dest,side='left',pose='palm',input]=process.argv.slice(2)
if(!dest?.endsWith('.glb'))throw Error('node tools/hand.mjs output.glb [left|right] [pose] [profile-or-scene.json]')
const data=input?JSON.parse(await readFile(input,'utf8')):{}
const profile=data.state?.profiles?.[side]??data.profile??data
const options=data.options??(pose==='custom'?{bends:data.state?.bends?.[side]??[.35,.2,.3,.4,.5]}:{})
const h=await createHand({profile,side,pose,options})
try{
 if(h.limits)console.warn('Adjusted pose',h.limits)
 if(pose==='point')h.press(data.pressure??0)
 h.update(Infinity)
 const m=h.mesh,g=new T.Group()
 g.scale.setScalar(.001)
 const mats=m.material.map((v,i)=>new T.MeshStandardMaterial({color:v.color,roughness:v.roughness,vertexColors:true,transparent:i===2}))
 if(m.material[1].userData.amount.value)mats[1].color.copy(m.material[1].userData.tint)
 const model=new T.Mesh(exportSkin(m,data.state?.forearm??102),mats)
 model.name=side+' hand';model.userData.handSlot=0
 model.position.copy(m.position);model.quaternion.copy(m.quaternion);model.scale.copy(m.scale)
 g.add(model)
 globalThis.FileReader??=class{
  readAsArrayBuffer(blob){blob.arrayBuffer().then(buf=>{this.result=buf;this.onloadend()})}
 }
 const file=await new GLTFExporter().parseAsync(g,{binary:true})
 await writeFile(dest,new Uint8Array(await packHands(file,[m])),{flag:'wx'})
 console.log(dest,side,pose,h.grid.skinCount,h.ridges.map(x=>x.signature))
}finally{h.dispose()}

