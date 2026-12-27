// node --test tools/parametric.test.mjs (Node >=22.15, from this checkout)
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
registerHooks({resolve(id,context,next){
 if(id==='three')return {url:new URL('../public/three.module.js',import.meta.url).href,shortCircuit:true}
 return next(id,context)
}})
const {createHand,anatomy,formProfile,proportions,shapes,colors,blendShape,skinDetails,skinForAge}=await import('../public/hand-kit.js')
const {foldMap,dorsalFolds}=await import('../src/dorsal-folds.js')
const {layout}=await import('../public/field-rig.js')
const {blank}=await import('../public/hands.js')
const {solveForm}=await import('../public/form-mesh.js')
const {readScene}=await import('../public/io.js')
const {defaults}=await import('../public/stage.js')
const hand=(settings,side='right')=>layout({...blank(),...formProfile(settings)},side,'palm')
const span=h=>h.chains[4].nodes[0].distanceTo(h.chains[1].nodes[0])

test('The original default, skin colors and valid numeric limits',()=>{
 const neutral=blank()
 assert.deepEqual({...neutral,...formProfile()},neutral)
 assert.equal(colors.umber,'#7a4a33');assert.equal(colors.porcelain,'#e0a184')
 for(const [key,[,min,max]] of Object.entries(proportions)){
  formProfile({[key]:min});formProfile({[key]:max})
  for(const value of [min-.01,max+.01,NaN,'1',Infinity])assert.throws(()=>formProfile({[key]:value}),RangeError)
 }
 assert.throws(()=>formProfile({palmWidht:1}),RangeError)
 assert.throws(()=>anatomy({palmWidth:.849}),RangeError)
})
test('The blend is reversible, leaves style and color alone and yields independently editable numbers',()=>{
 const copy=structuredClone(shapes)
 const appearance={skin:colors.umber,print:'W-3141',ridgeSpacing:1.1,coreDensity:1.26}
 for(const start of Object.values(shapes)){
  const original={...blank(),...formProfile(start)}
  assert.deepEqual({...blank(),...formProfile(blendShape(start,0))},original)
  const widths=[]
  for(let i=-100;i<=100;i++){
   const dimensions=blendShape(start,i/100)
   const profile=formProfile(dimensions,appearance)
   assert.equal(profile.anatomy.film,start.film)
   assert.equal(profile.size,original.size)
   for(const [key,n] of Object.entries(appearance))assert.equal(profile[key],n)
   assert.deepEqual(profile,formProfile(JSON.parse(JSON.stringify(dimensions)),appearance))
   widths.push(dimensions.palmWidth)
  }
  assert(widths.every((w,i)=>!i||w>widths[i-1]))
 }
 const a=blendShape(shapes.standard,-1),b=blendShape(shapes.standard,1)
 assert(a.girth<b.girth&&a.length>b.length&&a.knuckles<b.knuckles&&a.trim>b.trim)
 const fit=formProfile({...a,palmWidth:b.palmWidth,plate:1.1,trim:-.1})
 assert.equal(fit.anatomy.palmWidth,b.palmWidth)
 assert.equal(fit.anatomy.plate,1.1)
 assert.equal(fit.trim,-.1)
 const legacy=formProfile(shapes.slender,{trim:.3,anatomy:{plate:1.03,thenar:.86}})
 assert.equal(legacy.trim,.3);assert.equal(legacy.anatomy.plate,1.03);assert.equal(legacy.anatomy.thenar,.86)
 for(const x of [1.01,-1.01,null,Infinity,NaN,'0'])assert.throws(()=>blendShape(shapes.standard,x),RangeError)
 assert.throws(()=>blendShape({palmWidth:9},1),RangeError)
 assert.deepEqual(copy,shapes)
})

test('Age changes the covering independently of the skeleton, style and print choices',()=>{
 const source=structuredClone(shapes)
 const look={print:'W-6241',skin:colors.umber,ridgeSpacing:1.27,coreDensity:1.2}
 for(const start of Object.values(shapes))for(const mix of [-1,-.53,0,.67,1]){
  const middle=blendShape(start,mix)
  assert.deepEqual(blendShape(start,mix,0),middle)
  const base=formProfile(middle,look)
  let last
  for(let i=-100;i<=100;i++){
   const d=blendShape(start,mix,i/100),p=formProfile(d,look)
   for(const key of ['size','digits','girth','wrist','depth','trim',...Object.keys(look)])assert.deepEqual(p[key],base[key])
   for(const key of ['palmWidth','wristWidth','film','plate','tipTaper'])assert.equal(p.anatomy[key],base.anatomy[key])
   if(last){
    assert(d.fat<=last.fat&&d.veins>=last.veins&&d.slack>=last.slack)
    for(const key of Object.keys(d))assert(Math.abs(d[key]-last[key])<.02,key)
   }
   last=d
  }
  const older=blendShape(start,mix,1),younger=blendShape(start,mix,-1)
  assert(older.fat<younger.fat&&older.veins>younger.veins&&older.joints>younger.joints)
  assert.deepEqual(older,blendShape(start,mix,1))
  const override=formProfile({...older,veins:0,fat:1.2})
  assert.equal(override.anatomy.veins,0);assert.equal(override.anatomy.fat,1.2)
 }
 for(const bad of [1.1,-1.01,NaN,null,'-1',Infinity])assert.throws(()=>blendShape(shapes.standard,.5,bad),RangeError)
 assert.deepEqual(shapes,source)
})

test('Ridge shape is local to drawn rings and does not alter hand proportions or grown prints',async()=>{
 const {finishOptions}=await import('../src/form-skin.js')
 const hand={shape:{...shapes.cartoon},cartoon:true,rings:9,print:'W-5524'}
 const original=structuredClone(hand)
 const old=finishOptions(hand)
 assert.equal(old.ridges.rings,9)
 assert.ok(!('shape' in old.ridges))
 for(const ridgeShape of ['rounded','flat']){
  assert.deepEqual(finishOptions({...hand,ridgeShape}),{...old,ridges:{...old.ridges,shape:ridgeShape}})
  for(const settings of [{...hand,rings:0},{...hand,cartoon:false}]){
   assert.deepEqual(finishOptions({...settings,ridgeShape}),finishOptions(settings))
  }
 }
 assert.deepEqual(hand,original)
})

test('Skin controls preserve the original material and separate the pigment and fold settings',()=>{
 const middle=skinForAge()
 assert.equal(middle.depth,1.14);assert.equal(middle.age,.45);assert.equal(middle.dryness,.43)
 assert.equal(middle.spots,0);assert.equal(middle.veins,.3)
 assert.equal(skinForAge(0,{},true).depth,0)
 assert.equal(skinForAge(1,{spots:0}).spots,0)
 assert.equal(skinForAge(-1,{wrinkles:.89}).age,.89)
 for(const cartoon of [true,false])for(const a of [-1,-.3,0,.3,1]){
  for(const k of [0,.13,.6,1]){
   const v=skinForAge(a,{wrinkles:k,dryness:k,spots:k},cartoon)
   for(const [name,value] of Object.entries(v))assert(value>=0&&value<=(name==='depth'?2:1),name)
   assert.equal(skinDetails(a,{dryness:k}).dryness,k)
  }
 }
 for(const bad of [{spots:1.1},{wrinkles:'0'},{dryness:-1},null,[],{bad:1}])assert.throws(()=>skinDetails(0,bad))
 for(const a of [NaN,-2,2,null,[]])assert.throws(()=>skinForAge(a))
})

test('Back-of-hand relief repeats for the same shape, side and print and follows the joints',()=>{
 const markers=shape=>hand(shape).digits.map(d=>d.nodes.map(v=>v.clone().multiplyScalar(.001).toArray()))
 const base=markers(shapes.standard)
 const a=foldMap(base,'right','W-0032'),b=foldMap(base,'right','W-0032'),c=foldMap(markers(shapes.slender),'right','W-0032')
 try{
  assert.deepEqual(a.image.data,b.image.data)
  assert.notDeepEqual(a.image.data,c.image.data)
  const d=a.image.data
  let valley=0,west=0,east=0
  for(let n=0;n<d.length;n+=4){
   if(d[n+2]>16)valley++
   if(d[n]<118)west++
   if(d[n]>138)east++
  }
  assert(Math.min(valley,west,east)>1000)
  assert(valley<a.image.width*a.image.height*.15)
 }finally{a.dispose();b.dispose();c.dispose()}
})

test('Dorsal detail allocates only on a capable renderer and releases its map',()=>{
 const shader=()=>({uniforms:{skinNet:{}},vertexShader:'#include <begin_vertex>',
  fragmentShader:'varying vec4 vSkinField; varying float vSkinBend;\n#include <lights_physical_fragment>'})
 const prev=()=>{},key=()=>'/test',mat={onBeforeCompile:prev,customProgramCacheKey:key}
 const knuckles=hand(shapes.standard).digits.map(d=>d.nodes.map(v=>v.clone().multiplyScalar(.001).toArray()))
 const folds=dorsalFolds(mat,{knuckles},'right','W-0032')
 const compile=(maxVaryings,maxTextures)=>{
  const s=shader()
  mat.onBeforeCompile(s,{capabilities:{maxVaryings,maxTextures}})
  return s
 }
 try{
  folds.set(.94,false)
  assert.deepEqual(compile(16,16),shader())
  assert.deepEqual(compile(32,12),shader())
  folds.set(.45,false)
  const {foldAtlas,foldAmount}=compile(32,16).uniforms
  assert.equal(foldAtlas.value,null)
  assert.equal(foldAmount.value,0)
  folds.set(.98,false)
  const map=foldAtlas.value
  assert(map?.isDataTexture&&foldAmount.value>1)
  folds.set(.54,false)
  assert.equal(foldAtlas.value,map)
  let released=false
  map.addEventListener('dispose',()=>{released=true})
  folds.dispose()
  assert(released)
  assert.equal(foldAtlas.value,null)
  assert.equal(mat.onBeforeCompile,prev);assert.equal(mat.customProgramCacheKey,key)
 }finally{folds.dispose()}
})

test('A tapered finger stays tucked through small changes to the fist',()=>{
 // The shaft used to stop the ring finger from rolling under, with a
 // sudden displacement of 16 mm as the hand became a little narrower.
 for(const start of Object.values(shapes)){
  let previous
  for(const amount of [-1,-.95,-.9,-.85,-.8]){
   const p={...blank(),...formProfile(blendShape(start,amount))}
   const field=layout(p,'right','custom',[1,1,1,1,1,-.8])
   const tips=field.chains.slice(1).map(c=>c.nodes.at(-1))
   if(previous)tips.forEach((tip,i)=>assert(tip.distanceTo(previous[i])<1.5))
   const heights=tips.map(t=>t.dot(field.long))
   assert(Math.abs(heights[2]-(heights[1]+heights[3])/2)<5)
   previous=tips
  }
 }
})

test('Palm settings move joint centres continuously. Wrist, taper and skin are independent.',()=>{
 for(const side of ['left','right']){
  for(const start of Object.values(shapes)){
   const neutral=hand(start,side),ratios=[]
   for(const palmWidth of [.85,.90,.94,.96,.99,1,1.01,1.12,1.15]){
    const field=hand({...start,palmWidth},side)
    ratios.push(span(field))
    assert.ok(field.digits.every((d,i)=>Math.abs(d.R-neutral.digits[i].R)<1e-6))
    const point=field.wrist.clone().addScaledVector(field.long,-41).addScaledVector(field.cross,29)
    const sample=f=>f.model.distance(...point.toArray())
    assert.ok(Math.abs(sample(field)-sample(neutral))<.12)
   }
   assert.ok(ratios.every((v,i)=>!i||v>ratios[i-1]))
   assert.ok(Math.abs(span(hand({...start,wristWidth:.77},side))-span(neutral))<.01)
   assert.ok(hand({...start,tipTaper:.82},side).digits[1].R<hand({...start,tipTaper:1.12},side).digits[1].R)
  }
 }
})
test('Rounding is a continuous setting. All intermediate forms have five measurable fingers.',()=>{
 let former
 for(const film of [0,.1,.25,.5,.75,.9,.99,1]){
  const field=hand({film,palmWidth:.925})
  assert.equal(field.digits.length,5)
  const point=field.digits[1].base
  assert.ok(Number.isFinite(field.model.distanceWithNails(...point.toArray())))
  if(former)assert.ok(Math.abs(span(field)-span(former))<9)
  former=field
 }
})
test('Both handed drafts carry normalized weights, finite vertices, 21 bones and all five poses',()=>{
 for(const side of ['right','left']){
  const data=solveForm({profile:formProfile(shapes.slender),pitch:2.85,side,draft:true})
  const {buffers,poses}=data
  assert.equal(data.bones.length,21)
  assert.deepEqual(Object.keys(poses).sort(),['fist','open','point','reach','relax'])
  assert.ok(Object.values(poses).flat(2).every(Number.isFinite))
  for(const a of Object.values(buffers))assert.ok(a.every(Number.isFinite))
  const w=buffers.skinWeight
  for(let i=0;i<w.length;i+=4)assert.ok(Math.abs(w[i]+w[i+1]+w[i+2]+w[i+3]-1)<1e-5)
 }
})
test('Hand Studio scenes keep new controls, accept old scenes and reject invalid values',()=>{
 const state=defaults()
 const round=()=>readScene(JSON.stringify({schema:'hand-studio/93',state,camera:{eye:[0,0,600],target:[0,0,0],fov:19}})).state.profiles
 for(const key of ['palmWidth','tipTaper','wristWidth','film'])delete state.profiles.left.anatomy[key]
 assert.equal(round().left.anatomy.palmWidth,1)
 const r=state.profiles.right
 Object.assign(r,formProfile(shapes.slender),{print:'W-3141',ridgeSpacing:.98,coreDensity:1.1})
 const saved=round().right
 assert.equal(saved.print,r.print);assert.equal(saved.ridgeSpacing,.98)
 assert.deepEqual(saved.anatomy,r.anatomy)
 assert.equal(saved.coreDensity,1.1)
 r.coreDensity=1.31;assert.throws(round);r.coreDensity=1.15
 r.ridgeSpacing=.69;assert.throws(round);r.ridgeSpacing=2.51;assert.throws(round)
 r.ridgeSpacing=1;r.print='bad';assert.throws(round)
})
test('Narrow palms keep their proportions through a full curl without blocked poses',async()=>{
 for(const [start,side] of [[shapes.cartoon,'left'],[shapes.standard,'right']]){
  const settings={...start,palmWidth:.85},expected=span(hand(settings,side))
  const h=await createHand({profile:formProfile(settings,{print:'W-3141'}),side,pitch:1.45})
  try{
   const signature=h.ridges.map(p=>p.signature)
   for(const pose of ['relax','point','curl','palm']){
    assert.equal(h.setPose(pose),null,pose)
    const field=h.mesh.userData.handField
    assert(h.mesh.visible)
    assert.equal(field.profile.anatomy.palmWidth,.85)
    if(pose==='palm')assert.ok(Math.abs(span(field)-expected)<1e-6)
    for(const {nodes,lengths} of field.chains)lengths.forEach((length,i)=>{
     assert(Math.abs(nodes[i+1].distanceTo(nodes[i])-length)<1e-6)
    })
    assert.deepEqual(h.ridges.map(p=>p.signature),signature)
   }
  }finally{h.dispose()}
 }
})
test('Whorl spacing changes only the print and round-trips. A width edit changes the field.',async()=>{
 const profile=formProfile(shapes.standard,{print:'W-0032'})
 const original=structuredClone(profile)
 const h=await createHand({profile,pitch:1.45}),mesh=h.mesh
 try{
  const before=h.ridges.map(q=>q.signature),median=h.ridges[1].median
  const g=mesh.geometry,vertices=g.attributes.position.array.slice()
  const P=mesh.userData.handField.chains[4].nodes[0].clone().addScaledVector(mesh.userData.handField.cross,9)
  const d=h.fieldDistance(P)
  await h.setCoreDensity(1.22)
  assert.notEqual(h.ridges[1].signature,before[1])
  for(const v of [.99,1.31,'1',NaN])await assert.rejects(h.setCoreDensity(v),RangeError)
  assert.equal(mesh.geometry,g)
  await h.setCoreDensity(null)
  assert.deepEqual(h.ridges.map(q=>q.signature),before)
  await h.setRidgeSpacing(.87)
  assert.equal(g,mesh.geometry)
  assert.deepEqual(vertices,g.attributes.position.array)
  assert.ok(h.ridges[1].median<median*.94)
  assert.notDeepEqual(h.ridges.map(q=>q.signature),before)
  for(const v of [.69,2.51,NaN,'1'])await assert.rejects(h.setRidgeSpacing(v),RangeError)
  await h.setRidgeSpacing(null)
  assert.deepEqual(h.ridges.map(q=>q.signature),before)
  h.setAnatomy({palmWidth:.9})
  await h.printReady()
  assert.ok(Math.abs(h.fieldDistance(P)-d)>.2)
  assert.deepEqual(profile,original)
  assert.deepEqual(h.ridges.map(q=>q.signature),before)
  h.setPose('relax');await h.printReady()
  assert.deepEqual(h.ridges.map(q=>q.signature),before)
 }finally{h.dispose()}
 await assert.rejects(h.setRidgeSpacing(1),/Disposed/)
})
