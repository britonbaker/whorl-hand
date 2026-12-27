// node --test tools/closing.test.mjs (Node >=22.15, from this checkout)
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
registerHooks({resolve(id,context,next){
 if(id==='three')return {url:new URL('../public/three.module.js',import.meta.url).href,shortCircuit:true}
 return next(id,context)
}})
const {formProfile,shapes,blendShape}=await import('../public/proportions.js')
const {blank}=await import('../public/hands.js')
const {layout,tuneLazy}=await import('../public/field-rig.js')
const {solveForm}=await import('../public/form-mesh.js')
const {bindForm}=await import('../src/form-hand.js')
const fist=[1,1,1,1,1,-.8]

test('Full curl seats the pads on this palm and preserves the three bone lengths',()=>{
 tuneLazy(true)
 try{
  for(const amount of [-1,0,1]){
   const p={...blank(),...formProfile(blendShape(shapes.standard,amount))},copy=structuredClone(p)
   const open=layout(p,'right','palm'),closed=layout(p,'right','custom',fist)
   assert.equal(open.model.freePalm,undefined)
   for(const d of [1,2,3,4]){
    const n=closed.chains[d].nodes,m=open.chains[d].nodes
    for(let i=0;i<3;i++)assert(Math.abs(n[i].distanceTo(n[i+1])-m[i].distanceTo(m[i+1]))<1e-5)
    const r=closed.digits[d].R
    const pad=n[3].clone().addScaledVector(closed.up,-5.9*r)
    assert(closed.model.freePalm(...pad.toArray())<1.25,'hanging tip '+d+' at '+amount)
   }
   assert.deepEqual(p,copy)
  }
  const p={...blank(),...formProfile(shapes.standard)}
  for(const q of [[0,.4,.5,.5,.4],[.85,0,1,1,1]])assert.equal(layout(p,'left','custom',q).model.freePalm,undefined)
  assert.equal(layout({...p,...formProfile(shapes.cartoon)},'right','custom',fist).model.freePalm,undefined)
 }finally{tuneLazy(false)}
})

test('Palm release runs late, survives reversal and stays out of the three game channels',()=>{
 const data=solveForm({profile:formProfile(shapes.slender),pitch:1.9,side:'left'})
 assert.deepEqual(data.targets,['fist','point','relax'])
 const {release,position,index}=data.buffers
 assert.equal(release.length,position.length)
 assert(release.every(Number.isFinite)&&release.some(n=>Math.abs(n)>.00015))
 const plates=data.groups.find(g=>g.materialIndex===1)
 for(let i=plates.start;i<plates.start+plates.count;i++){
  const k=3*index[i]
  assert(!release[k]&&!release[k+1]&&!release[k+2])
 }
 const form=bindForm(data,'#bd8363')
 try{
  const open=form.begin()
  form.pose('fist',.68,open)
  assert.deepEqual(form.begin().weights,[.68,0,0,.68])
  form.pose('fist',.94,open)
  const interrupted=form.begin()
  assert(interrupted.weights[3]>0&&interrupted.weights[3]<.94)
  form.pose('relax',0,interrupted)
  const resumed=form.begin()
  assert.deepEqual(resumed.weights,interrupted.weights)
  resumed.joints.forEach(({p,q},i)=>{
   assert(p.distanceTo(interrupted.joints[i].p)<1e-9)
   assert(q.angleTo(interrupted.joints[i].q)<1e-6)
  })
  form.pose('fist')
  assert.deepEqual(form.begin().weights,[1,0,0,0])
  form.pose('point',.4,form.begin())
  assert.equal(form.begin().weights[3],0)
  form.pose('point')
  form.pose('fist',.85,form.begin())
  assert.equal(form.begin().weights[3],0)
  form.pose('open')
  assert.deepEqual(form.begin().weights,open.weights)
 }finally{form.dispose()}
})
