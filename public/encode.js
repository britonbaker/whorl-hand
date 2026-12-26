// Render one deterministic frame at each timestamp, independent of display FPS.
import {duration,director} from './reel.js'
import {download} from './io.js'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const abort=signal=>{if(signal.aborted)throw new DOMException('Stopped','AbortError')}
async function seek(video,time,signal){
 if(Math.abs(video.currentTime-time)<.0005&&video.readyState>=2)return
 await new Promise((resolve,reject)=>{
  const done=()=>clear(true)
  const fail=()=>clear(false)
  const timeout=setTimeout(fail,4000)
  function clear(success){
   video.removeEventListener('seeked',done)
   signal.removeEventListener('abort',fail)
   clearTimeout(timeout)
   if(success)resolve();else reject(Error('The screen video could not seek. Try a still image.'))
  }
  video.addEventListener('seeked',done)
  signal.addEventListener('abort',fail)
  video.currentTime=time
 })
}
export function decorate(canvas,stage,state,n,labels){
 const g=canvas.getContext('2d',{alpha:false})
 const w=canvas.width,h=canvas.height
 const gr=g.createRadialGradient(.5*w,.42*h,0,.5*w,.4*h,.72*h)
 gr.addColorStop(0,'#121719');gr.addColorStop(1,'#010204')
 g.fillStyle=gr;g.fillRect(0,0,w,h)
 g.drawImage(stage.renderer.domElement,0,0,w,h)
 g.save();g.scale(w/1080,w/1080)
 if(n===3&&state.split>.003&&state.split<.997){
  g.fillStyle='#c7efffca';g.fillRect(1080*state.split-1,0,2,1620)
 }
 if(labels){
  g.font='600 19px "Segoe UI", sans-serif';g.letterSpacing='3px'
  g.fillStyle='#f4f6f8';g.textAlign='left';g.fillText('HAND STUDIO',44,64)
  const label=['01   /   FORM','02   /   RIDGES','03   /   TOUCH','04   /   MESH','05   /   TWO HANDS','06   /   REACH'][n]
  g.textAlign='right';g.fillStyle='#d2d7db';g.fillText(label,1036,64)
 }
 g.restore()
}
async function configFor(width,height,fps){
 if(!window.VideoEncoder)return
 for(const hardwareAcceleration of ['prefer-hardware','no-preference','prefer-software']){
  const config={width,height,codec:'avc1.42002a',bitrate:15000000,framerate:fps,hardwareAcceleration,avc:{format:'avc'},latencyMode:'quality'}
  try{if((await VideoEncoder.isConfigSupported(config)).supported)return config}catch{}
 }
}
export async function encodeReel(stage,state,progress,signal,labels){
 const width=1080,height=1620,fps=30
 const config=await configFor(width,height,fps)
 if(!config)throw Error('H.264 export requires a browser with WebCodecs support such as Chrome on Windows.')
 const {Muxer,ArrayBufferTarget}=await import('./mp4-muxer.mjs')
 const mux=new Muxer({target:new ArrayBufferTarget(),video:{codec:'avc',width,height,frameRate:fps},fastStart:'in-memory'})
 let failed
 const encoder=new VideoEncoder({
  output(chunk,meta){try{mux.addVideoChunk(chunk,meta)}catch(e){failed=e}},
  error(e){failed=e}
 })
 const canvas=document.createElement('canvas')
 canvas.width=width;canvas.height=height
 const movie=stage.texture.isVideoTexture?stage.texture.image:null
 const time=movie?.currentTime,paused=movie?.paused
 const reel=director(stage,state)
 const renderer=stage.renderer
 stage.controls.enabled=false
 try{
  encoder.configure(config)
  movie?.pause()
  stage.lockSize(true)
  renderer.setPixelRatio(1);renderer.setSize(width,height,false)
  stage.camera.aspect=width/height;stage.camera.updateProjectionMatrix()
  for(let i=0;i<duration*fps;i++){
   abort(signal)
   if(failed)throw failed
   const start=performance.now(),t=i/fps
   if(movie&&t>=6.5){
    await seek(movie,(time+t-6.5)%movie.duration,signal)
    stage.texture.needsUpdate=true
   }
   const n=reel.frame(t)
   decorate(canvas,stage,state,n,labels)
   const frame=new VideoFrame(canvas,{timestamp:Math.round(t*1e6),duration:Math.round(1e6/fps)})
   try{encoder.encode(frame,{keyFrame:i%60===0})}finally{frame.close()}
   // A pose rebuild can take longer than a paint. Give the dialog
   // time to paint progress and dispatch cancellation between poses.
   const heavy=performance.now()-start>40
   if(i%3===0||heavy){
    progress(Math.round(100*i/(duration*fps)))
    await wait(heavy?40:0)
    abort(signal)
   }
   while(encoder.encodeQueueSize>6&&!failed){abort(signal);await wait(3)}
  }
  await encoder.flush()
  if(failed)throw failed
  abort(signal)
  mux.finalize()
  download(new Blob([mux.target.buffer],{type:'video/mp4'}),'Hand Studio · Reel.mp4')
 }finally{
  if(encoder.state!=='closed')encoder.close()
  stage.lockSize(false)
  stage.controls.enabled=true
  stage.resize();reel.end()
  if(movie){movie.currentTime=time;if(!paused)movie.play().catch(()=>{})}
 }
}

