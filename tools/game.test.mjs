// node --test tools/game.test.mjs
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
registerHooks({resolve(id,context,next){
 if(id==='three')return {url:new URL('../public/three.module.js',import.meta.url).href,shortCircuit:true}
 return next(id,context)
}})
const {Vector3,AnimationMixer}=await import('three')
const {GLTFLoader}=await import('../public/GLTFLoader.js')
const {exportGame,quality,solveForm}=await import('../src/game.js')
const {shapes,formProfile}=await import('../public/proportions.js')
const data=solveForm({profile:formProfile(shapes.standard),side:'left',pitch:1.85})
const snapshot=structuredClone(data)
const options={plain:true,tone:'warm',side:'left',pose:'point'}

for(const [level,{triangles}] of Object.entries(quality)){
 test('a plain '+level+' GLB retains joints, selected pose and usable motion',async()=>{
  const {metrics,bytes}=await exportGame(data,options,{level})
  assert.equal(metrics.bones,21)
  assert.equal(metrics.draws,1)
  assert.equal(metrics.size,0)
  assert.ok(metrics.triangles<=triangles+4&&metrics.triangles>triangles*.95)
  assert.equal(metrics.bytes,bytes.byteLength)
  const {scene,animations,parser}=await new GLTFLoader().parseAsync(bytes.buffer,'')
  assert.equal(parser.json.extras.side,'left')
  assert.equal(parser.json.extras.pose,'point')
  assert.equal(parser.json.images,undefined)
  const mesh=scene.children.find(x=>x.isSkinnedMesh)
  assert.ok(mesh.material.vertexColors)
  assert.equal(mesh.geometry.index.count,3*metrics.triangles)
  assert.deepEqual(mesh.skeleton.bones.map(b=>b.name),data.bones)
  assert.deepEqual(mesh.morphTargetInfluences,[0,1,0])
  const index=mesh.geometry.index.array,seen=new Set()
  for(let i=0;i<index.length;i+=3){
   const tri=Array.from(index.subarray(i,i+3)).sort((a,b)=>a-b)
   assert.ok(tri[0]<tri[1]&&tri[1]<tri[2])
   const key=tri.join(',')
   assert.ok(!seen.has(key),'No duplicate or opposite triangles at a folded nail edge')
   seen.add(key)
  }
  const weights=mesh.geometry.attributes.skinWeight
  for(let i=0;i<weights.count;i++){
   const sum=weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i)
   assert.ok(Math.abs(sum-1)<.00001)
  }
  const mixer=new AnimationMixer(scene)
  assert.equal(animations[0].name,'Point')
  assert.deepEqual(animations.map(c=>c.name).sort(),['Fist','Grip','Open','Point','Reach','Relaxed'])
  mixer.clipAction(animations.find(c=>c.name==='Grip')).play()
  const v=new Vector3()
  function top(t){
   mixer.setTime(t);scene.updateMatrixWorld(true)
   let y=-1
   for(let i=0;i<weights.count;i++){
    mesh.getVertexPosition(i,v)
    assert.ok(v.length()<.5)
    y=Math.max(y,v.y)
   }
   return y
  }
  const start=top(0),closed=top(.91),end=top(1.8)
  assert.ok(closed<start-.025)
  assert.ok(Math.abs(start-end)<.00001)
  mixer.stopAllAction();mixer.uncacheRoot(scene)
  mesh.material.dispose();mesh.skeleton.dispose();mesh.geometry.dispose()
  assert.deepEqual(data,snapshot)
 })
}
test('a bad export request cannot silently change the hand',async()=>{
 await assert.rejects(exportGame(data,options,{level:'bogus'}),/detail level/)
 await assert.rejects(exportGame(data,{...options,side:'right'}),/side first/)
 await assert.rejects(exportGame(data,{...options,plain:false}),/addWhorl/)
 await assert.rejects(exportGame(data,{...options,pose:'tap'}),/Unknown hand pose/)
 assert.deepEqual(data,snapshot)
})
