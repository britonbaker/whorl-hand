import {director,duration} from './reel.js'
import {decorate} from './encode.js'

// Preview and MP4 export share the same shot timing and camera positions.
export function showcase(stage,state,icon,onExit){
 const $=id=>document.getElementById(id)
 const dialog=$('showcase'),frame=$('filmFrame'),time=$('filmTime'),play=$('filmPlay')
 const movie=stage.texture.isVideoTexture?stage.texture.image:null
 const paused=movie?.paused,at=movie?.currentTime||0
 const reel=director(stage,state),renderer=stage.renderer
 let position=0,running=true,previous=0,handle=0,exportNext=false,closed=false,videoStarted=false
 function show(){
  if(movie&&Number.isFinite(movie.duration)){
   const target=(at+Math.max(0,position-6.5))%movie.duration
   if(position<6.5||!running){
    if(videoStarted){movie.pause();videoStarted=false}
   }else if(!videoStarted){movie.play().catch(()=>{});videoStarted=true}
   if(!movie.seeking&&Math.abs(movie.currentTime-target)>(running?.16:.025))movie.currentTime=target
  }
  const shot=reel.frame(position)
  decorate(frame,stage,state,shot,$('filmTitles').checked)
  time.value=position
  time.style.setProperty('--v',position*100/duration+'%')
  $('timecode').textContent='0:'+String(Math.floor(position)).padStart(2,'0')
 }
 function draw(t){
  if(!running||closed)return
  if(previous)position=Math.min(duration,position+(t-previous)/1000)
  previous=t
  show()
  if(position>=duration)toggle(false)
  else handle=requestAnimationFrame(draw)
 }
 function toggle(on){
  cancelAnimationFrame(handle)
  running=on
  icon(play,on?'pause':'play')
  play.setAttribute('aria-label',on?'Pause reel':'Play reel')
  previous=0
  if(on){
   if(position>=duration)position=0
   handle=requestAnimationFrame(draw)
  }else if(movie){movie.pause();videoStarted=false}
 }
 function close(){
  if(closed)return
  closed=true;toggle(false)
  dialog.onkeydown=dialog.onclose=null
  play.onclick=time.oninput=$('filmTitles').onchange=frame.onclick=$('filmExport').onclick=null
  stage.lockSize(false);stage.controls.enabled=true
  stage.resize();reel.end()
  if(movie){
   movie.removeEventListener('seeked',seeked)
   movie.currentTime=at
   if(!paused)movie.play().catch(()=>{})
  }
  frame.width=frame.height=1
  stage.request()
  onExit(exportNext)
 }
 function seeked(){if(!running&&!closed)show()}
 dialog.onclose=close
 dialog.onkeydown=e=>{
  if(e.code==='Space'&&!e.target.matches('button,input[type=checkbox]')){
   e.preventDefault();if(!e.repeat)toggle(!running)
  }
 }
 $('filmExport').onclick=()=>{exportNext=true;dialog.close()}
 $('filmTitles').checked=$('labels').checked
 $('filmTitles').onchange=()=>{$('labels').checked=$('filmTitles').checked;show()}
 play.onclick=frame.onclick=()=>toggle(!running)
 time.oninput=()=>{toggle(false);position=+time.value;show()}
 try{
  movie?.pause();movie?.addEventListener('seeked',seeked)
  stage.controls.enabled=false;stage.lockSize(true)
  frame.width=720;frame.height=1080
  renderer.setPixelRatio(1);renderer.setSize(frame.width,frame.height,false)
  stage.camera.aspect=2/3;stage.camera.updateProjectionMatrix()
  dialog.showModal()
  show();toggle(!matchMedia('(prefers-reduced-motion: reduce)').matches)
 }catch(e){
  dialog.close();close()
  throw e
 }
}
