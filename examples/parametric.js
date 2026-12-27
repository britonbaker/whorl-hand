// Reference-free, adjustable hand. The worker computes one SDF per shape,
// then sends one skin and the small set of bend corrections for that skin.
import {bindForm} from '../src/form-hand.js'
import {proportions,shapes,colors as originalColors,formProfile,blendShape} from '../public/proportions.js'
import {addWhorl} from './vendor/whorl.js'
import {studio,finishOptions,finishSkin,cartoonSpacing,cartoonCore} from './form-studio.js'
import {gamePanel} from './game-panel.js'
import {skinControls,skinDetails} from '../public/skin-age.js'

import {filmLook,filmSettings,filming,studioOptions,studioSkin} from '../src/film-look.js'
import {applyStudio} from './studio-finish.js'
import {openingFrame} from './opening-frame.js'
const colors={...originalColors,copper:filmLook.color}
const filmHand=()=>filmSettings(blendShape,shapes)
const $=id=>document.getElementById(id),root=document.documentElement
const canvas=document.querySelector('canvas'),status=$('status').firstElementChild
const closely=view=>['palm','knuckles','print','nail'].includes(view)
const pct=x=>Math.round(100*x)+'%'
const motion=matchMedia('(prefers-reduced-motion: reduce)')
function starting(look='slender',blend=0,age=0){
 const film=look==='cartoon',hero=look==='slender'
 return {look,blend,age,studio:false,skinEdits:{},adjusted:[],shape:blendShape(shapes[look],blend,age),side:'right',tone:film?'umber':hero?'deep':'warm',
  cartoon:film,plain:false,drawn:false,coreDensity:film?cartoonCore:1.15,spacing:film?cartoonSpacing:1,rings:12,
  view:hero?'portrait':'hand',pose:hero?'reach':'open',lighting:film?'clay':hero?'ink':'studio'}
}
const choices={
 pose:['reach','open','relax','point','fist'],lighting:['ink','clay','studio'],
 view:['portrait','hand','back','palm','knuckles','print','nail']
}
const startAt=location.hash.slice(1)
const useHero=!startAt||startAt==='film'||closely(startAt)||startAt==='hand'||startAt==='back'
let state=useHero?filmHand():starting(['cartoon','standard'].includes(startAt)?startAt:'slender'),active=null,delay,frameId,focus=false,tween=null,app,drag=false
if(closely(startAt)||startAt==='hand'||startAt==='back'){state.view=startAt;state.pose='open'}
// Local comparison links use the same integer percentages as the slider.
const amountAt=/^blend=(-?(?:100|[0-9]{1,2}))$/.exec(startAt)
if(startAt==='fem'||startAt==='masc'||amountAt){
 const amount=amountAt?Number(amountAt[1])/100:startAt==='fem'?-1:1
 state=starting('standard',amount)
 state.view='back'
}
if(startAt==='younger'||startAt==='older'||startAt.startsWith('age=')){
 const url=new URLSearchParams(startAt)
 const signed=s=>/^-?(?:100|[0-9]{1,2})$/.test(s)?Number(s)/100:null
 const age=startAt==='younger'?-1:startAt==='older'?1:signed(url.get('age'))
 const mix=signed(url.get('blend')??'0'),look=url.get('look')??'standard'
 if(age!==null&&mix!==null&&Object.hasOwn(shapes,look)){
  state=starting(look,mix,age)
  const view=url.get('view'),tone=url.get('tone'),light=url.get('light'),pose=url.get('pose')
  state.view=choices.view.includes(view)?view:'back'
  state.pose=!closely(state.view)&&choices.pose.includes(pose)?pose:'open'
  if(Object.hasOwn(colors,tone))state.tone=tone
  if(choices.lighting.includes(light))state.lighting=light
 }
}
const clearPoster=openingFrame(canvas,state,filmLook,framing)
const color=()=>colors[state.tone],opt=()=>({...state,color:color(),rings:state.drawn?state.rings:0})
const fitting=()=>filming(state)?studioOptions(finishOptions(opt()),state.shape.foldDepth):finishOptions(opt())
const profileFor=(base={})=>formProfile(state.shape,filming(state)?{...base,print:filmLook.print,palmLines:0}:base)
const canExport=gamePanel(()=>({data:active.source,settings:opt(),renderer:app.renderer}))
function message(text='',kind='loading'){
 canExport(kind==='ready'&&!!active?.finish&&!tween)
 if(kind==='error'||kind==='invalid')clearPoster()
 root.dataset.state=kind;status.textContent=text;$('retry').hidden=kind!=='error'
 $('shot').disabled=!active||kind==='loading'||!!tween
}
function fail(error){
 console.error(error)
 message('Couldn’t finish this hand. Your settings are still here.','error')
}
function selection(group,id){
 for(const b of $(group).querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.id===id))
}
function selector(group,onpick){
 $(group).addEventListener('click',e=>{
  const id=e.target.closest('button')?.dataset.id
  if(id)onpick(id)
 })
}
function meter(parent,id,label,min,max,change,scale=100,restore,live=false){
 const row=document.createElement('div'),l=document.createElement('label'),val=document.createElement('output'),control=document.createElement('input')
 const caption=document.createElement('div')
 caption.className='caption';caption.append(l)
 let undo
 if(restore){
  undo=document.createElement('button')
  undo.className='restore';undo.textContent='↺';undo.title='Reset '+label.toLowerCase()+(parent==='ageDetail'?' to follow the age and shape sliders':' to follow the blend')
  undo.setAttribute('aria-label',undo.title)
  undo.onclick=()=>{restore();control.focus({preventScroll:true})}
  caption.append(undo)
 }
 row.className='meter';l.textContent=label;l.htmlFor=id;val.htmlFor.add(id)
 Object.assign(control,{type:'range',id,step:1,min:Math.round(scale*min),max:Math.round(scale*max)})
 function set(n,adjusted=false){
  if(undo)undo.hidden=!adjusted
  control.value=Math.round(n*scale)
  val.value=scale===100?pct(n):id==='trim'?Number(control.value/scale).toFixed(1)+' mm':String(n)
  control.setAttribute('aria-valuetext',val.value);control.style.setProperty('--value',((n-min)/(max-min)*100)+'%')
 }
 control.oninput=()=>{const n=Number(control.value)/scale;set(n);change(n);if(!live)schedule(270,parent==='ageDetail')}
 row.append(caption,val,control);$(parent).append(row)
 return (n,adjusted)=>{row.hidden=n==null;if(n!=null)set(n,adjusted)}
}
const fields={},fineFields={}
function retouch(){
 const layer=active?.finish?.whorl.hands[0]?.skin
 if(layer){
  const skin=finishSkin(state)
  layer.set(filming(state)?studioSkin(skin):skin)
  active.finish.folds?.set(skin.age,state.cartoon)
  invalidate()
 }
}
// Individual slider edits stay fixed while the other proportions move.
// Recompute from the original look each time, including after a file load.
function mixedShape(s,amount){
 const shape=blendShape({...shapes[s.look],film:s.shape.film},amount,s.age)
 for(const key of s.adjusted)shape[key]=s.shape[key]
 return shape
}
function showAxis(id,stops,readout,value,lower,upper){
 const slider=$(id),label=value===0?'Original':pct(Math.abs(value))+' '+(value<0?lower:upper)
 const thumb=(1+value)*50
 slider.value=Math.round(100*value);slider.setAttribute('aria-valuetext',label)
 slider.style.setProperty('--lo',Math.min(50,thumb)+'%')
 slider.style.setProperty('--hi',Math.max(50,thumb)+'%')
 $(readout).textContent=label
 selection(stops,String(value))
}
function refreshShape(){
 const {blend,age,shape,adjusted,skinEdits}=state
 selection('looks',state.look)
 showAxis('blend','stops','origin',blend,'Fem','Masc')
 showAxis('age','ageStops','ageOrigin',age,'Younger','Older')
 for(const [key,set] of Object.entries(fields))set(shape[key],adjusted.includes(key))
 const details=skinDetails(age,skinEdits)
 for(const [key,set] of Object.entries(fineFields))set(details[key],Object.hasOwn(skinEdits,key))
 $('ageHint').textContent=state.plain?'Choose Film, Whorl or Cartoon to see fine skin detail.': 'Adjust a detail to keep it fixed. Use ↺ to let it follow the sliders again.'
}
function changeAxis(axis,value,wait=0){
 if(state[axis]===value)return
 state[axis]=value
 state.shape=mixedShape(state,state.blend)
 refreshShape()
 if(axis==='age')retouch()
 schedule(wait,axis==='age')
}
for(const [id,group] of [['blend','stops'],['age','ageStops']]){
 $(id).oninput=e=>changeAxis(id,Number(e.target.value)/100,270)
 selector(group,value=>changeAxis(id,Number(value)))
}
function addFinishSlider(key){
 const edit=n=>{state.skinEdits[key]=n;refreshShape();retouch()}
 const restore=()=>{delete state.skinEdits[key];refreshShape();retouch()}
 fineFields[key]=meter('ageDetail',key,skinControls[key],0,1,edit,100,restore,true)
}
addFinishSlider('wrinkles')
for(const [i,[key,[label,min,max]]] of Object.entries(proportions).entries()){
 const edit=n=>{
  if(!state.adjusted.includes(key))state.adjusted.push(key)
  state.shape[key]=n
  if(key==='film')state.shape=mixedShape(state,state.blend)
  refreshShape()
 }
 const restore=()=>{
  state.adjusted=state.adjusted.filter(k=>k!==key)
  if(key==='film')state.shape.film=shapes[state.look].film
  state.shape=mixedShape(state,state.blend)
  refreshShape();schedule(0,ageDetail)
 }
 const ageDetail=['veins','fat','slack'].includes(key)
 fields[key]=meter(i<4?'dimensions':ageDetail?'ageDetail':'detail',key,label,min,max,edit,key==='trim'?10:100,restore)
}
addFinishSlider('spots')
addFinishSlider('dryness')
const spacing=meter('density','spacing','Ridge spacing',.7,2.5,n=>state.spacing=n)
const core=meter('density','coreDensity','Loop & whorl density',1,1.3,n=>state.coreDensity=n)
$('coreDensity').title='Tightens only the center of a loop or whorl. Arches stay unchanged.'
const rings=meter('density','count','Rings',3,14,n=>state.rings=n,1)
for(const [name,hex] of Object.entries(colors)){
 const b=document.createElement('button')
 b.style.setProperty('--tone',hex);b.dataset.id=name
 b.title=name[0].toUpperCase()+name.slice(1);b.setAttribute('aria-label',b.title)
 $('tones').append(b)
}
function info(){
 const stats=active?.diagnostics
 $('metrics').textContent=stats?stats.span.toFixed(1)+' mm across':''
 $('metrics').title='Distance between the index and little finger base joints'
 const print=active?.finish?.whorl.hands[0].ridges.info[1]
 $('spacingText').textContent=state.plain?'Surface details are off.':!print?'Fitting the index print':
  state.cartoon&&state.drawn?'Simplified loops on each fingertip.':
  'Index pattern · '+Number(print.median).toFixed(3)+' mm before fitting'
 $('spacingText').title='The surface curves and stretches. This is median ridge spacing in the flat pattern.'
}
function sync(){
 root.dataset.light=state.lighting
 $('shot').disabled=!active||root.dataset.state==='loading'||!!tween
 canExport(root.dataset.state==='ready'&&!!active?.finish&&!tween)
 $('faces').textContent=state.side==='right'?'Right hand':'Left hand'
 $('faces').setAttribute('aria-label',$('faces').textContent+'. Switch hands')
 refreshShape()
 selection('views',state.view);selection('poses',state.pose);selection('light',state.lighting)
 selection('tones',state.tone);selection('surface',state.plain?'plain':state.cartoon?'soft':filming(state)?'studio':'real')
 const line=state.cartoon&&state.drawn
 $('ridge-profile').hidden=state.plain||!line
 selection('ridge-shape',state.ridgeShape??'flat')
 spacing(line?null:state.spacing);core(line?null:state.coreDensity);rings(line?state.rings:null)
 $('drawn').hidden=state.plain||!state.cartoon;$('rings').checked=state.drawn;$('density').hidden=state.plain
 info()
}

// Draw a single frame while moving. With the camera at rest, integrate
// the area light, lens and ambient occlusion, then stop drawing entirely.
function render(now){
 frameId=0
 if(!active||!app)return
 if(tween){
  // Reserve the last part of a closing gesture for soft tissue settling.
  const closing=state.pose==='fist'&&active.source.contact
  const t=Math.max(0,Math.min(1,(now-tween.start)/(closing?520:375))),smooth=t*t*(3-2*t)
  active.pose(state.pose,closing?smooth+.55*smooth*(1-smooth):smooth,tween.from)
  if(t===1){tween=null;$('shot').disabled=root.dataset.state==='loading';canExport(root.dataset.state==='ready'&&!!active.finish);if(focus)frame()}
 }
 active.finish?.update(0)
 const moving=drag||tween||!active.finish
 const done=app.draw(state.view,moving?0:closely(state.view)?32:18)
 // The worker can be ready one animation frame before WebGL paints.
 // Retire the poster only once the first fully shaded frame is on the canvas.
 if(done&&active.finish&&root.dataset.state==='ready')clearPoster()
 if(!done||tween)wake()
 else root.dataset.settled=moving?'no':'yes'
}
function wake(){
 if(!frameId)frameId=requestAnimationFrame(render)
}
function invalidate(){
 root.dataset.settled='no';app?.stills?.reset();wake()
}
function filmCamera(view){
 if(!filming(state)||state.lighting!=='ink')return {}
 const m=filmLook.material
 if(view==='palm')return {span:m.span,key:m.k,room:m.room,edge:m.rim,high:0}
 if(view==='print')return {span:22.3}
 if(view==='nail')return {span:24.15,key:[-.48,.37,.28],room:.23,power:1.93,high:0}
 if(view==='hand'&&state.pose==='open')return {span:246,aim:[16,76,2],tilt:1,turn:1,roll:-4,high:0,edge:1.8,room:.29}
 return {}
}
function lightFinish(view){
 if(!filming(state)||state.lighting!=='ink')return
 const {key,fill}=app.lights,m=filmLook.material
 if(view==='palm'){
  key.color.set(m.keyTone)
  const toneLift=key.intensity-2.18
  key.intensity=m.power+.69*(toneLift-.96)
  fill.intensity=m.fill
 }
 if(view==='hand'&&state.pose==='open'){
  key.color.set('#fff4ec');fill.intensity=.4
 }
}
function framing(){
 const header=document.querySelector('header').getBoundingClientRect()
 const w=canvas.clientWidth,h=canvas.clientHeight
 const top=w>1.7*h ? .065 : Math.min(.21,(header.bottom-canvas.getBoundingClientRect().top+14)/Math.max(h,1))
 return {top,sides:.055}
}
function frame(){
 if(!active)return
 focus=true
 // A plain draft is interactive before the individual tips have been located.
 const view=closely(state.view)&&!active.finish?'hand':state.view
 const safeFrame=framing()
 app.frame(active,{...opt(),view,safeFrame,...filmCamera(view)});lightFinish(view);invalidate()
}
function lighting(){
 if(!app)return
 root.dataset.light=state.lighting
 app.light(state.lighting,color(),state.view,filmCamera(state.view));lightFinish(state.view);invalidate()
}
function changeView(view){
 state.view=view;tween=null
 if(closely(view))state.pose='open'
 active?.pose(state.pose);sync();frame()
}
function changePose(pose){
 if(pose===state.pose)return
 const reset=closely(state.view)
 if(reset)state.view='hand'
 const bend=state.pose==='fist'||pose==='fist'
 state.pose=pose
 if(active){
  if(motion.matches||reset){tween=null;active.pose(pose)}
  else{tween={start:performance.now(),from:active.begin()};$('shot').disabled=true}
  if(reset||bend&&focus)frame()
  invalidate()
 }
 sync()
}
// Keep one finished alternative for direct comparisons. Mesh data alone
// cannot reuse the fitted prints, nail material and compiled programs.
let alternate=null
const compareReady=(navigator.deviceMemory??8)>=4
function swap(next){
 const old=active,previousFinish=old?.finish;active=next
 root.dataset.surface=next.finish?'finished':'draft'
 tween=null;next.pose(state.pose);next.tint(color())
 if(next.finish){next.finish.enabled=!state.plain;retouch()}
 if(old!==next){
  if(alternate===next)alternate=null
  if(previousFinish&&compareReady&&old.key!==next.key){
   alternate?.dispose()
   old.scene.removeFromParent()
   alternate=old
  }else old?.dispose()
  app.stage.add(next.scene)
 }
 if(!old||focus||(closely(state.view)&&(!previousFinish||old.key!==next.key)))frame()
 else lighting()
 info()
}
function resize(){
 if(!app)return
 const w=canvas.clientWidth,h=canvas.clientHeight
 if(w<1||h<1)return
 app.resize(w,h,Math.min(2,devicePixelRatio,Math.sqrt(2350000/(w*h))))
 if(focus)frame();else invalidate()
}

// Keep a single warm worker for editing. With a busy slider, at most one
// outline and the latest set of parameters are waiting on the main thread.
const makeWorker=()=>new Worker(new URL('./form-worker.js',import.meta.url),{type:'module'})
let drafting=null,queued=null,sketch=null
function showDraft(key){
 if(closely(state.view)||cache.has(key)||active?.key===key)return
 queued={key,side:state.side,profile:profileFor()}
 function pump(){
  if(!queued||drafting)return
  sketch??=makeWorker()
  drafting=queued;queued=null
  sketch.onmessage=({data})=>{
   const {key,side}=drafting
   drafting=null
   if(data.draft&&!(filming(state)&&active?.finish)&&side===state.side&&!closely(state.view)&&root.dataset.state==='loading'&&
      active?.key!==stamp()&&(key===stamp()||queued)){
    const model=bindForm(data.draft,color())
    model.draft=true;model.key=key
    swap(model)
   }
   pump()
  }
  sketch.onerror=()=>{
   sketch.terminate();sketch=null;drafting=queued=null
  }
  sketch.postMessage({...drafting,draft:true,pitch:2.85})
 }
 pump()
}
const cache=new Map()
let solve=null,serial=0,finishing=Promise.resolve()
const stamp=()=>JSON.stringify([state.side,filming(state)?filmLook.id:'base',Object.values(state.shape)])
// The base chart depends on age. Wrinkle depth, dryness and age spots are
// live parameters, restored on every reattachment along with the skin tone.
const finishKey=key=>JSON.stringify([key,state.cartoon,state.spacing,state.coreDensity,state.drawn?state.rings:0,state.cartoon&&state.drawn?state.ridgeShape??'flat':null,state.age])
function schedule(ms=0,keep=false){
 clearTimeout(delay)
 const version=++serial,key=stamp(),signature=finishKey(key)
 if(solve&&solve.key!==key){
  solve.stop();solve=null
 }
 const built=[active,alternate].find(m=>m?.recipe===signature)
 if(built){
  queued=null;swap(built);message('','ready');sync()
  return
 }
 // Keep a finished hand on screen through a Film rebuild. The low-resolution
 // contour otherwise replaces it twice before the skin and folds are ready.
 keep=(keep||filming(state))&&!!active?.finish
 if(keep)queued=null
 else showDraft(key)
 message(solve?.data||cache.has(key)?'Fitting the print':'Building the hand')
 delay=setTimeout(()=>update(version,keep).catch(e=>{if(version===serial)fail(e)}),ms)
}
function request(key){
 if(cache.has(key)){
  const data=cache.get(key)
  cache.delete(key);cache.set(key,data)
  return {data,contour:Promise.resolve(data),corrected:Promise.resolve(true)}
 }
 if(solve?.key===key)return solve
 const worker=makeWorker()
 let preview,ready,reject
 const contour=new Promise((resolve,fail)=>{preview=resolve;reject=fail})
 const corrected=new Promise(resolve=>{ready=resolve})
 function stop(error){
  worker.terminate()
  if(solve===job)solve=null
  if(error&&!job.data)reject(error)
  else preview(null)
  job.error=error;ready(false)
 }
 const job={key,contour,corrected,stop}
 worker.onerror=e=>stop(Error(e.message||'Could not run the hand solver'))
 worker.onmessage=({data:m})=>{
  if(job!==solve)return
  if(m.error){stop(Error(m.error));return}
  if(m.step)message(({surface:'Building the hand',skeleton:'Fitting the joints',fist:'Shaping the fist',point:'Checking the fingers',relax:'Finishing the bends'})[m.step])
  if(m.contour){
   job.data=m.contour;preview(job.data)
  }
  if(m.changes){
   const buffers=job.data.buffers
   for(const [name,delta] of Object.entries(m.changes)){
    if(buffers[name])buffers[name].set(delta)
    else buffers[name]=delta
   }
   worker.terminate();solve=null
   cache.set(key,job.data)
   if(cache.size>3)cache.delete(cache.keys().next().value)
   message('Finishing the skin');ready(true)
  }
 }
 const profile=profileFor()
 worker.postMessage({profile,side:state.side,pitch:filming(state)?filmLook.pitch:1.34})
 return job
}
async function update(version,keep){
 if(!app)return
 const key=stamp(),job=request(key)
 if(!cache.has(key))solve=job
 const data=await job.contour
 if(!data||serial!==version)return
 if(!active||(!keep&&!closely(state.view)&&(active.draft||active.key!==key))){
  const draft=bindForm({...data,targets:[]},color())
  draft.key=key;swap(draft)
 }
 // Whorl fits in the rest pose, even if the visible draft is moving.
 // Serializing fits bounds GPU resources during rapid slider changes.
 const prior=finishing
 let release
 finishing=new Promise(resolve=>{release=resolve})
 await prior
 let model
 try{
  if(version!==serial)return
  if(active?.finish&&alternate){alternate.dispose();alternate=null}
  model=bindForm(data,color());model.key=key;model.recipe=finishKey(key)
  const dressed=model.dress(addWhorl,fitting())
  const [corrected,finish]=await Promise.all([job.corrected,dressed])
  if(job.error)throw job.error
  if(!corrected||version!==serial)return
  if(filming(state))applyStudio(model)
  finish.tips?.refreshMorphs()
  message('Lighting the skin')
  await app.stills?.compile(finish.surface)
  if(version!==serial)return
  swap(model);model=null
  message('','ready');sync()
 }finally{
  model?.dispose()
  release()
 }
}
function set(next){
 state=next;focus=true;sync();schedule()
}
// A starting look changes the hand. Keep the lighting the user chose for comparisons.
selector('looks',look=>{
 const change=starting(look,state.blend,state.age)
 set({...change,side:state.side,lighting:state.lighting,studio:state.studio,tone:state.studio?state.tone:change.tone})
})
selector('light',id=>{state.lighting=id;selection('light',id);lighting()})
selector('tones',tone=>{state.tone=tone;selection('tones',tone);active?.tint(color());lighting()})
selector('views',changeView)
selector('poses',changePose)
selector('surface',id=>{
 state.plain=id==='plain'
 const before=finishKey(stamp())
 if(!state.plain){
  state.cartoon=id==='soft'
  if(!state.cartoon)state.studio=id==='studio'
 }
 if(before!==finishKey(stamp()))schedule()
 else if(active?.finish){active.finish.enabled=!state.plain;invalidate()}
 sync()
})
$('rings').onchange=()=>{state.drawn=$('rings').checked;sync();schedule()}
selector('ridge-shape',id=>{
 if((state.ridgeShape??'flat')===id)return
 state.ridgeShape=id;sync();schedule()
})
$('filmHand').onclick=()=>set(filmHand())
$('reset').onclick=()=>set(starting())
$('resetShape').onclick=()=>{
 state.blend=state.age=0;state.skinEdits={};state.adjusted=[];state.shape=blendShape(shapes[state.look]);sync();schedule()
}
$('faces').onclick=()=>{state.side=state.side==='right'?'left':'right';focus=true;sync();schedule()}
$('toggle').onclick=()=>{$('toggle').setAttribute('aria-expanded',String(!document.body.classList.toggle('compact')))}
$('recenter').onclick=frame
$('retry').onclick=()=>app?schedule():location.reload()
function download(blob,name){
 const a=document.createElement('a'),url=URL.createObjectURL(blob)
 a.href=url;a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(url),30000)
}
$('save').onclick=()=>{
 const profile=profileFor({skin:color(),ridgeSpacing:state.spacing,coreDensity:state.coreDensity,print:state.cartoon?'W-3141':'W-0032'})
 const doc={format:'whorl-form/1',settings:state,profile,finish:fitting()}
 if(filming(state)){doc.appearance=filmLook.id;doc.pitch=filmLook.pitch}
 download(new Blob([JSON.stringify(doc,null,2)+'\n'],{type:'application/json'}),'whorl-'+(filming(state)?'film':state.look)+'.json')
}
function parse(file){
 const {format,settings:s}=JSON.parse(file)
 if(format!=='whorl-form/1'||!s||!s.shape)throw RangeError()
 const next=starting()
 if(s.studio!==undefined){
  if(typeof s.studio!=='boolean')throw RangeError()
  next.studio=s.studio
 }
 for(const [key,options] of Object.entries({
  look:Object.keys(shapes),tone:Object.keys(colors),side:['left','right'],
  ...choices,
  plain:[true,false],cartoon:[true,false],drawn:[true,false]
 })){
  if(!options.includes(s[key]))throw RangeError()
  next[key]=s[key]
 }
 if(!Number.isFinite(s.spacing)||s.spacing<.7||s.spacing>2.5||
    !Number.isInteger(s.rings)||s.rings<3||s.rings>14)throw RangeError()
 if(s.coreDensity!==undefined){
  if(!Number.isFinite(s.coreDensity)||s.coreDensity<1||s.coreDensity>1.3)throw RangeError()
  next.coreDensity=s.coreDensity
 }
 next.spacing=s.spacing;next.rings=s.rings
 if(s.ridgeShape!==undefined){
  if(!['flat','rounded'].includes(s.ridgeShape))throw RangeError()
  next.ridgeShape=s.ridgeShape
 }
 if(s.blend!==undefined){
  if(!Number.isFinite(s.blend)||Math.abs(s.blend)>1)throw RangeError()
  next.blend=s.blend
 }
 if(s.age!==undefined)next.age=s.age
 if(s.skinEdits!==undefined)next.skinEdits=s.skinEdits
 skinDetails(next.age,next.skinEdits)
 if(s.adjusted!==undefined){
  if(!Array.isArray(s.adjusted)||s.adjusted.some(k=>typeof k!=='string'||!Object.hasOwn(proportions,k)))throw RangeError()
  next.adjusted=[...new Set(s.adjusted)]
 }
 // Earlier files contain only the original set of dimensions. Preserve
 // their actual values, including individually tuned proportions.
 for(const k of Object.keys(proportions)){
  if(Object.hasOwn(s.shape,k)||Object.hasOwn(shapes[next.look],k))next.shape[k]=s.shape[k]
 }
 formProfile(next.shape)
 const baseline=mixedShape(next,next.blend)
 for(const k of Object.keys(proportions))if(next.shape[k]!==baseline[k])next.adjusted.push(k)
 if(closely(next.view))next.pose='open'
 return next
}
$('load').onclick=()=>$('picker').click()
$('picker').onchange=async()=>{
 const f=$('picker').files[0];$('picker').value=''
 if(!f)return
 try{
  if(f.size>64000)throw RangeError()
  set(parse(await f.text()))
 }catch{
  message('Choose a Whorl hand settings file. Your hand is unchanged.','invalid')
 }
}

// The live view has a transparent WebGL canvas on a studio backdrop.
// Include that same background in the exported PNG, without the controls.
$('shot').onclick=async()=>{
 if(!active||tween||root.dataset.state==='loading')return
 const generation=serial
 for(let i=0;root.dataset.settled!=='yes'&&i<120;i++)await new Promise(requestAnimationFrame)
 if(generation!==serial)return
 const out=document.createElement('canvas'),w=out.width=canvas.width,h=out.height=canvas.height
 const ctx=out.getContext('2d')
 const [u,v,stops]={
  ink:[.48,.34,[[0,'#11294a'],[.44,'#091b33'],[.78,'#03101d'],[1,'#020b14']]],
  studio:[.47,.42,[[0,'#201c22'],[.75,'#100d13'],[1,'#09080b']]],
  clay:[.45,.40,[[0,'#ede4dd'],[.69,'#d8cfcb'],[1,'#c4b9b6']]]
 }[state.lighting]
 ctx.save();ctx.translate(w*u,h*v);ctx.scale(w*(1-u),h*(1-v))
 const bg=ctx.createRadialGradient(0,0,0,0,0,Math.SQRT2)
 for(const [stop,hex] of stops)bg.addColorStop(stop,hex)
 ctx.fillStyle=bg;ctx.fillRect(-2,-2,4,4);ctx.restore()
 ctx.drawImage(canvas,0,0)
 const name='whorl-'+state.look+'-'+state.view+'.png'
 out.toBlob(blob=>{if(blob)download(blob,name)})
}
canvas.addEventListener('keydown',e=>{
 const move={ArrowLeft:['rotateLeft',.12],ArrowRight:['rotateLeft',-.12],ArrowUp:['rotateUp',.12],ArrowDown:['rotateUp',-.12],'+':['dollyIn',.9],'-':['dollyOut',.9]}[e.key]
 if(!move||!app)return
 e.preventDefault();focus=false;app.orbit[move[0]](move[1])
})
sync()
// Let the browser paint the labeled preview before WebGL initializes.
// A background tab or a slow decoder must still be able to start the solve.
function startStudio(){
 try{
  app=studio(canvas,{onMove:invalidate,preserve:true})
  app.stills?.autofocus(()=>{root.dataset.settled='no';wake()},{
   button:$('autoFocus'),enabled:()=>!!active?.finish&&!drag&&!tween
  })
  app.orbit.addEventListener('start',()=>{drag=true;focus=false;invalidate()})
  app.orbit.addEventListener('end',()=>{drag=false;invalidate()})
  new ResizeObserver(resize).observe(canvas)
  resize();schedule()
 }catch(e){
  console.error(e)
  message('This view needs WebGL 2. Check graphics acceleration.','error')
 }
}
if(useHero&&state.view==='hand'){
 let pending=true
 function begin(){
  if(!pending)return
  pending=false
  startStudio()
 }
 function waitForPreview(){
  if(!pending)return
  requestAnimationFrame(root.dataset.poster?begin:waitForPreview)
 }
 setTimeout(begin,350)
 requestAnimationFrame(waitForPreview)
}else startStudio()
