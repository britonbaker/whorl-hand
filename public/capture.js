import {outline,standard} from './morphology.js'
import {measureComplexion} from './complexion.js'
import {traceFolds,insidePalm,palmMap,measureWrist,jointLines} from './creases.js'
import {inspect,fit,distance,tips,swatch,cap,widths,measurePoints} from './fit.js'
const $=id=>document.getElementById(id)
let loader
function landmarker(){
 if(!loader)loader=import('./vision_bundle.mjs').then(async({HandLandmarker,FilesetResolver})=>{
  const wasm=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm')
  return HandLandmarker.createFromOptions(wasm,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'},numHands:2,runningMode:'IMAGE',minHandDetectionConfidence:.55})
 }).catch(e=>{loader=null;throw e})
 return loader
}
const guide=new Path2D('M270 627 Q271 552 241 518 L176 440 Q153 404 123 350 Q72 293 104 293 Q134 289 167 331 L212 363 Q227 376 237 351 L166 126 Q152 79 179 77 Q201 71 211 108 L268 294 Q280 317 280 282 L273 77 Q270 29 299 29 Q327 29 328 75 L338 273 Q343 305 356 266 L395 113 Q402 72 427 80 Q451 84 440 128 L402 315 Q399 350 418 319 L482 180 Q498 145 520 154 Q544 164 522 209 L453 394 Q444 482 411 512 Q394 544 396 627')
const anchors=[[331,562],[118,320],[185,99],[300,58],[419,104],[505,173]]
function skeleton(g,p,unit){
 g.lineCap='round';g.lineJoin='round';g.lineWidth=unit*2.2
 g.strokeStyle='#dbfff1aa';g.fillStyle='#ecfff9'
 for(const finger of tips){
  g.beginPath();g.moveTo(...p[0])
  for(let k=finger-3;k<=finger;k++)g.lineTo(...p[k])
  g.stroke()
 }
 for(const [x,y] of p){g.beginPath();g.arc(x,y,4.2*unit,0,Math.PI*2);g.fill()}
}
export function captureFlow(onFit,renderFit){
 const dialog=$('scan'),canvas=$('capture'),g=canvas.getContext('2d',{willReadFrequently:true})
 const video=document.createElement('video')
 video.playsInline=true;video.muted=true
 const notice=s=>{if($('feedback').textContent!==s)$('feedback').textContent=s}
 let side,back,queue,pair,stream,job=0,timer,views,observed,mirror=false,reviewFrame=null,drag=null
 function stop(){
  job++;clearTimeout(timer)
  stream?.getTracks().forEach(t=>t.stop())
  stream=null;video.srcObject=null
 }
 function erase(){
  canvas.width=660;canvas.height=700;observed=null;drag=null;stroke=null
  if(reviewFrame){reviewFrame.photo.width=1;reviewFrame=null}
 }
 function scaleInfo(){
  const measured=(views[0]||observed).size
  const used=reviewFrame?.estimate.scanShape?.used
  $('resultSize').textContent=(measured?'Hand length ≈ '+measured+' mm':'Scale unset · Keeps current length')+(used==null?'':' · '+used+'/18 widths · depth estimated')
 }
 function drawScale(){
  const {photo,result,line}=reviewFrame
  const unit=result.span/500
  g.drawImage(photo,0,0)
  g.save();g.lineCap='round';g.shadowColor='#000b';g.shadowBlur=5*unit
  for(const [pts,color,thick] of [[[result.p[0],result.p[12]],'#ffffffcc',2],[line,'#77ffd4',3.2]]){
   g.strokeStyle=color;g.fillStyle=color;g.lineWidth=unit*thick
   g.beginPath();g.moveTo(...pts[0]);g.lineTo(...pts[1]);g.stroke()
   for(const pt of pts){
    g.beginPath();g.arc(...pt,unit*3.4,0,Math.PI*2);g.fill()
    if(pts===line){g.beginPath();g.arc(...pt,unit*13,0,Math.PI*2);g.stroke()}
   }
  }
  g.restore()
  const dist=distance(...line),mm=+$('known').value,size=Math.round(result.span*mm/dist)
  const ok=dist>=result.span*.12&&mm>=10&&mm<=300&&size>=145&&size<=225
  reviewFrame.scale=ok?mm/dist:0
  $('applyScale').disabled=!ok
  $('applyScale').textContent=observed.size?'Remove scale':ok?'Use '+size+' mm hand length':'Check scale · 145–225 mm supported'
  scaleInfo()
 }
 let tool='draw',stroke,showDigits=false
 function traceOff(){
  $('trace').setAttribute('aria-pressed','false')
  $('trace').hidden=back
  if(reviewFrame?.crop){
   canvas.width=reviewFrame.photo.width;canvas.height=reviewFrame.photo.height
   reviewFrame.crop=null
  }
  $('traceTools').hidden=true
  stroke=null
 }
 function readPalm(){
  const f=reviewFrame
  if(back)return
  const image=f.photo.getContext('2d').getImageData(0,0,f.photo.width,f.photo.height)
  f.mapping=palmMap(f.result.p)
  f.detected=traceFolds(image,f.result.p)
  f.joints=jointLines(image,f.result,side)
  f.paths=f.detected.slice();f.undo=[]
  observed.wrist=measureWrist(image,f.result)
  saveLines()
 }
 function saveLines(){
  const f=reviewFrame
  observed.lines=$('keepLines').checked?f.paths:[]
  observed.joints=$('keepLines').checked?f.joints.map(j=>j&&!j.off?j.params:null):[]
  f.estimate.joints=observed.joints
  f.estimate.lines=observed.lines;f.estimate.wrist=observed.wrist;f.render=null
 }
 function mapMode(digits){
  const f=reviewFrame
  showDigits=digits
  f.crop=null
  canvas.width=f.photo.width;canvas.height=f.photo.height
  $('palmEdit').hidden=digits
  $('mapDigits').setAttribute('aria-pressed',String(digits))
  $('mapPalm').setAttribute('aria-pressed',String(!digits))
  drawFolds()
 }
 $('mapPalm').onclick=()=>mapMode(false)
 $('mapDigits').onclick=()=>mapMode(true)
 function drawFolds(){
  const f=reviewFrame
  if(!f||back)return
  if(showDigits){
   g.save();g.drawImage(f.photo,0,0);g.lineCap='round'
   g.globalAlpha=+$('overlay').value/100
   for(const joint of f.joints)if(joint){
    g.beginPath()
    for(const pt of joint.points)g.lineTo(...pt)
    g.strokeStyle='#14231dcc';g.lineWidth=f.result.span*.011;g.stroke()
    g.strokeStyle=joint.off||!$('keepLines').checked?'#ddd':'#9affde'
    g.lineWidth=f.result.span*.006;g.stroke()
   }
   g.restore()
   const n=f.joints.filter(x=>x&&!x.off).length
   notice(n?n+' joint folds. Tap a highlighted line to exclude or restore it.':'No clear joint folds. The hand will use estimated folds.')
   return
  }
  if(!f.crop){
   const [x,y]=f.mapping.project(0,43)
   const w=f.result.span*.57
   f.crop=[x-w/2,y-w/2];canvas.width=canvas.height=Math.round(w)
  }
  g.save();g.fillStyle='#111';g.fillRect(0,0,canvas.width,canvas.height)
  g.translate(-f.crop[0],-f.crop[1]);g.drawImage(f.photo,0,0)
  const k=f.result.span/504
  g.lineCap='round';g.lineJoin='round'
  g.globalAlpha=+$('overlay').value/100
  for(const line of f.paths){
   g.beginPath()
   for(let i=1;i<line.length;i+=2){
    const [x,y]=f.mapping.project(line[i],line[i+1])
    if(i===1)g.moveTo(x,y);else g.lineTo(x,y)
   }
   g.strokeStyle='#13352f99';g.lineWidth=(2.5+line[0])*k;g.stroke()
   g.strokeStyle=$('keepLines').checked?'#a2ffdd':'#cccccc'
   g.lineWidth=(1.2+line[0])*k;g.stroke()
  }
  g.restore()
  $('traceUndo').disabled=!f.undo.length
  $('traceDraw').setAttribute('aria-pressed',String(tool==='draw'))
  $('traceErase').setAttribute('aria-pressed',String(tool==='erase'))
  notice((f.paths.length?f.paths.length+' palm traces. ':'No clear folds found. ')+(tool==='draw'?'Trace a missing fold with your finger.':'Touch a line to remove it.'))
 }
 $('trace').onclick=()=>{
  for(const id of ['joints','compare','measure'])$(id).setAttribute('aria-pressed','false')
  $('trace').setAttribute('aria-pressed','true')
  $('divider').hidden=$('calibrate').hidden=true
  $('traceTools').hidden=false
  tool='draw';mapMode(false)
 }
 $('overlay').oninput=drawFolds
 $('keepLines').onchange=()=>{saveLines();drawFolds()}
 $('traceDraw').onclick=()=>{tool='draw';drawFolds()}
 $('traceErase').onclick=()=>{tool='erase';drawFolds()}
 $('traceUndo').onclick=()=>{const f=reviewFrame;if(f.undo.length){f.paths=f.undo.pop();saveLines();drawFolds()}}
 $('traceReset').onclick=()=>{const f=reviewFrame;f.undo.push(f.paths);f.paths=f.detected.slice();saveLines();drawFolds()}
 function beginStroke(e){
  const f=reviewFrame,at=f.mapping.inverse(point(e))
  if(showDigits){
   const pt=point(e),near=f.joints.filter(Boolean).sort((a,b)=>distance(pt,a.points[1])-distance(pt,b.points[1]))[0]
   if(near&&distance(pt,near.points[1])<f.result.span*.051){near.off=!near.off;saveLines();drawFolds()}
   return
  }
  if(!insidePalm(...at)){notice('Trace inside the palm, between the wrist and the knuckles.');return}
  if(f.undo.length>40)f.undo.shift()
  if(tool==='erase'){
   let best=4,found
   for(const line of f.paths)for(let i=1;i<line.length;i+=2){
    const d=Math.hypot(line[i]-at[0],line[i+1]-at[1])
    if(d<best){best=d;found=line}
   }
   if(found){f.undo.push(f.paths);f.paths=f.paths.filter(l=>l!==found);saveLines();drawFolds()}
  }else{
   if(f.paths.length>=96){notice('Erase a line before adding another.');return}
   stroke=[.83,...at.map(v=>Math.round(v*10)/10)]
   f.undo.push(f.paths);f.paths=[...f.paths,stroke]
  }
 }
 function sizing(){
  traceOff()
  if(!reviewFrame||back)return
  $('measure').setAttribute('aria-pressed','true')
  for(const id of ['compare','joints'])$(id).setAttribute('aria-pressed','false')
  $('divider').hidden=true;$('calibrate').hidden=false
  notice('Drag the green ends to two ruler marks in the plane of the hand. Enter the distance between them.')
  drawScale()
 }
 $('measure').onclick=sizing
 $('known').oninput=()=>{if(reviewFrame){delete observed.size;delete observed.unit;drawScale()}}
 $('applyScale').onclick=()=>{
  if(observed.size){delete observed.size;delete observed.unit;drawScale();return}
  observed.unit=reviewFrame.scale
  observed.size=Math.round(observed.unit*reviewFrame.result.span)
  compare(false)
 }
 function compare(enabled){
  traceOff()
  if(!reviewFrame)return
  const {photo,result,estimate}=reviewFrame
  const w=canvas.width,h=canvas.height
  $('calibrate').hidden=true
  $('measure').hidden=back;$('measure').setAttribute('aria-pressed','false')
  scaleInfo()
  notice(estimate.disagreement?'The two views differ. Check joint positions or retake.':estimate.limited?'Some proportions reached their limits. Check joint positions.':enabled?'Slide across the hand to compare your photo with the fitted model.':'Drag a dot to correct a joint or fingertip.')
  $('compare').setAttribute('aria-pressed',String(enabled))
  $('joints').setAttribute('aria-pressed',String(!enabled))
  $('divider').hidden=!enabled
  g.drawImage(photo,0,0)
  if(!enabled){skeleton(g,result.p,result.span/504);return}
  const percent=+$('split').value
  $('split').style.setProperty('--v',percent+'%')
  const divider=percent*w/100
  if(!reviewFrame.render){
   const fitParams={...estimate,joints:(views[0]||observed).joints||[],lines:(views[0]||observed).lines||[],wrist:(views[0]||observed).wrist??1,traceMix:1,size:185}
   collectTone()
   fitParams.complexion=tones([...views,observed])
   if($('useTone').checked)fitParams.skin=observed.color
   else if(views[0]?.savedColor)fitParams.skin=views[0].savedColor
   reviewFrame.render=renderFit(side,fitParams,back)
  }
  // A single similarity transform registers the wrist and middle finger.
  // Mismatches elsewhere stay visible instead of warping away fit errors.
  const p=result.p,wp=p[0],mp=p[12]
  const ref=standard(side,back)
  const scale=result.span/ref.span
  const angle=Math.atan2(mp[0]-wp[0],wp[1]-mp[1])-ref.heading
  g.save()
  g.beginPath();g.rect(divider,0,w-divider,h);g.clip()
  g.fillStyle='#0d0e10';g.fillRect(0,0,w,h)
  g.translate(...wp);g.rotate(angle);g.scale(scale,scale)
  g.drawImage(reviewFrame.render,-ref.wrist[0],-ref.wrist[1])
  g.restore()
  g.fillStyle='#e6f7ff';g.fillRect(divider-1,0,2,h)
 }
 $('joints').onclick=()=>compare(false)
 $('compare').onclick=()=>compare(true)
 $('split').oninput=()=>compare(true)
 $('useTone').onchange=()=>{
  if(reviewFrame){reviewFrame.render=null;if($('calibrate').hidden)compare(!$('divider').hidden)}
 }
 function moveDivider(e){
  if(!reviewFrame||$('divider').hidden)return
  const box=canvas.getBoundingClientRect()
  const width=Math.min(box.width,box.height*canvas.width/canvas.height)
  $('split').value=cap((e.clientX-box.left-(box.width-width)/2)/width*100,0,100)
  compare(true)
 }
 function point(e){
  const b=canvas.getBoundingClientRect(),w=canvas.width,h=canvas.height
  const k=Math.min(b.width/w,b.height/h)
  const [cx,cy]=reviewFrame?.crop||[0,0]
  return [cx+cap((e.clientX-b.left-b.width/2)/k+w/2,0,w),cy+cap((e.clientY-b.top-b.height/2)/k+h/2,0,h)]
 }
 function updatePoints(result){
  traceOff()
  const f=reviewFrame
  f.result=result;f.render=null
  const {p,span,measurements}=result
  const ctx=f.photo.getContext('2d',{willReadFrequently:true})
  Object.assign(observed,{measurements,outline:outline(ctx,p,span,false,side,back),color:swatch(ctx,p,canvas.width,false),girth:widths(ctx,p,span,false)})
  $('sample').style.background=observed.color
  if(observed.unit){
   const size=Math.round(observed.unit*span)
   if(size>=145&&size<=225)observed.size=size
   else{delete observed.size;delete observed.unit}
  }
  f.estimate=fit([...views,observed],side)
  readPalm()
  $('undoPoints').hidden=result===f.original
  compare(false)
 }
 $('undoPoints').onclick=()=>updatePoints(reviewFrame.original)
 canvas.onpointerdown=e=>{
  if(!reviewFrame||!e.isPrimary||e.button!==0)return
  canvas.setPointerCapture(e.pointerId)
  if(!$('traceTools').hidden){beginStroke(e);return}
  if(!$('divider').hidden){moveDivider(e);return}
  const ruler=!$('calibrate').hidden
  const pts=ruler?reviewFrame.line:reviewFrame.result.p
  const at=point(e),d=pts.map(p=>distance(p,at)),min=Math.min(...d)
  if(!ruler&&min>reviewFrame.result.span*.072)return
  drag={index:d.indexOf(min),ruler,pts:pts.slice(),id:e.pointerId}
 }
 canvas.onpointermove=e=>{
  if(!canvas.hasPointerCapture(e.pointerId)||!reviewFrame)return
  if(!$('divider').hidden){moveDivider(e);return}
  if(stroke){
   const at=reviewFrame.mapping.inverse(point(e))
   if(insidePalm(...at)&&stroke.length<161&&Math.hypot(stroke.at(-2)-at[0],stroke.at(-1)-at[1])>.72){
    stroke.push(...at.map(v=>Math.round(v*10)/10));drawFolds()
   }
   return
  }
  if(!drag||drag.id!==e.pointerId)return
  drag.pts[drag.index]=point(e)
  if(drag.ruler){
   delete observed.size;delete observed.unit;reviewFrame.line=drag.pts;drawScale()
  }else{
   g.drawImage(reviewFrame.photo,0,0)
   skeleton(g,drag.pts,reviewFrame.result.span/504)
  }
 }
 canvas.onlostpointercapture=e=>{
  if(stroke&&reviewFrame){
   if(stroke.length<5)reviewFrame.paths=reviewFrame.undo.pop()
   stroke=null;saveLines();drawFolds();return
  }
  if(!drag||drag.id!==e.pointerId||!reviewFrame)return
  const {pts,ruler}=drag;drag=null
  if(ruler)return
  const result=measurePoints(pts,canvas.width,canvas.height,side,back)
  if(result.issue){compare(false);notice(result.issue);return}
  if(pts.some((p,i)=>p!==reviewFrame.result.p[i]))updatePoints(result)
 }
 function guideDraw(active=false,progress=0){
  const reflect=(side==='right')!==back
  if(!active){
   g.clearRect(0,0,660,700)
   const gradient=g.createRadialGradient(330,330,0,330,330,380)
   gradient.addColorStop(0,'#253336');gradient.addColorStop(1,'#111518')
   g.fillStyle=gradient;g.fillRect(0,0,660,700)
  }
  g.save()
  if(reflect){g.translate(660,0);g.scale(-1,1)}
  g.translate(0,20)
  g.lineCap='round';g.lineJoin='round';g.lineWidth=3
  g.strokeStyle=progress?'#91ffd9':'#eff7f9d9'
  g.shadowColor='#0007';g.shadowBlur=6
  if(!progress)g.setLineDash([12,9])
  g.fillStyle=progress?'#82ffc91f':'#c2f2ff0a';g.fill(guide);g.stroke(guide)
  g.restore()
  if(progress){
   g.fillStyle='#9af3da';g.fillRect(0,691,660*progress,9)
  }
 }
 function ui(mode){
  dialog.dataset.phase=mode
  $('camButton').disabled=mode==='busy'
  $('mirror').setAttribute('aria-pressed',String(mirror))
  $('scanTitle').textContent=(side==='left'?'Left':'Right')+(back?' hand · back':' palm')
  $('scanStep').textContent=back?'Optional second view':pair?(queue.length?'Pair · 1 of 2':'Pair · 2 of 2'):'Hand capture'
  $('scanHelp').textContent=back?'Turn the hand over so the nails face the camera. Keep the fingers straight.':'Spread your fingers slightly. Point them up and keep your wrist in view.'
  $('acceptPhoto').textContent=queue.length?'Use & scan right':'Use hand'
  $('addBack').hidden=back
  $('skipBack').hidden=!back
  $('upload').disabled=mode==='busy'
 }
 function reset(){
  stop();erase();guideDraw();ui('ready')
  notice(back?'Use even light and a plain background.':'Use even light. For scale, place a ruler beside your hand in the photo.')
 }
 function review(result){
  stop()
  observed={measurements:result.measurements,back,outline:outline(g,result.p,result.span,mirror,side,back),color:swatch(g,result.p,canvas.width,mirror),girth:widths(g,result.p,result.span,mirror)}
  if(mirror){
   const tmp=document.createElement('canvas')
   tmp.width=canvas.width;tmp.height=canvas.height;tmp.getContext('2d').drawImage(canvas,0,0)
   g.save();g.translate(canvas.width,0);g.scale(-1,1);g.drawImage(tmp,0,0);g.restore()
  }
  const estimate=fit([...views,observed],side)
  const photo=document.createElement('canvas')
  photo.width=canvas.width;photo.height=canvas.height
  photo.getContext('2d',{willReadFrequently:true}).drawImage(canvas,0,0)
  const x=canvas.width*(side==='left'?.91:.09),y=canvas.height*.5
  const line=[[x,y-result.span*.27],[x,y+result.span*.27]]
  reviewFrame={photo,result,estimate,line,original:result}
  $('keepLines').checked=true;$('overlay').value=85;readPalm()
  $('undoPoints').hidden=true
  $('split').value=50;compare(false)
  ui('review')
  $('useTone').checked=false
  $('sample').style.background=observed.color
 }
 async function photo(file){
  stop()
  const token=job
  ui('busy');notice('Locating finger joints…')
  let bitmap
  try{
   const detector=await landmarker()
   if(token!==job)return
   bitmap=await createImageBitmap(file)
   if(token!==job)return
   const s=Math.min(1,1400/Math.max(bitmap.width,bitmap.height))
   canvas.width=Math.max(1,Math.round(bitmap.width*s));canvas.height=Math.max(1,Math.round(bitmap.height*s))
   g.drawImage(bitmap,0,0,canvas.width,canvas.height)
   const result=inspect(detector.detect(canvas),canvas.width,canvas.height,side,back,mirror)
   if(result.issue){reset();notice(result.issue)}
   else review(result)
  }catch(e){
   if(token===job){reset();notice('Could not read this image. Try a JPEG or PNG.')}
  }finally{bitmap?.close()}
 }
 async function camera(){
  stop();erase()
  const token=job
  ui('live');notice('Starting camera…')
  try{
   const detector=await landmarker()
   if(token!==job)return
   const input=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1920},height:{ideal:1440},facingMode:'user'},audio:false})
   if(token!==job){input.getTracks().forEach(t=>t.stop());return}
   stream=input;video.srcObject=input;await video.play()
   let last=null,since=0,history=[]
   function tick(){
    if(token!==job)return
    try{
     if(video.readyState<2||!stream.active)throw Error('Stopped')
     const scale=Math.max(660/video.videoWidth,700/video.videoHeight)
     const w=scale*video.videoWidth,h=scale*video.videoHeight
     g.drawImage(video,(660-w)/2,(700-h)/2,w,h)
     const result=inspect(detector.detect(canvas),660,700,side,back,mirror)
     const {p,span}=result
     let issue=result.issue
     if(!issue){
      const delta=[0,...tips].map((k,i)=>{
       const [x,y]=anchors[i]
       return distance(p[k],[(side==='right')!==back?660-x:x,y+20])
      })
      if(span<405||span>570)issue=span<405?'Move a little closer.':'Move a little farther away.'
      else if(delta[0]>85||Math.max(...delta)>110)issue='Line up your wrist and fingertips.'
      else if(last&&tips.some(k=>distance(p[k],last[k])>17))issue='Hold steady for a moment.'
     }
     last=p
     let progress=0
     if(issue){since=0;history=[];notice(issue)}
     else{
      since||=performance.now();history.push(result.measurements)
      progress=cap((performance.now()-since)/1050,0,1)
      notice('Hold still · '+Math.floor(progress*100)+'%')
      if(progress===1&&history.length>=4){
       result.measurements=result.measurements.map((_,i)=>history.map(a=>a[i]).sort((x,y)=>x-y)[history.length>>1])
       // The live detector works on a small guide. Preserve the matching
       // native-resolution crop for line fitting when the sensor allows it.
       const factor=Math.min(2,1/scale)
       if(factor>1.06){
        canvas.width=Math.round(660*factor);canvas.height=Math.round(700*factor)
        g.drawImage(video,(660-w)*factor/2,(700-h)*factor/2,w*factor,h*factor)
        result.p=result.p.map(([x,y])=>[x*factor,y*factor]);result.span*=factor
       }
       review(result);return
      }
     }
     if(mirror){g.save();g.translate(660,0);g.scale(-1,1);g.drawImage(video,(660-w)/2,(700-h)/2,w,h);g.restore()}
     guideDraw(true,progress)
     timer=setTimeout(tick,60)
    }catch(e){reset();notice('Camera stopped. Try again or choose a photo.')}
   }
   tick()
  }catch(e){if(job===token){reset();notice('Camera unavailable. Allow access or choose a photo.')}}
 }
 function begin(which){
  side=which;views=[];back=false;mirror=false
  reset()
 }
 function collectTone(){
  if(!observed||!reviewFrame)return
  observed.regions=$('useTone').checked?measureComplexion(reviewFrame.photo.getContext('2d'),reviewFrame.result,back):null
 }
 function tones(frames){
  return frames.some(f=>f.regions)?[frames[0]?.regions??null,frames[1]?.regions??null]:null
 }
 function accept(){
  collectTone()
  const all=observed?[...views,observed]:views
  if(!all.length)return
  const params={...fit(all,side),complexion:tones(all),joints:all[0].joints||[],lines:all[0].lines||[],wrist:all[0].wrist??1,traceMix:1}
  if(all[0].size)params.size=all[0].size
  const color=observed&&$('useTone').checked?observed.color:views[0]?.savedColor
  if(color)params.skin=color
  onFit(side,params,{pair,finished:queue.length===0})
  if(queue.length)begin(queue.shift())
  else dialog.close()
 }
 $('scanClose').onclick=()=>dialog.close()
 $('camButton').onclick=camera
 $('cancelCamera').onclick=reset
 $('upload').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)photo(file)}
 $('mirror').onclick=()=>{mirror=!mirror;ui(dialog.dataset.phase);notice(mirror?'Mirror on. Choose the photo again or align to the outline.':'Mirror off.')}
 $('retake').onclick=reset
 $('addBack').onclick=()=>{
  collectTone()
  if($('useTone').checked)observed.savedColor=observed.color
  views=[observed];back=true;reset()
 }
 $('skipBack').onclick=accept
 $('acceptPhoto').onclick=accept
 dialog.addEventListener('close',()=>{stop();erase();views=[];queue=[]})
 window.addEventListener('pagehide',stop)
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)reset()})
 return which=>{
  pair=which==='both'
  queue=pair?['right']:[]
  begin(which==='both'?'left':which)
  dialog.showModal()
 }
}

