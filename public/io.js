import {printReady} from './print-fit.js'
import {parsePrint} from './whorl-pads.js'
import {readShape} from './morphology.js'
import {anatomy} from './field-rig.js'
import {creature} from './creature.js'
import {biology} from './biology.js'
import {readComplexion} from './complexion.js'
import {exportSkin,packHands} from './bridge.js'
import {readFit} from './calibration.js'
import * as T from 'three'
import {defaults} from './stage.js'
export function download(blob,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob)
 a.download=name
 document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
export function saveScene(stage,state,artName){
 const record={schema:'hand-studio/93',state,camera:stage.cameraPose(),media:artName||null}
 download(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}),'Hand Studio.json')
}
export function readScene(str){
 const {schema,state:s,camera,media}=JSON.parse(str)
 if(schema!=='hand-studio/93')throw Error('Choose a Hand Studio scene.')
 const d=defaults()
 function check(ok){if(!ok)throw Error('The scene has invalid or missing values.')}
 function number(v,a,b){check(Number.isFinite(v)&&v>=a&&v<=b);return v}
 function color(v){check(typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v));return v}
 const enums={mode:['hands','studio'],side:['left','right'],selected:['left','right','both'],grip:['classic','reach','landscape'],pose:['palm','point','curl','relax'],fit:['cover','contain'],motion:['Tap','Swipe','Thumbs','Orbit','Turn','Reveal'],view:['Hero','Front','Edge','Back','Detail','Nails','Folds','Touch','Pressure','']}
 d.split=number(s.split??.5,0,1)
 d.forearm=number(s.forearm??102,68,132)
 if(s.physics!=null){
  const {mass,friction,motion}=s.physics
  d.physics={mass:number(mass,90,360),friction:number(friction,.12,1.2),motion:number(motion,0,1)}
 }
 d.gripPressure=number(s.gripPressure??.65,0,1)
 d.pressure=number(s.pressure??.6,0,1)
 check(['free','1/1','4/5','2/3','9/16','16/9'].includes(s.aspect??'free'))
 d.aspect=s.aspect??'free'
 enums.pose.push('custom')
 for(const k of ['leftThumb','rightThumb'])d[k]=number(s[k]??d[k],-8,20)
 if(s.bends)for(const side of ['left','right']){
  // Scenes before 121 have five curls; the sixth value is thumb spread.
  check(Array.isArray(s.bends[side])&&(s.bends[side].length===5||s.bends[side].length===6))
  d.bends[side]=[...s.bends[side].slice(0,5).map(n=>number(n,0,1)),number(s.bends[side][5]??0,-1,1)]
  if(s.drive!=null){
   for(const key of ['deep','extensor']){
    const row=s.drive[side]?.[key]
    check(Array.isArray(row)&&row.length===5)
    d.drive[side][key]=row.map(v=>number(v,0,key==='deep'?1.4:1))
   }
  }
  if(s.hinges){
   check(Array.isArray(s.hinges[side])&&s.hinges[side].length===9)
   d.hinges[side]=s.hinges[side].map(n=>number(n,-.12,.12))
  }
 }
 for(const [key,allowed] of Object.entries(enums)){check(allowed.includes(s[key]));d[key]=s[key]}
 for(const k of ['touch','island','wire']){check(typeof s[k]==='boolean');d[k]=s[k]}
 const take=(dest,src,ranges)=>{for(const [k,min,max] of ranges)dest[k]=number(src[k],min,max)}
 take(d,s,[['x',-.4,.4],['y',-.42,.42],['angle',20,75],['offset',-16,16],['duration',1,10],['strength',0,1],['exposure',.4,2],['light',-180,180]])
 take(d.device,s.device,[['w',64,83],['h',132,171],['t',6,12],['r',7,16]])
 d.background=color(s.background);d.device.color=color(s.device.color)
 for(const side of ['left','right']){
  const profile=d.profiles[side],src=s.profiles[side]
  if(src.creature!=null){creature(src.creature);profile.creature=structuredClone(src.creature)}
  const odd=!!src.creature
  take(profile,src,odd?[['depth',.5,1.75],['palm',.55,1.7],['width',.55,1.7],['size',145,225]]:[['depth',.75,1.25],['palm',.8,1.2],['width',.8,1.2],['size',145,225]])
  check(Array.isArray(src.digits)&&src.digits.length===5)
  profile.anatomy=anatomy(src.anatomy)
  if(src.print!=null){parsePrint(src.print);profile.print=src.print}
  if(src.ridgeSpacing!=null)profile.ridgeSpacing=number(src.ridgeSpacing,.7,2.5)
  if(src.coreDensity!=null)profile.coreDensity=number(src.coreDensity,1,1.3)
  profile.scanShape=readShape(src.scanShape)
  profile.gripFit=readFit(src.gripFit)
  profile.complexion=readComplexion(src.complexion)
  profile.biology=biology(src.biology)
  profile.variation=number(src.variation??1,0,1.5)
  profile.wrist=number(src.wrist??1,...(odd?[.36,2.15]:[.86,1.15]))
  if(src.joints!==undefined){
   check(Array.isArray(src.joints)&&(src.joints.length===10||!src.joints.length))
   profile.joints=src.joints.map(line=>{
    if(line===null)return null
    check(Array.isArray(line)&&line.length===3)
    return [number(line[0],-6,6),number(line[1],-.31,.31),number(line[2],0,1)]
   })
  }
  profile.foldDepth=number(src.foldDepth??1,0,1.6)
  profile.traceMix=number(src.traceMix??1,0,1)
  if(src.lines!==undefined){
   check(Array.isArray(src.lines)&&src.lines.length<=96)
   profile.lines=src.lines.map(line=>{
    check(Array.isArray(line)&&line.length>=5&&line.length<=161&&line.length%2===1)
    return line.map((v,i)=>i?number(v,i%2?-38:0,i%2?38:86):number(v,0,1))
   })
  }
  profile.digits=src.digits.map(v=>number(v,...(odd?[.55,5.2]:[.8,1.2])))
  if(src.girth!==undefined){
   check(Array.isArray(src.girth)&&src.girth.length===5)
   profile.girth=src.girth.map(v=>number(v,...(odd?[.34,4.16]:[.84,1.16])))
  }
  profile.skin=color(src.skin);profile.nail=src.nail==='natural'?'natural':color(src.nail)
  profile.trim=number(src.trim??-.8,-1.2,1.5)
  check(['Template','Palm','Palm + back','Manual'].includes(src.source))
  profile.source=src.source
  for(const flag of ['limited','disagreement'])if(typeof src[flag]==='boolean')profile[flag]=src[flag]
 }
 for(const a of [camera.eye,camera.target]){
  check(Array.isArray(a)&&a.length===3);a.forEach(x=>number(x,-10000,10000))
 }
 check(new T.Vector3(...camera.eye).distanceTo(new T.Vector3(...camera.target))>1)
 number(camera.fov,14,46)
 return {state:d,camera,media:typeof media==='string'?media.slice(0,120):null}
}
function blob(canvas,type='image/png'){
 return new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('Browser could not encode this size.')),type))
}
function drawOutput(stage,state,canvas,alpha){
 const g=canvas.getContext('2d')
 if(alpha)g.clearRect(0,0,canvas.width,canvas.height)
 else{g.fillStyle=state.background;g.fillRect(0,0,canvas.width,canvas.height)}
 g.drawImage(stage.renderer.domElement,0,0,canvas.width,canvas.height)
}
function target(stage,size){
 const cv=document.createElement('canvas')
 const a=stage.camera.aspect
 cv.width=Math.max(2,2*Math.round(size*Math.min(1,a)/2))
 cv.height=Math.max(2,2*Math.round(size*Math.min(1,1/a)/2))
 return cv
}
export async function png(stage,state,size,alpha){
 const cv=target(stage,size)
 const renderer=stage.renderer
 renderer.setPixelRatio(1)
 try{
  renderer.setSize(cv.width,cv.height,false)
  stage.draw()
  drawOutput(stage,state,cv,alpha)
 }finally{stage.resize();stage.request()}
 download(await blob(cv),'Hand Studio.png')
}
export async function clip(stage,state,motion,progress,signal){
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)throw Error('Use Chrome or Edge to record.')
 const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m))
 if(!mime)throw Error('Video recording is unavailable in this browser.')
 const cv=target(stage,1080)
 const stream=cv.captureStream(30)
 const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:12000000})
 const chunks=[]
 rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
 let failed=false
 const done=new Promise(resolve=>{rec.onstop=resolve;rec.onerror=()=>{failed=true;resolve()}})
 const movie=stage.texture.isVideoTexture?stage.texture.image:null
 const paused=movie?.paused
 try{
  if(movie&&paused)await movie.play()
  if(state.mode==='studio'){motion.play();motion.tick()}else stage.render()
  drawOutput(stage,state,cv,false)
  rec.start()
  const begin=performance.now()
  while(!signal.aborted&&!failed){
   const u=(performance.now()-begin)/(1000*state.duration)
   if(u>=1)break
   motion.tick();drawOutput(stage,state,cv,false)
   progress(Math.round(100*u))
   await new Promise(r=>setTimeout(r,24))
  }
  if(rec.state!=='inactive')rec.stop()
  await done
  if(signal.aborted)return
  if(failed||!chunks.length)throw Error('Recording failed. Try a shorter loop.')
  const ext=mime.includes('mp4')?'mp4':'webm'
  download(new Blob(chunks,{type:mime}),'Hand Studio.'+ext)
 }finally{
  stream.getTracks().forEach(t=>t.stop());motion.stop()
  if(paused)movie.pause()
 }
}
export async function glb(stage,state){
 const {GLTFExporter}=await import('./GLTFExporter.js')
 await Promise.all([stage.first,stage.second].filter(mesh=>mesh.visible).map(printReady))
 const group=new T.Group(),hands=[]
 group.name='Hand Studio · metres';group.scale.setScalar(.001)
 const resources=new Set()
 stage.root.updateMatrixWorld()
 stage.root.traverseVisible(mesh=>{
  if(mesh.userData.guide)return
  if(mesh.userData.fibers||!mesh.isMesh||mesh===stage.dot||mesh.name==='Cover glass')return
  const hand=mesh===stage.first||mesh===stage.second
  let geometry=mesh.geometry
  if(hand){
   geometry=exportSkin(mesh,state.forearm)
   resources.add(geometry)
  }
  function plain(m){
   if(hand){
    const nail=mesh.material[1]===m
    const color=nail?(m.userData.amount.value?m.userData.tint:m.color.clone().lerp(new T.Color('#f9b2a8'),.5)):m.color
    const mat=new T.MeshStandardMaterial({color,roughness:m.roughness,vertexColors:true,transparent:m===mesh.material[2]})
    resources.add(mat);return mat
   }
   if(!m.map)return m
   const canvas=document.createElement('canvas')
   const aspect=(state.device.h-4.35)/(state.device.w-4.35)
   canvas.width=state.grip==='landscape'?Math.round(1080*aspect):1080
   canvas.height=state.grip==='landscape'?1080:Math.round(1080*aspect)
   const g=canvas.getContext('2d'),{x,y}=m.map.repeat
   g.fillStyle='black';g.fillRect(0,0,canvas.width,canvas.height)
   g.drawImage(m.map.image,(1-1/x)*canvas.width/2,(1-1/y)*canvas.height/2,canvas.width/x,canvas.height/y)
   const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace
   const mat=new T.MeshBasicMaterial({map:tex})
   resources.add(mat);resources.add(tex);return mat
  }
  const copy=new T.Mesh(geometry,hand?mesh.material.map(plain):plain(mesh.material))
  if(hand)copy.userData.handSlot=hands.push(mesh)-1
  copy.name=mesh.name;mesh.matrixWorld.decompose(copy.position,copy.quaternion,copy.scale)
  group.add(copy)
 })
 try{
  const file=await new GLTFExporter().parseAsync(group,{binary:true,onlyVisible:true})
  download(new Blob([await packHands(file,hands)],{type:'model/gltf-binary'}),'Hand Studio.glb')
 }finally{resources.forEach(r=>r.dispose())}
}
