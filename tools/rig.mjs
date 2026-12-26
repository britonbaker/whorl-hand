// Bake a rigged, animatable hand from the studio solver. Node 22+.
//   node tools/rig.mjs output.glb [left|right] [profile-or-scene.json]
// The GLB carries a 21-bone skin, corrective morph targets and bend tables.
// Load it with public/rigged-hand.js to drive five bends at display rate.
import {writeFile,readFile} from 'node:fs/promises'
import {createHand} from '../public/hand-kit.js'
import {bakeRig} from '../public/rig-bake.js'
import {writeRigGLB} from '../public/rig-glb.js'
import {tuneExact} from '../public/volume.js'
const [dest,side='right',input]=process.argv.slice(2).filter(a=>!a.startsWith('--')),loose=process.argv.includes('--loose')
// --pitch=2.4 bakes the same shape on a coarser grid. The studio uses 1.04 mm;
// triangles fall with the square of it.
const pitch=+(process.argv.find(a=>a.startsWith('--pitch='))?.slice(8)??0)
if(pitch&&!(pitch>=.8&&pitch<=4))throw Error('--pitch takes 0.8 to 4 mm')
if(!dest?.endsWith('.glb')||!['left','right'].includes(side))throw Error('node tools/rig.mjs output.glb [left|right] [profile-or-scene.json]')
const data=input?JSON.parse(await readFile(input,'utf8')):{}
const profile=data.state?.profiles?.[side]??data.profile??data
tuneExact(true)
const h=await createHand({profile,side,pose:'palm'})
if(pitch)h.mesh.userData.pitch=pitch
try{
 const start=Date.now()
 let shown=-1
 const baked=await bakeRig(h,{loose,progress:p=>{const k=Math.floor(p*10);if(k!==shown){shown=k;process.stdout.write(`\rBaking ${k*10}%`)}}})
 const file=writeRigGLB(baked,{forearm:data.state?.forearm??102})
 await writeFile(dest,file)
 console.log(`\r${dest} ${side} ${(file.length/1e6).toFixed(1)} MB, ${baked.rig.morphs.length} correctives, ${((Date.now()-start)/1000).toFixed(0)} s`)
}finally{h.dispose()}
