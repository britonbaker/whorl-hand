import * as T from 'three'

// Show the exact links consumed by the pressure field. No duplicate fitting.
// Instancing keeps the overlay to two draw calls per hand.
export function skeleton(mesh){
 const material=(color,opacity)=>new T.MeshBasicMaterial({color,opacity,transparent:true,
  depthWrite:false,depthTest:false,toneMapped:false})
 const shafts=new T.InstancedMesh(new T.CylinderGeometry(.74,1.55,1,12),material(0x183750,.72),14)
 const heads=new T.InstancedMesh(new T.SphereGeometry(1,16,10),material(0xc1f8ff,.96),19)
 for(const [i,x] of [shafts,heads].entries()){
  x.visible=false;x.frustumCulled=false;x.renderOrder=31+i
  x.userData.guide=true
  mesh.add(x)
 }
 const up=new T.Vector3(0,1,0),frame=new T.Object3D()
 return show=>{
  shafts.visible=heads.visible=show
  if(!show)return
  let joint=0,bone=0
  for(const {nodes,lengths} of mesh.geometry.userData.chains){
   for(const [i,v] of nodes.entries()){
    frame.position.copy(v);frame.scale.setScalar(i===0?2.9:i===nodes.length-1?1.55:2.35)
    frame.updateMatrix();heads.setMatrixAt(joint++,frame.matrix)
    if(!i)continue
    const a=nodes[i-1]
    frame.position.lerp(a,.5)
    frame.scale.set(1.14,lengths[i-1],1.14)
    frame.quaternion.setFromUnitVectors(up,v.clone().sub(a).normalize())
    frame.updateMatrix();shafts.setMatrixAt(bone++,frame.matrix)
   }
  }
  shafts.instanceMatrix.needsUpdate=heads.instanceMatrix.needsUpdate=true
 }
}

