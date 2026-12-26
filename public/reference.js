import {data,hold,newHand} from './hands.js'
import {plane,matchGrip} from './calibration.js'
const $=id=>document.getElementById(id)
const press=(id,on)=>$(id).setAttribute('aria-pressed',String(on))
const visible=(id,on)=>$(id).hidden=!on
const labels=['Top left','Top right','Bottom right','Bottom left','Index','Middle','Ring','Little','Wrist']
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
// Project the solved surface in the rectified phone plane. Keep only the
// visible side of the slab, so the thumb will not show through the phone.
function outline(hand,project,device,canvas,faces){
 const w=540,h=Math.round(w*canvas.height/canvas.width),k=w/canvas.width
 const mask=new Uint8Array(w*h)
 const points=new Float32Array(hand.length/2)
 for(let j=0;j<hand.length;j+=4){
  const x=hand[j],y=hand[j+1],z=hand[j+2]
  let [u,v]=project([x,y])
  if(z> -device.t+.7&&Math.abs(x)<device.w/2&&Math.abs(y)<device.h/2)u=NaN
  points[j/2]=u*k;points[j/2+1]=v*k
 }
 for(let j=0;j<faces.length;j+=3){
  const a=faces[j]*2,b=faces[j+1]*2,c=faces[j+2]*2
  const x=points[a],y=points[a+1],u=points[b],v=points[b+1],s=points[c],t=points[c+1]
  if(!Number.isFinite(x+u+s+y+v+t))continue
  const left=Math.max(0,Math.floor(Math.min(x,u,s))),right=Math.min(w-1,Math.ceil(Math.max(x,u,s)))
  const bot=Math.min(h-1,Math.ceil(Math.max(y,v,t)))
  for(let Y=Math.max(0,Math.floor(Math.min(y,v,t)));Y<=bot;Y++)for(let X=left;X<=right;X++){
   const e=(u-x)*(Y-y)-(v-y)*(X-x),f=(s-u)*(Y-v)-(t-v)*(X-u),g=(x-s)*(Y-t)-(y-t)*(X-s)
   if(e>=0&&f>=0&&g>=0||e<=0&&f<=0&&g<=0)mask[Y*w+X]=1
  }
 }
 const out=document.createElement('canvas')
 out.width=w;out.height=h
 const ctx=out.getContext('2d')
 ctx.fillStyle='#9affd6'
 for(let i=w;i<mask.length-w;i++)if(mask[i]&&(!mask[i-w]||!mask[i+w]||!mask[i-1]||!mask[i+1]))ctx.fillRect(i%w,(i/w)|0,2,2)
 return out
}
export function gripCapture(state,onApply){
 const dialog=$('gripScan'),canvas=$('backPhoto'),ctx=canvas.getContext('2d')
 let photo,marks,active,phase,side,drag,result,mapping,overlays,useNew=true,job=0
 const enough=()=>marks.slice(4,8).filter(Boolean).length>=2
 const msg=s=>{$('fitNotice').textContent=s}
 function draw(){
  if(!photo)return
  const w=canvas.width,h=canvas.height
  ctx.drawImage(photo,0,0,w,h)
  const unit=Math.max(w/610,h/630)*Math.max(1,440/Math.max(250,canvas.clientWidth))
  ctx.save()
  ctx.lineWidth=1.7*unit;ctx.lineJoin='round'
  if(phase!==3){
   ctx.strokeStyle='#a3ffde'
   ctx.beginPath()
   for(let i=0;i<4;i++){if(!marks[i])break;ctx.lineTo(...marks[i])}
   if(marks[3])ctx.closePath()
   ctx.stroke()
  }else{
   const a=+$('alphaFit').value/100
   ctx.globalAlpha=a;ctx.drawImage(overlays[useNew?1:0],0,0,w,h)
   const predicted=useNew?result.positions:result.original
   for(let i=0;i<5;i++)if(marks[i+4]){
    const [x,y]=mapping.project(predicted[i])
    ctx.beginPath();ctx.moveTo(...marks[i+4]);ctx.lineTo(x,y);ctx.strokeStyle='#f7f7f7';ctx.stroke()
    ctx.beginPath();ctx.arc(x,y,5*unit,0,2*Math.PI);ctx.strokeStyle='#93ffcb';ctx.stroke()
   }
  }
  if(phase){
   ctx.font='600 '+(12*unit)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle'
   marks.forEach((p,i)=>{
    if(!p||phase===1&&i>=4||phase>=2&&i<4)return
    const [x,y]=p
    ctx.fillStyle=phase===3?'#ffc684':i===active?'#fff':'#a2ffdc'
    ctx.strokeStyle='#162824'
    ctx.beginPath();ctx.arc(x,y,(phase===3?3:10)*unit,0,Math.PI*2);ctx.fill();ctx.stroke()
    if(phase!==3){ctx.fillStyle='#11241f';ctx.fillText(i<4?i+1:i===8?'W':i-3,x,y)}
   })
  }
  ctx.restore()
 }
 function update(note=''){
  visible('matchSide',phase===0);visible('chooseGrip',phase===0)
  visible('pinControls',phase===1||phase===2);visible('fitReview',phase===3)
  visible('nextFit',phase>0);visible('newPhoto',phase>0)
  visible('skipMark',phase===2);$('previousMark').disabled=active===0
  $('skipMark').textContent=active===8?'Skip wrist':'Skip hidden nail'
  press('fitLeft',side==='left');press('fitRight',side==='right')
  press('oldFit',!useNew);press('newFit',useNew)
  $('gripStep').textContent=(side==='left'?'Left':'Right')+' hand · '+['Thumb reach','Phone outline','Contact points','Check the fit'][phase]
  $('gripTitle').textContent=['Match my grip','Mark the corners','Mark your grip','Review the match'][phase]
  $('gripHelp').textContent=[
   'Hold a phone or a similar object upright. Photograph the back straight on, with the four corners, nails and wrist in view. Set phone size under Device first.',
   'Tap each corner clockwise from the top left. Aim where the straight edges would meet. Drag a point to refine it.',
   'Tap the center of each visible nail in order. Finish at the middle of your wrist where it meets the hand. Skip any hidden point.',
   'Mint shows the projected hand and nail centers. Peach dots show your marks. Depth and thumb contact are inferred.'
  ][phase]
  $('nextFit').textContent=['','Mark nails','Fit grip','Use this grip'][phase]
  $('nextFit').disabled=phase===1?marks.slice(0,4).some(p=>!p):phase===2?!enough():false
  const list=$('matchMarks');list.replaceChildren()
  if(phase===1||phase===2){
   for(let i=phase===1?0:4;i<(phase===1?4:9);i++){
    const b=document.createElement('button')
    b.textContent=i===8?'W':i<4?i+1:i-3
    b.setAttribute('aria-pressed',String(active===i));b.setAttribute('aria-label',labels[i])
    if(marks[i])b.className='set'
    b.onclick=()=>{active=i;update()};list.append(b)
   }
   if(!note)note=(marks[active]?'Adjust · ':'Next · ')+labels[active]
  }else if(phase===3){
   note='Projected error '+(useNew?result.error:result.before).toFixed(1)+' mm'+(result.error>8?' · Check marks and device size.':'')
  }
  msg(note);draw()
 }
 function setPhoto(img){
  const w=img.width,h=img.height
  if(!w||!h||w/h<.33||w/h>3)throw Error('Use a regular portrait or landscape photo.')
  const scale=Math.min(1,1800/Math.max(w,h))
  canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
  photo=document.createElement('canvas');photo.width=canvas.width;photo.height=canvas.height
  photo.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
 }
 function clear(){
  job++;marks=Array(9).fill(null);result=mapping=overlays=drag=null
  photo=null;canvas.width=canvas.height=900
  active=phase=0;$('nextFit').disabled=false
 }
 async function intro(which){
  clear();side=which
  const id=job
  update()
  const img=new Image()
  img.onload=()=>{if(id===job){setPhoto(img);draw()}}
  img.src='example-'+side+'.webp'
 }
 async function load(file){
  if(!file)return
  const id=++job
  let image
  try{
   image=await createImageBitmap(file)
   if(id!==job)return
   setPhoto(image);phase=1;update()
  }catch(e){msg('Choose a readable JPEG, PNG or WebP with the whole phone visible.')}
  finally{image?.close()}
 }
 function position(e){
  const r=canvas.getBoundingClientRect(),w=canvas.width,h=canvas.height
  const f=Math.min(r.width/w,r.height/h)
  return [(e.clientX-r.left-r.width/2)/f+w/2,(e.clientY-r.top-r.height/2)/f+h/2]
 }
 function valid([x,y]){return x>=0&&x<canvas.width&&y>=0&&y<canvas.height}
 canvas.onpointerdown=e=>{
  if(![1,2].includes(phase)||!e.isPrimary||e.button!==0)return
  const p=position(e);if(!valid(p))return
  const a=phase===1?0:4,b=phase===1?4:9
  const nearby=marks.map((q,i)=>q&&i>=a&&i<b?dist(q,p):Infinity)
  const min=Math.min(...nearby),near=min<Math.max(canvas.width,canvas.height)*.027
  if(near)active=nearby.indexOf(min)
  drag={id:e.pointerId,advance:!near||!marks[active]}
  canvas.setPointerCapture(e.pointerId)
  marks[active]=p;draw()
 }
 canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return
  const p=position(e);if(valid(p)){marks[active]=p;draw()}
 }
 canvas.onlostpointercapture=e=>{
  if(drag?.id!==e.pointerId)return
  if(drag.advance&&active<(phase===1?3:8))active++
  drag=null;update()
 }
 $('skipMark').onclick=()=>{marks[active]=null;if(active<8)active++;update()}
 $('previousMark').onclick=()=>{if(active===4)phase=1;active=Math.max(0,active-1);update()}
 $('editPins').onclick=()=>{phase=2;active=4;update()}
 $('oldFit').onclick=()=>{useNew=false;update()}
 $('newFit').onclick=()=>{useNew=true;update()}
 $('alphaFit').oninput=draw
 $('nextFit').onclick=async()=>{
  try{
   if(phase===1){
    mapping=plane(marks.slice(0,4),state.device,side)
    phase=2;active=4;update();return
   }
   if(phase===2){
    const id=job
    msg('Fitting finger angles and wrist…');$('nextFit').disabled=true
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    if(id!==job||phase!==2)return
    result=matchGrip(data,state,side,marks.slice(4).map(p=>p&&mapping.rectify(p)))
    overlays=[null,result.fit].map(gripFit=>{
     const model=newHand()
     try{
      hold(model,{...state.profiles[side],gripFit},side,{...state,side,grip:'reach'})
      const p=model.geometry.attributes.position,hand=new Float32Array(p.count*4)
      for(let i=0;i<p.count;i++){hand[i*4]=p.getX(i);hand[i*4+1]=p.getY(i);hand[i*4+2]=p.getZ(i)}
      return outline(hand,mapping.project,state.device,canvas,model.geometry.index.array)
     }finally{model.geometry.dispose();model.material.forEach(m=>m.dispose())}
    })
    useNew=true;phase=3;update();return
   }
   if(phase===3){
    const fit=result.fit
    dialog.close();onApply(side,fit)
   }
  }catch(e){update(e.message)}
 }
 for(const [btn,input] of [['getPhoto','referenceFile'],['shootGrip','referenceCamera']]){
  $(btn).onclick=()=>$(input).click()
  $(input).onchange=e=>{const f=e.target.files[0];e.target.value='';load(f)}
 }
 $('sampleGrip').onclick=async()=>{
  const id=job
  try{
   const points=await fetch('examples.json').then(r=>r.json())
   if(job!==id)return
   if(!photo){msg('Wait for the example to load.');return}
   marks=points[side];phase=1;active=0;update('Example · Corners and nails are premarked. Adjust any point.')
  }catch{msg('Example unavailable. Choose your own photo.')}
 }
 $('newPhoto').onclick=()=>intro(side)
 $('fitLeft').onclick=()=>intro('left');$('fitRight').onclick=()=>intro('right')
 $('closeMatch').onclick=()=>dialog.close()
 dialog.addEventListener('close',clear)
 return which=>{intro(which);dialog.showModal()}
}
