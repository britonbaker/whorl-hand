import {neutralDrive} from './stage.js'
import {section} from './section.js'
import {tissueControls,anatomy,anatomyDefaults} from './field-rig.js'
import {colors} from './proportions.js'
import {biology,controls} from './biology.js'
import {gripCapture} from './reference.js'
import {start,defaults} from './stage.js'
import {blank,other,skinColor,clamp} from './hands.js'
import {screenTexture} from './phone.js'
import {captureFlow} from './capture.js'
import {movement,bindPosition} from './movement.js'
import {png,clip,glb,saveScene,readScene,download} from './io.js'
import {icons} from './icons.js'
import {showcase} from './preview.js'
import {phoneControl} from './follow.js'
import {creatureDefaults,clawControls,clawDefaults,TIPS} from './creature.js'
import {creatures} from './creatures.js'

const $=id=>document.getElementById(id)
const all=selector=>Array.from(document.querySelectorAll(selector))
const visible=(id,v)=>$(id).hidden=!v
const txt=(id,value)=>$(id).textContent=value
const title=s=>s.charAt(0).toUpperCase()+s.slice(1)
const pressed=(b,on)=>b.setAttribute('aria-pressed',String(on))
function icon(node,name,label){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.65,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v)
 svg.innerHTML=icons[name]
 if(label!==undefined)node.textContent=label
 node.querySelector('svg')?.remove()
 node.prepend(svg)
}
all('[data-icon]').forEach(el=>icon(el,el.dataset.icon))
let noticeTimer
function tip(s='',time=3200){
 clearTimeout(noticeTimer);txt('tip',s)
 if(time)noticeTimer=setTimeout(()=>txt('tip',''),time)
}
const state=defaults()
if(new URLSearchParams(location.search).has('studio'))document.body.classList.remove('welcome')
export {state}
export let stage
try{stage=await start($('stage'),state,(n,total)=>{
 txt('homeStatus',n===total?'Lighting the scene…':'Loading hand geometry · '+n+' / '+total)
})}
catch(e){
 console.error(e)
 $('busy').lastElementChild.textContent='The 3D view could not load. Try refreshing in a WebGL 2 browser.'
 txt('homeStatus','The model could not load. Refresh in a WebGL 2 browser.')
 throw e
}
const sizes={compact:[67,137,7.6,11],regular:[72.7,150.2,8.25,12.3],large:[78,163,8.7,13]}
const lightPresets={soft:[0,1],rim:[-83,.94],low:[55,.68]}
const solo=()=>state.selected==='right'?'right':'left'
const profile=()=>state.profiles[solo()]
const sliders=[],palettes=[]
let panel='grip',out='png',artName='',activeURL='',exporting=false,recording=null,screenRequest=0
const motion=movement(stage,state,on=>{
 icon($('play'),on?'pause':'play')
 $('play').setAttribute('aria-label',on?'Stop motion':'Play motion')
 icon($('preview'),on?'pause':'play',on?'Stop loop':'Play loop')
 updateVisibility()
})
const stop=()=>motion.stop()
let presenting=false
$('reel').onclick=()=>{
 if(presenting||exporting)return
 stop();stage.stop();pin.arm(false);presenting=true
 showcase(stage,state,icon,save=>{
  presenting=false
  if(save){out='reel';$('export').click()}
 })
}
const drive=phoneControl(stage,()=>{stop();pin.arm(false);tip('')})
const pin=bindPosition(stage,state,stop,on=>{
 pressed($('pin'),on)
 icon($('pin'),on?'check':'crosshair',on?'Choose a point on screen':'Place fingertip')
 syncNumbers()
})
// wide: the range for a creature, whose proportions go much further.
function range(parent,label,low,high,step,unit,get,set,reset,wide){
 const root=document.createElement('label')
 root.className='slider'
 root.innerHTML='<span class="row"><span>'+label+'</span><output></output></span><input type="range" aria-label="'+label+'">'
 const el=root.querySelector('input')
 const sync=()=>{
  const [min,max]=wide&&profile().creature?wide:[low,high]
  Object.assign(el,{min,max,step})
  const value=get()
  el.value=value
  el.style.setProperty('--v',100*(+el.value-min)/(max-min)+'%')
  root.querySelector('output').value=(+el.value).toFixed(step<.1?2:step<1?1:0)+unit
 }
 const shapes=['shape','tissueSize','squeeze','phoneLoad','bends','tendons','trimJoint','girth','dimensions','thumbSliders','gripSliders','creases','nailLength','digits','creature','claw']
 let coarse=false
 function finish(){
  if(!coarse)return
  coarse=false
  stage.first.userData.pitch=stage.second.userData.pitch=undefined
  stage.update()
 }
 el.oninput=()=>{
  stop()
  if(shapes.includes(parent)&&el.matches(':active')){
   coarse=true
   stage.first.userData.pitch=stage.second.userData.pitch=1.73
  }
  set(+el.value);sync()
 }
 el.onchange=finish;el.onpointercancel=finish;el.onlostpointercapture=finish
 el.ondblclick=()=>{if(reset!==undefined){stop();set(reset);sync()}}
 $(parent).append(root)
 sliders.push(sync)
 return root
}
function syncNumbers(){sliders.forEach(f=>f())}
function palette(id,colors,get,set,custom=true){
 const wrap=$(id),buttons=[]
 const choose=value=>{stop();set(value);sync()}
 for(const [name,value] of Object.entries(colors)){
  const b=document.createElement('button')
  b.title=name;b.setAttribute('aria-label',name)
  b.style.background=value==='natural'?'linear-gradient(135deg,#f8cfc0 45%,#f7f7f7 46% 54%,#c98e7c 55%)':value
  b.onclick=()=>choose(value)
  buttons.push([b,value]);wrap.append(b)
 }
 const label=document.createElement('label'),input=document.createElement('input')
 if(custom){
  label.title='Custom color';input.type='color';input.setAttribute('aria-label',id+' custom color')
  input.oninput=()=>choose(input.value);label.append(input);wrap.append(label)
 }
 function sync(){
  const val=get()
  for(const [b,v] of buttons)pressed(b,val===v)
  label.classList.toggle('custom',!buttons.some(([,v])=>val===v))
  if(val!=='natural')input.value=val
 }
 palettes.push(sync)
}
function setHand(param,v){
 profile()[param]=v
 if(profile().source==='Template')profile().source='Manual'
 stage.update();info()
}
function resizeDevice(){
 stage.device();stage.update()
 mark('size',Object.keys(sizes).find(k=>sizes[k].every((v,i)=>v===state.device[['w','h','t','r'][i]])))
}
function syncBackground(){
 $('stage').style.background=state.background
 $('format').value=state.aspect
 $('viewport').classList.toggle('framed',state.aspect!=='free')
 const [w,h]=state.aspect.split('/').map(Number)
 $('viewport').style.setProperty('--ratio',String(w/h||1))
}
$('format').onchange=e=>{
 stop()
 state.aspect=e.target.value
 syncBackground();stage.resize()
}
function swatchPaint(param,v){
 profile()[param]=v
 skinColor(state.selected==='right'?stage.second:stage.first,profile())
 stage.request();info()
}
range('phoneLoad','Phone mass',90,360,5,' g',()=>state.physics.mass,v=>{state.physics.mass=v;stage.update()},200)
range('phoneLoad','Surface friction',.12,1.2,.01,'',()=>state.physics.friction,v=>{state.physics.friction=v;stage.update()},.58)
range('steadiness','Micro-movements',0,100,1,'%',()=>100*state.physics.motion,v=>{state.physics.motion=v/100;stage.request()},42)
range('squeeze','Grip pressure',0,100,1,'%',()=>state.gripPressure*100,v=>{state.gripPressure=v/100;stage.update()},65)
range('gripSliders','Grip strength',0,100,1,'%',()=>state.strength*100,v=>{state.strength=v/100;stage.update()},97)
range('gripSliders','Vertical offset',-12,12,1,' mm',()=>state.offset,v=>{state.offset=v;stage.update()},0)
for(const side of ['left','right']){
 const k=side+'Thumb'
 range('thumbSliders',title(side)+' thumb height',-8,20,1,' mm',()=>state[k],v=>{state[k]=v;stage.update()},defaults()[k])
}
range('pinSliders','Approach angle',26,66,1,'°',()=>state.angle,v=>{state.angle=v;stage.update();if(state.view==='Pressure')stage.preset('Pressure',true)},44)
range('pinSliders','Pad compression',0,1,.1,' mm',()=>state.pressure,v=>{state.pressure=v;stage.touch()},.6)
for(const [k,label,min,max] of [['x','Across',-39,39],['y','Height',-40,40]]){
 range('pinSliders',label,min,max,1,'%',()=>state[k]*100,v=>{state[k]=v/100;stage.touch();if(state.view==='Pressure')stage.preset('Pressure',true)},k==='x'?19:-13)
}
for(const [key,label,min,max,step] of [['w','Width',65,81,.1],['h','Height',134,169,.1],['t','Thickness',6.5,11,.1],['r','Corner radius',8,15,.1]]){
 range('dimensions',label,min,max,step,' mm',()=>state.device[key],v=>{state.device[key]=v;resizeDevice()},defaults().device[key])
}
$('frameAll').onclick=()=>{stop();pin.arm(false);stage.frameAll();mark('view','')}
range('armFade','Forearm length',68,132,1,' mm',()=>state.forearm,v=>{state.forearm=v;stage.request()},102)
range('lights','Direction',-180,180,1,'°',()=>state.light,v=>{state.light=v;stage.lighting();mark('light','')},0)
range('lights','Exposure',50,160,1,'%',()=>state.exposure*100,v=>{state.exposure=v/100;stage.lighting();mark('light','')},100)
function perspective(v){
 const c=stage.camera,ratio=Math.tan(c.fov*Math.PI/360)/Math.tan(v*Math.PI/360),target=stage.controls.target
 c.position.sub(target).multiplyScalar(ratio).add(target)
 c.fov=v;c.updateProjectionMatrix();stage.controls.update();stage.request()
 mark('lens',String(v))
}
range('focal','Perspective',14,46,1,'°',()=>stage.camera.fov,perspective,19)
toggles('lens',v=>perspective(+v))
range('timing','Loop length',1.5,8,.1,' s',()=>state.duration,v=>state.duration=v,2.5)
for(const [key,[label,min,max]] of Object.entries(tissueControls)){
 range(['palmWidth','wristWidth','tipTaper','film'].includes(key)?'shape':'tissueSize',label,Math.round(min*100),Math.round(max*100),1,'%',
  ()=>100*(profile().anatomy?.[key]??anatomyDefaults[key]),value=>setHand('anatomy',anatomy({...profile().anatomy,[key]:value/100})),100*anatomyDefaults[key])
}
const cutView=()=>section(solo()==='left'?stage.first:stage.second)
function viewTissue(mode){
 for(const b of all('#tissueMap button'))pressed(b,Number(b.value)===mode)
 const key=$('regionKey')
 key.hidden=!mode
 $('volumePanel').hidden=mode!==3
 key.classList.toggle('volume',mode===3)
 const [low,high]=key.querySelectorAll('span')
 low.textContent=mode===1?'0.8 mm':'Anchored'
 high.textContent=mode===1?'2.2 mm':'Loose'
 key.querySelector('small').textContent=mode===1?'Epidermis and dermis at rest':'How freely skin can slide over deeper tissue'
 if(mode===3){
  low.textContent='Soft tissue';high.textContent='Fixed to bone'
  key.querySelector('small').textContent='Coral shows muscle regions. Violet shows joint support. Positions and stiffness are estimated.'
 }
 stage.surfaceView(mode)
}
$('volumeCut').oninput=e=>{
 $('sliceDepth').textContent=e.target.value+' mm'
 stage.request()
}
for(const b of all('#tissueMap button'))b.onclick=()=>viewTissue(Number(b.value))
$('fieldControls').ontoggle=()=>{
 if(!$('fieldControls').open)viewTissue(0)
 cutView()
}
$('padDigit').onchange=cutView
$('testLoad').oninput=cutView
for(const btn of all('#cuts button'))btn.onclick=()=>{
 for(const b of all('#cuts button'))pressed(b,b===btn)
 cutView()
}
$('resetField').onclick=()=>{setHand('anatomy',anatomy());syncNumbers()}
range('shape','Hand length',145,225,1,' mm',()=>profile().size,v=>setHand('size',v),185)
range('shape','Wrist size',86,115,1,'%',()=>profile().wrist*100,v=>setHand('wrist',v/100),100,[36,215])
range('creases','Ridge spacing',70,250,1,'%',()=>100*(profile().ridgeSpacing??1),v=>setHand('ridgeSpacing',v/100),100)
range('creases','Loop & whorl density',100,130,1,'%',()=>100*(profile().coreDensity??1.15),v=>setHand('coreDensity',v/100),115)
range('creases','Fold depth',0,160,1,'%',()=>profile().foldDepth*100,v=>setHand('foldDepth',v/100),100)
range('creases','Photo influence',0,100,1,'%',()=>profile().traceMix*100,v=>setHand('traceMix',v/100),100)
range('complexion','Skin variation',0,150,1,'%',()=>profile().variation*100,v=>{swatchPaint('variation',v/100)},100)
range('nailLength','Tip adjustment',-1.2,1.5,.1,' mm',()=>profile().trim,v=>setHand('trim',v),-.8)
for(const [key,[label,min,max,base]] of Object.entries(controls)){
 const container=['density','length','melanin'].includes(key)?'fibers':
  ['seal','gloss','dry'].includes(key)?'keratin':['scatter','grain'].includes(key)?'complexion':'vascular'
 const seconds=key==='refill',scale=seconds?1:100
 range(container,label,Math.round(min*scale*100)/100,max*scale,seconds?.01:1,seconds?' s':'%',
  ()=>profile().biology[key]*scale,x=>stage.setBiology(solo(),{[key]:x/scale}),base*scale)
}
$('resetLayers').onclick=()=>{stop();stage.setBiology(solo(),biology());syncNumbers()}
function poseCustom(){
 state.pose='custom'
 if(['Detail','Nails','Folds'].includes(state.view))stage.preset('Front',true)
 mark('pose','custom');stage.update()
}
;['Thumb','Index','Middle','Ring','Little'].forEach((name,i)=>range('bends',name+' curl',0,100,1,'%',()=>state.bends[solo()][i]*100,v=>{
 state.bends[solo()][i]=v/100;poseCustom()
},0))
range('bends','Thumb spread',-100,100,1,'%',()=>(state.bends[solo()][5]??0)*100,v=>{
 state.bends[solo()][5]=v/100;poseCustom()
},0)
$('motorDigit').onchange=()=>syncNumbers()
for(const [key,label,max,base] of [['deep','Deep flexion',140,100],['extensor','Extension',100,0]]){
 range('tendons',label,0,max,1,'%',()=>100*state.drive[solo()][key][$('motorDigit').selectedIndex],v=>{
  state.drive[solo()][key][$('motorDigit').selectedIndex]=v/100;poseCustom()
 },base)
}
$('showBones').onchange=()=>{state.showBones=$('showBones').checked;stage.update()}
$('hinge').onchange=()=>syncNumbers()
range('trimJoint','Joint offset',-12,12,1,'%',()=>state.hinges[solo()][$('hinge').selectedIndex]*100,v=>{
 state.hinges[solo()][$('hinge').selectedIndex]=v/100;poseCustom()
},0)
$('applyBends').onclick=poseCustom
$('resetBends').onclick=()=>{state.drive[solo()]=neutralDrive();state.bends[solo()].fill(0);state.hinges[solo()].fill(0);poseCustom();syncNumbers()}
for(const [key,name,wide] of [['width','Hand breadth',[55,170]],['palm','Palm length',[55,170]],['depth','Thickness',[50,175]]]){
 range('shape',name,80,120,1,'%',()=>profile()[key]*100,v=>setHand(key,v/100),100,wide)
}
const digitRows=[]
;['Thumb','Index','Middle','Ring','Little'].forEach((name,i)=>digitRows[i]=range('digits',name,80,120,1,'%',()=>profile().digits[i]*100,v=>{
 const digit=profile().digits.slice();digit[i]=v/100;setHand('digits',digit)
},100,[55,300]))
;['Thumb','Index','Middle','Ring','Little'].forEach((name,i)=>digitRows[i+5]=range('girth',name+' width',84,116,1,'%',()=>profile().girth[i]*100,v=>{
 const a=profile().girth.slice();a[i]=v/100;setHand('girth',a)
},100,[34,250]))
// Hands that are not human. The first four sliders move all fingers at once;
// Finger length and Finger width above stay as each finger's own share.
const odd=()=>({...creatureDefaults,...profile().creature})
const horn=()=>({...clawDefaults,...profile().creature?.claw})
const setOdd=(key,v)=>setHand('creature',{...profile().creature,[key]:v})
const present=i=>{const c=profile().creature;return !c||(i?i<=c.fingers:c.thumb!==false)}
const human={}
const kind=()=>!profile().creature?'Human':profile().kind??''
function choose(name){
 const side=solo(),old=profile()
 if(!old.creature)human[side]=old
 if(name==='Human'){if(old.creature)state.profiles[side]=human[side]??blank()}
 else{
  const {profile:shape,skin,nail}=structuredClone(creatures[name])
  state.profiles[side]={...blank(),...shape,anatomy:anatomy(shape.anatomy),skin,nail,variation:.2,kind:name,source:'Manual'}
 }
 stage.update();stage.preset(['Front','Back'].includes(state.view)?state.view:'Front',true)
}
function seg(id,names,get,set){
 for(const [value,label] of names){
  const b=document.createElement('button');b.textContent=label
  b.onclick=()=>{stop();pin.arm(false);set(value);sync()}
  sliders.push(()=>pressed(b,get()===value));$(id).append(b)
 }
}
seg('kinds',['Human',...Object.keys(creatures)].map(n=>[n,n]),kind,choose)
seg('count',[1,2,3,4].map(n=>[n,String(n)]),()=>odd().fingers,v=>setOdd('fingers',v))
seg('tips',TIPS.map(t=>[t,title(t)]),()=>odd().tip,v=>setOdd('tip',v))
$('hasThumb').onchange=e=>{stop();setOdd('thumb',e.target.checked);sync()}
for(const [key,name,wide] of [['digits','Finger length',[55,300]],['girth','Finger thickness',[34,250]]]){
 const mean=()=>{const n=odd().fingers;return profile()[key].slice(1,n+1).reduce((a,b)=>a+b)/n}
 range('creature',name,...wide,1,'%',()=>mean()*100,v=>{
  const k=v/100/mean();setHand(key,profile()[key].map((x,i)=>i?clamp(x*k,wide[0]/100,wide[1]/100):x));syncNumbers()
 },100)
}
for(const [key,name,min,max] of [['spread','Spread',0,2.5],['taper','Taper',-.4,.6],['bulb','Bulb tips',0,1.2]])
 range('creature',name,100*min,100*max,1,'%',()=>odd()[key]*100,v=>setOdd(key,v/100),100*creatureDefaults[key])
for(const [key,name] of [['scale','Claw size'],['length','Claw length'],['width','Claw width'],['thickness','Claw thickness'],['curve','Claw curve'],['blunt','Bluntness']]){
 const [min,max]=clawControls[key]
 range('claw',name,min,max,.01,key==='length'?' × finger':'',()=>horn()[key],v=>setOdd('claw',{...profile().creature?.claw,[key]:v}),clawDefaults[key])
}
sliders.push(()=>{
 const c=profile().creature
 visible('creatureControls',!!c);visible('claw',!!c&&odd().tip==='claw');$('hasThumb').checked=odd().thumb
 digitRows.forEach((row,i)=>row.hidden=!present(i%5))
})
// The same file the bake reads.
$('saveShape').onclick=()=>{
 const p=profile(),shape={}
 for(const k of ['size','width','palm','depth','wrist','foldDepth','digits','girth','trim','anatomy','creature','ridgeSpacing','coreDensity','print'])if(p[k]!=null)shape[k]=p[k]
 download(new Blob([JSON.stringify({profile:shape},null,1)],{type:'application/json'}),'Hand shape.json')
}
palette('tones',{Ivory:'#e8b89c','Cartoon light':colors.porcelain,Sand:'#ce8e70',Honey:'#b97451',Amber:'#955c42','Cartoon dark':colors.umber,Umber:'#683d2e',Espresso:'#432720'},()=>profile().skin,v=>swatchPaint('skin',v))
palette('polish',{Natural:'natural',Porcelain:'#ede8e3',Rose:'#d8a093',Cherry:'#780f1e',Plum:'#3c1828',Ink:'#131419'},()=>profile().nail,v=>swatchPaint('nail',v))
palette('backdrops',{Black:'#000000',Graphite:'#0d0e10',Smoke:'#4e535c',Stone:'#bbb6af',Chalk:'#f3f2ed',Blue:'#20374a'},()=>state.background,v=>{state.background=v;syncBackground()})
palette('finishes',{Titanium:'#b9b5ae',Carbon:'#343539',Glacier:'#e4e7e9',Bronze:'#ad7351',Midnight:'#3a5265',Olive:'#666552'},()=>state.device.color,v=>{state.device.color=v;stage.device()})
function mark(key,val){
 all('button[data-'+key+']').forEach(b=>pressed(b,b.dataset[key]===val))
}
function toggles(key,fn){
 all('button[data-'+key+']').forEach(b=>b.onclick=()=>{
  stop();pin.arm(false);fn(b.dataset[key]);sync()
 })
}
function info(){
 const n=profile().lines.length+profile().joints.filter(Boolean).length
 const tones=profile().complexion
 visible('sampleInfo',!!tones)
 if(tones)txt('sampleInfo','Sampled color variation from '+(tones[0]&&tones[1]?'both views.':tones[0]?'the palm.':'the back of the hand.'))
 txt('creaseInfo',n?n+' fold traces. The folds respond to finger movement.':'Estimated from hand shape and bend. Review Folds during a palm scan to use your own lines.')
 $('creases').lastElementChild.hidden=!n
 const root=$('profiles');root.replaceChildren()
 for(const hand of ['left','right']){
  const b=document.createElement('button')
  const p=state.profiles[hand]
  b.innerHTML='<i></i><span>'+title(hand)+'</span><small></small>'
  b.querySelector('i').style.background=p.skin
  b.querySelector('small').textContent=p.source+' · '+Math.round(p.size)+' mm'
  b.onclick=()=>switchMode('hands',hand);root.append(b)
 }
 const pair=state.selected==='both'
 txt('handInfo',pair?'Edit each hand individually, or capture the pair in sequence.':profile().source+' · '+(profile().limited?'Estimate at limit. Check proportions.':'Photos stay on this device.'))
 icon($('scanOne'),'scan',pair?'Scan both hands':'Scan '+state.selected+' hand')
}
function updateVisibility(){
 const wide=state.grip==='landscape'
 visible('touchBlock',!wide);visible('portraitGrips',!wide)
 visible('actionArt',!wide)
 visible('nextRow',!!stage.next)
 icon($('tryMotion'),motion.playing?'pause':'play',motion.playing?'Stop motion':'Preview interaction')
 visible('pairControls',wide);pressed($('pairGrip'),wide)
 if(wide)mark('side','')
 for(const b of all('[data-motion]')){
  b.hidden=b.dataset.motion==='Thumbs'?!wide:wide&&['Tap','Swipe'].includes(b.dataset.motion)
 }
 visible('contact',state.touch)
 visible('gripSliders',state.grip==='classic')
 visible('reachNote',state.grip==='reach')
 const matched=!!state.profiles[state.side].gripFit
 visible('fitted',matched&&!wide)
 txt('fitLabel',title(state.side)+' thumb reach fitted')
 icon($('match'),'scan',matched&&!wide?'Refit my grip':'Match my grip')
 visible('individual',state.selected!=='both');visible('pairInfo',state.selected==='both')
 visible('bendControls',state.selected!=='both')
 for(const k of ['touch','island'])$(k).setAttribute('aria-checked',String(state[k]))
 pressed($('wire'),state.wire)
 visible('reveal',state.wire&&!motion.playing)
 $('wipe').value=Math.round(100*state.split)
 txt('touchTitle',title(other(state.side))+' hand touch')
 txt('motionHelp',({Tap:'The second hand taps your chosen point. Playing this adds the second hand if hidden.',Swipe:'Moves up from the target, then lifts to return. Playing this adds the second hand if hidden.',Turn:'Rotate all the way around the mockup.',Orbit:'Move the camera gently from side to side.'})[state.motion])
 visible('mediaOptions',!!artName);visible('replace',panel!=='device')
 visible('videoPlay',!!stage.texture.isVideoTexture)
 const studio=state.mode==='studio'
 if(wide&&state.motion==='Thumbs')txt('motionHelp','Alternate presses at the two thumb positions set in Grip.')
 if(state.motion==='Reveal')txt('motionHelp','Sweep across the underlying hand meshes as the camera moves.')
 const list=studio?['Hero','Front','Edge','Back',...(state.touch&&!wide?['Touch']:[])]:['Front','Back','Folds','Nails','Detail']
 if($('views').dataset.list!==list.join()){
  $('views').dataset.list=list.join();$('views').replaceChildren()
  for(const key of list){
   const b=document.createElement('button')
   b.dataset.view=key;b.textContent=key==='Detail'?'Ridges':key==='Front'&&!studio?'Palm':key
   b.onclick=()=>{
    stop();pin.arm(false)
    if(['Detail','Nails','Folds'].includes(key)){state.pose='palm';stage.update();mark('pose',state.pose)}
    stage.preset(key);mark('view',key)
   }
   $('views').append(b)
  }
 }
 mark('view',state.view)
}
function sync(){
 $('showBones').checked=state.showBones
 document.body.dataset.mode=state.mode
 for(const k of ['mode','side','grip','selected','pose','fit','motion'])mark(k,state[k])
 for(const el of all('.panel'))el.hidden=el.id!==panel
 mark('panel',panel)
 mark('lens',String(stage.camera.fov))
 mark('size',Object.keys(sizes).find(k=>sizes[k].every((v,i)=>v===state.device[['w','h','t','r'][i]])))
 mark('light',Object.keys(lightPresets).find(k=>lightPresets[k][0]===state.light&&lightPresets[k][1]===state.exposure))
 syncNumbers();palettes.forEach(fn=>fn());info();updateVisibility();syncBackground()
}
const toTop=()=>document.querySelector('aside').scrollTop=0
function switchMode(mode,selected=state.selected){
 stop();pin.arm(false);state.mode=mode;state.selected=selected;state.wire=false
 stage.update();stage.preset(mode==='hands'?'Front':'Hero',true)
 sync();toTop()
}
toggles('mode',mode=>switchMode(mode))
toggles('panel',v=>{panel=v;toTop()})
toggles('selected',v=>switchMode('hands',v))
toggles('grip',v=>{state.grip=v;stage.update()})
$('pairGrip').onclick=()=>{
 stop();pin.arm(false);state.grip='landscape';state.motion='Thumbs'
 stage.device();stage.update();stage.preset('Hero',true);sync()
}
toggles('side',v=>{
 if(state.grip==='landscape'){
  state.grip='classic';state.motion='Tap'
  if(state.side!==v)state.x=-state.x
  state.side=v;stage.device();stage.update();stage.preset('Hero',true)
  return
 }
  if(v===state.side)return
 state.x=-state.x;state.side=v;stage.update()
 if(['Hero','Edge','Touch','Pressure'].includes(state.view))stage.preset(state.view)
})
toggles('size',v=>{
 const [w,h,t,r]=sizes[v];Object.assign(state.device,{w,h,t,r});resizeDevice()
})
toggles('light',v=>{[state.light,state.exposure]=lightPresets[v];stage.lighting()})
toggles('fit',v=>{state.fit=v;stage.device()})
toggles('motion',v=>state.motion=v)
toggles('pose',v=>{
 state.pose=v;stage.update()
 if(['Detail','Nails','Folds'].includes(state.view))stage.preset('Front')
})
$('editHands').onclick=()=>switchMode('hands','both')
$('useHands').onclick=()=>{panel='grip';switchMode('studio')}
$('resetLight').onclick=()=>{state.light=0;state.exposure=1;stage.lighting();sync()}
$('touch').onclick=()=>{
 stop();pin.arm(false);state.touch=!state.touch;stage.update()
 if(!state.touch&&['Pressure','Touch'].includes(state.view))stage.preset('Hero')
 sync()
}
$('island').onclick=()=>{state.island=!state.island;stage.device();sync()}
let previousDepth=.8
$('nailStudy').onclick=()=>{
 stop();pin.arm(false)
 const name=state.view==='Pressure'?'Hero':'Pressure'
 stage.preset(name);mark('view',name)
}
$('pressStudy').onclick=()=>{
 stop();pin.arm(false)
 if(state.pressure>0){previousDepth=state.pressure;state.pressure=0}
 else state.pressure=previousDepth
 stage.touch();syncNumbers()
}
$('pin').onclick=()=>{
 stop()
 if(stage.camera.position.z<50)stage.preset('Front',true)
 pin.arm(!pin.armed);tip(pin.armed?'Click or drag on the display to place the fingertip.':'')
}
$('resetHand').onclick=()=>{
 if(!confirm('Reset this hand to the unscanned template?'))return
 state.profiles[state.selected]=blank();state.drive[solo()]=neutralDrive();state.bends[solo()].fill(0);state.hinges[solo()].fill(0);stage.update();sync()
}
$('clean').onclick=()=>{
 const on=document.body.classList.toggle('clean')
 icon($('clean'),on?'minimize':'maximize')
 $('clean').setAttribute('aria-label',on?'Show controls':'Hide controls')
 $('clean').title=on?'Show controls · H':'Hide controls · H'
}
$('resetCamera').onclick=()=>{stop();stage.preset(state.mode==='studio'?'Hero':'Front');mark('view',state.view)}
$('wire').onclick=()=>{stop();state.wire=!state.wire;if(state.split===0)state.split=.5;stage.request();updateVisibility()}
$('wipe').oninput=()=>{state.split=+$('wipe').value/100;stage.request()}
stage.controls.addEventListener('start',()=>{state.view='';mark('view','')})
$('preview').onclick=$('play').onclick=()=>{pin.arm(false);motion.play()}
let guided=false
function enterStudio(){
 document.body.classList.remove('welcome')
 stage.resize();stage.preset('Hero',true)
}
const match=gripCapture(state,(side,fit)=>{
 state.profiles[side].gripFit=fit
 if(fit){
  state.grip='reach';state.side=side;state.touch=false;state.wire=false
  state.mode='studio';state.motion='Orbit';panel='grip';stage.device()
 }
 stage.update()
 if(fit)stage.preset('Back',true)
 sync();toTop()
 tip(fit?'Grip fitted. Orbit to check contact, or use Motion to move the phone.':'Grip calibration removed.')
})
$('match').onclick=()=>{stop();pin.arm(false);match(state.side)}
$('clearMatch').onclick=()=>{
 state.profiles[state.side].gripFit=null;stage.update();sync()
 tip('Grip calibration removed.')
}
const scan=captureFlow((which,params,{finished})=>{
 const p=state.profiles[which]
 Object.assign(p,params,{gripFit:null})
 if(guided){
  if(finished){
   guided=false;panel='grip';enterStudio();switchMode('studio',which)
   tip('Both hands fitted. Choose Match my grip for a personalized hold.',5500)
  }else{stage.update();sync()}
  return
 }
 panel='grip';switchMode('hands',which)
 tip(title(which)+' profile fitted. Check your proportions before use.')
},(side,params,back)=>stage.renderFit({...state.profiles[side],...params},side,back))
$('tryDemo').onclick=()=>{enterStudio();$('stage').focus()}
$('startScan').onclick=()=>{guided=true;scan('both')}
$('scan').addEventListener('close',()=>{
 if(guided&&state.profiles.left.source!=='Template'){
  enterStudio();switchMode('hands','left')
  tip('Left hand ready. Choose Right to finish your pair.')
 }
 guided=false
})
for(const b of all('[data-scan]'))b.onclick=()=>{stop();scan(b.dataset.scan)}
$('pick').onclick=()=>$('upload').click()
$('scanOne').onclick=()=>scan(state.selected)

function mediaInfo(){
 const src=stage.texture.image
 txt('artName',artName||'Replace screen')
 txt('videoPlay',src.paused?'Play video':'Pause video')
 const g=$('thumb').getContext('2d')
 g.clearRect(0,0,84,172);g.drawImage(src,0,0,84,172)
 updateVisibility()
}
function release(){
 if(stage.texture.isVideoTexture){
  const v=stage.texture.image
  v.pause();v.removeAttribute('src');v.load()
 }
 if(activeURL)URL.revokeObjectURL(activeURL)
 activeURL='';artName=''
}
function restore(){
 stop();screenRequest++;release();stage.setScreen(null);txt('nextName','Breathe · Example');mediaInfo()
}
$('addNext').onclick=()=>$('nextFile').click()
$('removeNext').onclick=()=>{stop();screenRequest++;stage.setAfter(null);updateVisibility()}
$('tryMotion').onclick=()=>{
 if(!['Tap','Swipe'].includes(state.motion))state.motion='Swipe'
 motion.play();sync()
}
$('nextFile').onchange=async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file)return
 const url=URL.createObjectURL(file),id=++screenRequest
 try{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Unsupported image')
  const src=new Image();src.src=url;await src.decode()
  if(id!==screenRequest)return
  stop();stage.setAfter(screenTexture(src));txt('nextName',file.name);updateVisibility()
 }catch(e){tip('Choose a PNG, JPEG or WebP for the second screen.')}
 finally{URL.revokeObjectURL(url)}
}
async function loadArt(file){
 if(!file)return
 const id=++screenRequest
 let url=URL.createObjectURL(file)
 try{
  const video=file.type.startsWith('video/'),src=video?document.createElement('video'):new Image()
  if(video){
   src.playsInline=true;src.muted=true;src.loop=true
   await new Promise((ok,no)=>{src.onloadeddata=ok;src.onerror=no;src.src=url})
  }else{
   if(!['image/png','image/webp','image/jpeg','image/avif'].includes(file.type))throw Error('Unsupported type')
   src.src=url;await src.decode()
  }
  if(id!==screenRequest)return
  if(state.mode!=='studio')switchMode('studio')
  stop();release();artName=file.name;activeURL=url;url=''
  stage.setScreen(screenTexture(src))
  if(video)await src.play().catch(()=>{})
  mediaInfo();tip('Screen replaced. Set Fill or Fit in Device.')
 }catch(e){tip('Try a PNG, JPEG, WebP, MP4 or WebM supported by this browser.')}
 finally{if(url)URL.revokeObjectURL(url)}
}
$('replace').onclick=$('art').onclick=$('movie').onclick=()=>$('media').click()
$('media').onchange=e=>{const f=e.target.files[0];e.target.value='';loadArt(f)}
$('restore').onclick=restore
$('videoPlay').onclick=async()=>{
 const v=stage.texture.image
 if(v.paused)await v.play();else v.pause()
 mediaInfo()
}
window.addEventListener('dragover',e=>{e.preventDefault();$('viewport').classList.add('drag')})
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('viewport').classList.remove('drag')})
window.addEventListener('drop',e=>{
 e.preventDefault();$('viewport').classList.remove('drag')
 if(!drive.active&&!document.querySelector('dialog[open]'))loadArt(e.dataTransfer.files[0])
})
for(const b of all('[data-close]'))b.onclick=()=>b.closest('dialog').close()
$('files').onclick=()=>{stop();stage.stop();$('project').showModal()}
$('saveScene').onclick=()=>{saveScene(stage,state,artName);$('project').close()}
// Open the live rig in its own tab and hand it the current scene. The scene
// travels by message within this origin, never through a file or a server.
$('live').onclick=()=>{
 const win=open('live.html','hand-studio-live')
 if(!win)return
 const scene=JSON.parse(JSON.stringify({schema:'hand-studio/93',state}))
 const scanned=['left','right'].some(s=>state.profiles[s]?.source&&state.profiles[s].source!=='Template')
 const send=e=>{
  if(e.source!==win||e.origin!==location.origin||e.data?.type!=='hand-studio-live-ready')return
  removeEventListener('message',send)
  if(scanned)win.postMessage({type:'hand-studio-scene',scene},location.origin)
 }
 addEventListener('message',send)
}
$('loadScene').onclick=()=>$('sceneFile').click()
function install(scene){
 stop();stage.stop();pin.arm(false)
 Object.assign(state,scene.state);panel='grip';restore()
 stage.update();stage.lighting()
 stage.camera.fov=scene.camera?.fov||19;stage.camera.updateProjectionMatrix()
 sync();stage.resize();toTop()
 if(scene.camera)stage.applyCamera(scene.camera)
 else stage.preset('Hero',true)
 $('project').close()
 tip(scene.media?'Scene loaded. Drop '+scene.media+' to restore the screen.':'Scene ready.')
}
$('sceneFile').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return
 try{
  if(f.size>600000)throw Error('Invalid scene file.')
  const scene=readScene(await f.text())
  if(confirm('Open the saved scene and replace the current composition?'))install(scene)
 }catch(err){$('project').close();tip('Choose a valid Hand Studio scene file.')}
}
$('resetScene').onclick=()=>{if(confirm('Clear both profiles, artwork and scene settings?'))install({state:defaults()})}
function format(key){
 out=key;mark('out',key);visible('imageOpts',key==='png')
 visible('reelLabels',key==='reel')
 txt('outNote',key==='png'?'Save the current framing without the studio controls.':key==='clip'?
 'Record one silent '+state.duration+' s '+state.motion.toLowerCase()+' loop at 1080 px on the long edge. Keep the tab visible.'+(state.touch||!['Swipe','Tap'].includes(state.motion)?'':' This adds the touch hand.'):
 'Save the visible objects and screen frame. The Blender script reads the embedded ridge maps and tissue depths. Other viewers show basic materials.')
 txt('exportStatus','')
 icon($('download'),'download',key==='clip'?'Record loop':key==='png'?'Download PNG':'Download GLB')
 if(key==='reel'){
  txt('outNote','16 seconds · 1080 × 1620 · 30 fps · Silent MP4. A fixed camera sequence features the right hand, ridge close-up, swipe, mesh reveal, landscape grip and thumb reach. Uses both saved proportions and your current screen artwork.')
  icon($('download'),'download','Render MP4')
 }
}
all('[data-out]').forEach(b=>b.onclick=()=>format(b.dataset.out))
$('export').onclick=()=>{
 stop();stage.stop();pin.arm(false)
 const studio=state.mode==='studio'
 document.querySelector('[data-out="clip"]').hidden=!studio
 format(out==='clip'&&!studio?'png':out);$('output').showModal()
}
$('output').addEventListener('close',()=>recording?.abort())
$('download').onclick=async()=>{
 if(exporting)return
 exporting=true
 const locked=all('#output button:not([data-close]),#output input,#output select')
 locked.forEach(b=>b.disabled=true)
 try{
  txt('exportStatus','Preparing…')
  if(out==='reel'){
   recording=new AbortController()
   const {encodeReel}=await import('./encode.js')
   await encodeReel(stage,state,v=>txt('exportStatus','Rendering · '+v+'%'),recording.signal,$('labels').checked)
  }else if(out==='clip'){
   recording=new AbortController()
   await clip(stage,state,motion,v=>txt('exportStatus','Recording · '+v+'%'),recording.signal)
  }else if(out==='glb')await glb(stage,state)
  else await png(stage,state,+$('res').value,$('alpha').checked)
  $('output').close()
 }catch(e){if(e.name!=='AbortError'){console.error(e);txt('exportStatus','Export failed. '+e.message)}}
 finally{recording=null;exporting=false;locked.forEach(b=>b.disabled=false)}
}
window.addEventListener('keydown',e=>{
 if(drive.active||document.body.classList.contains('welcome'))return
 if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||e.target.matches('input,select,textarea'))return
 const key=e.key.toLowerCase()
 if(key==='escape'){
  stop();pin.arm(false)
  if(document.body.classList.contains('clean'))$('clean').click()
 }else if(key==='h')$('clean').click()
 else if(key==='w')$('wire').click()
 else if(key==='r')$('resetCamera').click()
 else if(key===' '&&state.mode==='studio'&&!e.target.closest('button,summary')){e.preventDefault();$('play').click()}
})
sync();mediaInfo();stage.render()
visible('busy',false)
$('tryDemo').disabled=$('startScan').disabled=false
txt('homeStatus','Drag the model to look around')
$('homeStatus').classList.add('ready')
function animate(){
 drive.tick()
 if(!recording&&!presenting)motion.tick()
 if(state.wire)$('viewport').style.setProperty('--split',state.split*100+'%')
 const action=state.pressure>0?'Release':'Press'
 const shot=state.view==='Pressure'?'Full grip':'Nail close-up'
 if($('nailStudy').textContent!==shot)txt('nailStudy',shot)
 if($('pressStudy').textContent!==action)txt('pressStudy',action)
 const blocked=state.grip!=='landscape'&&state.mode==='studio'&&state.touch&&stage.second.userData.obstruction>.1
 const hint=blocked?'Hovering above the other hand. Move to a clear spot to touch the glass.':'Choose a spot on the glass or drag the fingertip to move it.'
 if($('pinHint').textContent!==hint)txt('pinHint',hint)
 requestAnimationFrame(animate)
}
requestAnimationFrame(animate)

