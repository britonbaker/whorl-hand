// An original camera sequence for the live scene. All geometry is rendered
// directly, including the native sampled curls and the ridges at macro scale.
import * as T from 'three'
import {smooth,RAD,freeHand} from './hands.js'
export const duration=16
const blend=(a,b,u)=>a+(b-a)*u
const ease=t=>t*t*(3-2*t)
const mix=(v,w,u)=>v.map((a,i)=>blend(a,w[i],u))
export function director(stage,state){
 const {camera,controls,first,second}=stage
 const saved=structuredClone(state),shot=stage.cameraPose()
 const dark='#080a0d'
 let cut=-1,focus
 const apply=(p,yaw,pitch,h)=>{
  const distance=h/(2*Math.tan(camera.fov*RAD/2))
  const target=new T.Vector3(...p)
  const eye=new T.Vector3().setFromSphericalCoords(distance,(90-pitch)*RAD,yaw*RAD).add(target)
  stage.applyCamera({eye:eye.toArray(),target:p})
 }
 function begin(n){
  cut=n
  state.mode=n<2?'hands':'studio'
  state.selected='right';state.pose='palm'
  state.grip=n===4?'landscape':n===5?'reach':'classic'
  state.touch=n===2||n===3
  state.wire=false
  state.strength=.98;state.offset=1;state.side='left';state.angle=51
  state.x=.13;state.y=-.19
  state.background=dark
  state.light=-15;state.exposure=.85
  camera.fov=n===1?19:25;camera.updateProjectionMatrix()
  stage.device();stage.update();stage.lighting()
  if(n===1){
   stage.preset('Detail',true)
   focus=controls.target.toArray()
  }
 }
 let lastTime=-1
 function frame(time){
  const t=Math.min(duration-.00001,Math.max(0,time))
  const n=t<4.2?0:t<6.5?1:t<9.5?2:t<12?3:t<14.2?4:5
  if(cut!==n)begin(n)
  const {w,h}=state.device
  const width=stage.camera.aspect
  const size=state.profiles.right.size/185
  if(n===0){
   const u=t/4.2
   const bends=[0,1,2,3,4].map((i)=>{
    const start=[.25,.11,.15,.22,.31][i],lag=[.2,.17,.13,.07,0][i]
    return start*(1-smooth(.1+lag,1.86+lag,t))+
      [.52,.73,.86,.91,.95][i]*(smooth(2.01+lag,2.87+lag,t)-smooth(3.11+.15-lag,4.13-lag,t))
   })
   freeHand(second,state.profiles.right,'right','custom',bends)
   const turn=smooth(-.32,2.48,t)
   state.light=-43+44*u
   stage.lighting()
   const center=blend(59,39,smooth(2.1,2.9,t)-smooth(3.2,4.16,t))
   apply([3,center*size,9],blend(157,-9,turn)-u*9,7-6*u,Math.max(304-34*u,178/width)*size)
  }else if(n===1){
   const u=(t-4.2)/2.3
   state.light=-38-30*u;stage.lighting()
   apply([focus[0]+3-4*u,focus[1]-5+8*u,focus[2]],-22+31*u,1+10*u,blend(45,24,ease(u))*size)
  }else if(n===2){
   const u=(t-6.5)/3
   stage.touch(state.x,blend(-.2,.19,smooth(.34,.68,u)),15*(1-smooth(.01,.27,u))+21*smooth(.72,1,u))
   stage.transition(smooth(.33,.81,u),true,state.x,-.2,(u-.24)*5)
   state.light=3-18*u;stage.lighting()
   apply([0,-19,0],-26+29*ease(u),13-11*u,Math.max(h+87,147/width))
  }else if(n===3){
   const u=(t-9.5)/2.5
   state.wire=true;state.split=smooth(0,.52,u)-smooth(.6,1,u)
   stage.touch(.05,-.08,3.1*(1-smooth(0,.41,u)))
   apply([0,-14,2],7-28*ease(u),7,Math.max(196,128/width))
  }else if(n===4){
   const u=(t-12)/2.2
   stage.thumbs(4*Math.max(0,Math.sin(u*4*Math.PI)),5*Math.max(0,-Math.sin(u*4*Math.PI)))
   apply([0,-9,5],-8+16*u,18-11*u,Math.max(203,(h+39)/width))
  }else{
   const u=(t-14.2)/1.8
   apply([-9,-18,2],-25+23*ease(u),8-4*u,Math.max(h+74,144/width))
  }
  stage.draw(lastTime<0||time<lastTime||time-lastTime>.2?Infinity:time-lastTime)
  lastTime=time
  return n
 }
 function end(){
  Object.assign(state,saved)
  camera.fov=shot.fov;camera.updateProjectionMatrix()
  stage.device();stage.update();stage.lighting();stage.applyCamera(shot);stage.request()
 }
 return {frame,end}
}

