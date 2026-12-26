// The studio's light rig, shared by the studio (millimetres) and the live
// page (metres). unit converts a studio millimetre to a scene unit: 1 in the
// studio, .001 live.
// Most of what makes the studio hand read as skin is here: a dim softbox
// environment instead of a bright room, a warm key that casts soft shadows
// (fingers shade the palm, folds shade each other), a cool rim and a low
// warm fill.
import * as T from 'three'

export function environment(renderer){
 const scene=new T.Scene()
 scene.background=new T.Color(.19,.20,.23)
 for(const [x,y,z,w,h,i] of [[-3,2,2,2,5,3.6],[3.8,1,-1.4,1,6,6],[1,4,3,5,2,1.9],[-2,-1,-4,5,4,1.48],[1.72,.38,-3.74,.68,3.73,8.6],[0,-4,2,5,.8,1.2]]){
  const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(i,i,i)}))
  m.position.set(x,y,z);m.lookAt(0,0,0);scene.add(m)
 }
 const pmrem=new T.PMREMGenerator(renderer)
 const rt=pmrem.fromScene(scene,.025,.1,20,{size:256})
 pmrem.dispose();scene.children.forEach(obj=>{obj.geometry.dispose();obj.material.dispose()})
 return rt.texture
}

export function configureLights(scene,{unit=1,maps=[2560,2304]}={}){
 const group=new T.Group();scene.add(group)
 function dir(x,y,z,intensity,color){
  const l=new T.DirectionalLight(color,intensity)
  l.position.set(x,y,z).multiplyScalar(4*unit);group.add(l);return l
 }
 function shadow(l,size,bias,normalBias,radius,extent,near,far){
  l.castShadow=true
  l.shadow.mapSize.set(size,size)
  l.shadow.bias=bias;l.shadow.normalBias=normalBias*unit;l.shadow.radius=radius
  Object.assign(l.shadow.camera,{left:-extent*unit,right:extent*unit,bottom:-extent*unit,top:extent*unit,near:near*unit,far:far*unit})
  l.shadow.camera.updateProjectionMatrix()
 }
 const key=dir(-70,100,145,2.03,0xfff6ec)
 shadow(key,maps[0],-.00032,.16,4.1,233,90,1200)
 const rim=dir(90,60,-73,2.51,0xe3edff)
 shadow(rim,maps[1],-.00034,.17,3.65,226,90,950)
 const fill=dir(80,-6,90,.49,0xffe2d5)
 const bounce=new T.HemisphereLight(0xfff8ef,0xffeeee,.34);group.add(bounce)
 return {group,key,rim,fill,bounce}
}
