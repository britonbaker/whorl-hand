// Show the finished first frame while the SDF is running. This is a UI
// overlay only. Never feed its pixels to WebGL, the material or export.
import poster from './film-preview.js'

export function openingFrame(canvas,state,preset,safeFrame){
 if(JSON.stringify([preset,state])!==poster.signature)return ()=>{}
 const root=document.documentElement,controller=new AbortController()
 const img=new Image(),{projection:p}=poster
 img.className='opening';img.alt='';img.draggable=false
 function align(){
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  const {top,sides}=safeFrame()
  const aspect=w/h,span=Math.min(1,aspect/.67)
  let distance=p.distance/span
  // Same framing limits as the live camera, taken from this exact SDF.
  for(const [y,z] of p.top)distance=Math.max(distance,z+y/(1-2*top))
  for(const [x,z] of p.side)distance=Math.max(distance,z+x/(aspect*(1-2*sides)))
  const height=h*p.overscan*p.distance/distance
  img.style.height=height+'px'
  img.style.width=height*(p.w/p.h)+'px'
 }
 function clear(){
  if(controller.signal.aborted)return
  controller.abort()
  observer.disconnect()
  img.remove()
  delete root.dataset.poster
 }
 const observer=new ResizeObserver(align)
 const options={capture:true,passive:true,signal:controller.signal}
 for(const type of ['pointerdown','input','change','click','wheel','keydown'])window.addEventListener(type,clear,options)
 img.onload=()=>{
  if(controller.signal.aborted||root.dataset.state!=='loading')return clear()
  canvas.after(img)
  align()
  observer.observe(canvas)
  root.dataset.poster='visible'
 }
 img.onerror=clear
 img.src=poster.image
 return clear
}
