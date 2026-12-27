// node --test tools/plates.test.mjs
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
registerHooks({resolve(id,context,next){
  if(id==='three')return {url:new URL('../public/three.module.js',import.meta.url).href,shortCircuit:true}
  return next(id,context)
}})
const {ShaderLib,Vector3}=await import('three')
const {formProfile,shapes}=await import('../public/proportions.js')
const {solveForm}=await import('../public/form-mesh.js')
const {bindForm}=await import('../src/form-hand.js')
const {studioPlates}=await import('../src/plates.js')

function rig(t,profile,side){
  const model=bindForm(solveForm({profile,side,pitch:2.65,correct:false}),'#bd8363')
  t.after(()=>model.dispose())
  const {hand}=model, {geometry,material}=hand.mesh
  const fitted=studioPlates(hand,geometry,material.color,profile)
  assert.ok(fitted?.plate.userData.fitMM<.001)
  t.after(()=>fitted.plate.dispose())
  const shader={...ShaderLib.physical,uniforms:{}}
  fitted.plate.onBeforeCompile(shader)
  return {hand,geometry,shader,...fitted}
}

test('Both sides of each plate carry its actual thickness in mm, without moving nail vertices',t=>{
  const profile=formProfile(shapes.slender,{trim:.43,anatomy:{plate:1.06}})
  const {hand,geometry,shader,plate,attach}=rig(t,profile,'right')
  const source=geometry.attributes.position.clone()
  assert.equal(shader.uniforms.naturalWeight.value,1)
  assert.equal(shader.uniforms.painted.value,0)
  assert.equal(shader.uniforms.trim.value,profile.trim)
  assert.equal(studioPlates(hand,geometry,plate.color,{...profile,trim:-1.2}),null)
  attach()
  const {position,jointFit,finish}=geometry.attributes
  const nail=hand.meshes.find(m=>m.material.name==='Nail')
  const ids=[...new Set(nail.geometry.index.array)].sort((a,b)=>a-b)
  const count=ids.length/10, top=new Vector3(), bottom=new Vector3(), original=new Vector3()
  for(let d=0;d<5;d++)for(let j=0;j<count;j++){
    const i=ids[2*d*count+j], k=ids[(2*d+1)*count+j]
    assert.equal(finish.getX(i),0)
    assert.equal(finish.getX(k),1)
    assert.ok(top.fromBufferAttribute(position,i).equals(original.fromBufferAttribute(source,i)))
    assert.ok(bottom.fromBufferAttribute(position,k).equals(original.fromBufferAttribute(source,k)))
    assert.equal(jointFit.getZ(i),jointFit.getZ(k))
    assert.ok(Math.abs(jointFit.getZ(i)-1000*top.distanceTo(bottom))<.00005)
  }
})

test('An edited left hand keeps polish, gloss, cuticle and perfusion controls',t=>{
  const biology={gloss:.18,dry:.73,seal:1.4,perfusion:.82}
  const profile=formProfile(shapes.standard,{nail:'#87615e',biology})
  const {shader,plate}=rig(t,profile,'left')
  const u=shader.uniforms
  assert.equal(u.handOffset.value,0)
  assert.equal(u.painted.value,1)
  assert.equal(u.polish.value.getHexString(),'87615e')
  for(const [name,value] of Object.entries(biology)){
    assert.equal(u['bio_'+name].value,value)
    assert.equal(u['bio_'+name],plate.userData.biology['bio_'+name])
  }
})

test('The cartoon preset still uses the original studio material',t=>{
  const {shader}=rig(t,formProfile(shapes.cartoon),'right')
  assert.equal(shader.uniforms.naturalWeight,undefined)
  assert.equal(shader.uniforms.painted.value,0)
})
