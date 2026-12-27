import {Quaternion, MathUtils} from 'three'

// Travel between two shots of one hand. Interpolate the point of interest
// on the hand itself, so a roll towards a fingernail goes round the finger
// instead of slicing through it. Keep manual orbiting available throughout.
export function travel(camera, orbit, stage, scene, renderer, lights) {
  const lerp=MathUtils.lerp
  const lamps=[lights.key,lights.rim,lights.fill,lights.bounce]
  let flight
  function read() {
    const ray=camera.position.clone().sub(orbit.target)
    return {
      orientation:stage.quaternion.clone(),
      focus:orbit.target.clone().applyQuaternion(stage.quaternion.clone().invert()),
      distance:ray.length(), ray:ray.normalize(),
      exposure:renderer.toneMappingExposure, room:scene.environmentIntensity,
      lighting:lamps.map(l=>({at:l.position.clone(),target:l.target?.position.clone(),power:l.intensity,color:l.color.clone()}))
    }
  }
  function advance(time) {
    if(!flight)return false
    const {a,b,start,duration,rotation}=flight
    const p=MathUtils.clamp((time-start)/duration,0,1)
    const t=p*p*p*(10+p*(-15+6*p))
    place(a,b,t,rotation)
    if(p>=1)flight=null
    return true
  }
  function place(a,b,t,rotation=new Quaternion().setFromUnitVectors(a.ray,b.ray)){
    const distance=Math.exp(lerp(Math.log(a.distance),Math.log(b.distance),t))
    // Move the aim while the field of view still contains the whole path.
    const move=Math.abs(b.distance-a.distance)<.0001?t:(distance-a.distance)/(b.distance-a.distance)
    stage.quaternion.slerpQuaternions(a.orientation,b.orientation,t)
    orbit.target.lerpVectors(a.focus,b.focus,move).applyQuaternion(stage.quaternion)
    const dir=a.ray.clone().applyQuaternion(new Quaternion().slerp(rotation,t))
    camera.position.copy(orbit.target).addScaledVector(dir,distance)
    renderer.toneMappingExposure=lerp(a.exposure,b.exposure,t)
    scene.environmentIntensity=lerp(a.room,b.room,t)
    lamps.forEach((lamp,i)=>{
      const l=a.lighting[i],r=b.lighting[i]
      lamp.position.lerpVectors(l.at,r.at,t)
      lamp.color.lerpColors(l.color,r.color,t)
      lamp.intensity=lerp(l.power,r.power,t)
      if(l.target) {
        lamp.target.position.lerpVectors(l.target,r.target,t)
        lamp.target.updateMatrixWorld()
      }
    })
    camera.lookAt(orbit.target)
  }
  const cancel=()=>{flight=null}
  orbit.addEventListener('start',cancel)
  return {
    cancel, advance, read, place,
    get running() { return !!flight },
    start(a) {
      const b=read(), start=performance.now()
      const rotation=new Quaternion().setFromUnitVectors(a.ray,b.ray)
      const duration=620+135*Math.abs(Math.log(b.distance/a.distance))+110*a.orientation.angleTo(b.orientation)
      flight={a,b,start,duration,rotation}
      advance(start)
    }
  }
}
