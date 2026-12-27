import {clearBulk} from './bulk.js'
import {resetMotion} from './recovery.js'
import {resetStrata} from './strata.js'
import {atlas,grow} from './ridges.js'
import {layout,anatomyDefaults,LENGTHS} from './field-rig.js'
import {surface} from './surface.js'
import {biology,applyOptics} from './biology.js'
import {bindComplexion} from './complexion.js'
import {grasp,tapPatch} from './tissue.js'
import {fadeMaterial} from './fade.js'
import * as T from 'three'
import {makeMaterial,setCreases} from './material.js'
export const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
export const other=side=>side==='left'?'right':'left'
export const RAD=Math.PI/180
export const blank=()=>({source:'Template',scanShape:null,anatomy:{...anatomyDefaults},biology:biology(),width:1,palm:1,wrist:1,foldDepth:1,traceMix:1,joints:[],lines:[],gripFit:null,digits:LENGTHS.slice(),girth:[1,1,1,1,1],depth:1,size:185,complexion:null,variation:1,skin:'#ce8e70',nail:'natural',trim:-.8})
export const data={}
export async function loadHands(progress=()=>{}){progress(1,1)}
export function skinColor(mesh,profile){
 const [skin,nail]=mesh.material
 applyOptics(mesh,profile)
 bindComplexion(mesh.geometry,profile)
 skin.userData.variation.value=profile.variation??1
 skin.userData.flesh.value=profile.creature?0:1
 setCreases(skin,profile)
 skin.color.set(profile.skin)
 mesh.material[2].color.copy(skin.color)
 nail.color.copy(skin.color)
 nail.userData.amount.value=profile.nail==='natural'?0:1
 nail.userData.trim.value=profile.trim
 if(profile.nail!=='natural')nail.userData.tint.set(profile.nail)
}
export function newHand(resolution=1){
 const height=atlas(resolution),arm={value:102},skin=makeMaterial(height)
 skin.addEventListener('dispose',()=>height.dispose())
 const sleeve=fadeMaterial(makeMaterial(height,false,skin),arm)
 const mesh=new T.Mesh(new T.BufferGeometry(),[skin,makeMaterial(height,true),sleeve])
 if(resolution===2)mesh.userData.fixedPrint=true
 mesh.userData.forearm=arm
 mesh.customDepthMaterial=fadeMaterial(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),arm,true)
 mesh.userData.tag='field'
 mesh.castShadow=mesh.receiveShadow=true
 return mesh
}
// Retain only the last contour for each hand. Pressure, lighting, tap
// depth, device movement and camera changes do not resample the field.
const cache=new WeakMap()
function generate(mesh,profile,side,pose,bends,joint,state,drive){
 if(mesh.userData.fixedPrint&&!profile.print)profile={...profile,print:'W-0032'}
 const key=JSON.stringify([pose,side,profile.print,profile.width,profile.depth,profile.palm,profile.size,profile.digits,
  profile.wrist,profile.girth,profile.scanShape,profile.anatomy,profile.lines,profile.palmLines,profile.joints,profile.foldDepth,profile.traceMix,
  profile.creature,profile.trim,bends,drive,bends&&joint,mesh.userData.pitch,state&&[profile.gripFit,state.device,state.strength,state.gripPressure,state.physics?.mass,state.physics?.friction,state.offset,state[side+'Thumb']]])
 const old=cache.get(mesh)
 const reuse=old?.key===key&&old.g===mesh.geometry
 const config=reuse?old.config:layout(profile,side,pose,bends,joint,state,drive)
 // Spacing is an atlas input only. Reuse the contour when it changes.
 if(reuse){
  config.profile.ridgeSpacing=profile.ridgeSpacing
  config.profile.coreDensity=profile.coreDensity
 }
 const [skin]=mesh.material
 skin.userData.handOffset.value=side==='right'?5:0
 setCreases(skin,profile)
 if(reuse){
  const {position,normal,load}=old.g.attributes
  clearBulk(old.g);resetMotion(old.g);resetStrata(old.g)
  position.array.set(old.positions);normal.array.set(old.normals);load.array.fill(0)
  position.needsUpdate=normal.needsUpdate=load.needsUpdate=true
  if(config.wide)config.chains[0].nodes.forEach((p,i)=>p.copy(old.thumb[i]))
 }else{
  const g=surface(config,skin.userData.creases.value.image.data,mesh.userData.pitch,old?.g)
  mesh.geometry.dispose()
  mesh.geometry=g
  if(!mesh.userData.fixedPrint&&!mesh.userData.retainPrints&&(!mesh.userData.pitch||mesh.userData.pitch<=1.04||!mesh.userData.ridges||old?.config.side!==side)){
   mesh.userData.ridges=grow(skin.bumpMap,config)
  }
  cache.set(mesh,{key,config,g,positions:g.attributes.position.array.slice(),
   normals:g.attributes.normal.array.slice(),thumb:config.chains[0].nodes.map(p=>p.clone())})
 }
 mesh.userData.handField=config
 mesh.userData.tag='field'
 mesh.userData.radiusScale=profile.size*profile.girth[1]/185
 mesh.userData.measurements=profile
 mesh.userData.freeThumb=null
 skinColor(mesh,profile)
 mesh.scale.set(config.flip,1,1);mesh.position.set(0,0,0);mesh.rotation.set(0,0,0)
 return config
}
export function freeHand(mesh,profile,side,pose,bends,joint=null,drive=null){
 generate(mesh,profile,side,pose,bends,joint,null,drive)
}
// Seat the skin on the case rails, which are rounded by about a millimetre
// where they meet the glass and the back. Project each vertex to that
// rounded outline, then check triangle centroids and edge midpoints so a
// rail corner cannot pass through an edge. Work in mm.
const RAIL=1
function seatEdges(mesh,flip,w,h,t,r){
 const g=mesh.geometry,v=g.attributes.position.array,f=g.index.array
 let moved=0
 // Signed distance to the seated outline and its outward normal.
 const n=[0,0,0]
 function gap(x,y,z){
  const sx=Math.sign(x)||1,sy=Math.sign(y)||1
  const dx=Math.abs(x)-(w/2-r),dy=Math.abs(y)-(h/2-r)
  if(dx<=0&&dy<=0)return Infinity
  const cx=Math.max(dx,0),cy=Math.max(dy,0),len=Math.hypot(cx,cy)||1
  const nx=sx*cx/len,ny=sy*cy/len
  const key=sx*flip>0?Math.abs(y-22)<11:Math.abs(y-16)<8||Math.abs(y-31)<8||Math.abs(y-46)<5.5
  const button=key&&Math.abs(z+t/2)<2.2
  const side=(dx>0&&dy>0?len:Math.max(dx,dy))-r-.09-(button?.67:0)
  const sz=z+t/2>0?1:-1,face=Math.abs(z+t/2)-t/2-.09
  const p=side+RAIL,q=face+RAIL
  if(p>0&&q>0){
   const l=Math.hypot(p,q)
   n[0]=nx*p/l;n[1]=ny*p/l;n[2]=sz*q/l
   return l-RAIL
  }
  if(p>q){n[0]=nx;n[1]=ny;n[2]=0}else{n[0]=n[1]=0;n[2]=sz}
  return Math.max(p,q)-RAIL
 }
 const near=new Set(),bins=[]
 for(let j=0;j<f.length;j+=3){
  const a=3*f[j],b=3*f[j+1],c=3*f[j+2]
  if(Math.min(v[a+2],v[b+2],v[c+2])>.08||Math.max(v[a+2],v[b+2],v[c+2])<-t-.08)continue
  if(Math.min(v[a],v[b],v[c])>w/2+.9||Math.max(v[a],v[b],v[c])< -w/2-.9)continue
  if(Math.min(v[a+1],v[b+1],v[c+1])>h/2+.12||Math.max(v[a+1],v[b+1],v[c+1])< -h/2-.12)continue
  bins.push(a,b,c);near.add(a).add(b).add(c)
 }
 const push=(i,d)=>{
  v[i]+=n[0]*d;v[i+1]+=n[1]*d;v[i+2]+=n[2]*d
  moved=Math.max(moved,d)
 }
 for(const i of near){
  const d=gap(v[i],v[i+1],v[i+2])
  if(d<0)push(i,-d)
 }
 // Lift a triangle whose centroid or edge midpoint remains inside the rail.
 const probe=[[1/3,1/3,1/3],[.5,.5,0],[0,.5,.5],[.5,0,.5]]
 for(let pass=0;pass<3;pass++){
  let lifted=false
  for(let j=0;j<bins.length;j+=3){
   const a=bins[j],b=bins[j+1],c=bins[j+2]
   let worst=0,m=null
   for(const [u,s,o] of probe){
    const d=gap(u*v[a]+s*v[b]+o*v[c],u*v[a+1]+s*v[b+1]+o*v[c+1],u*v[a+2]+s*v[b+2]+o*v[c+2])
    if(d<worst){worst=d;m=n.slice()}
   }
   if(!m)continue
   n[0]=m[0];n[1]=m[1];n[2]=m[2]
   for(const i of [a,b,c])push(i,-worst)
   lifted=true
  }
  if(!lifted)break
 }
 if(moved){
  g.attributes.position.needsUpdate=true
  g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere()
 }
 return moved
}
export function hold(mesh,profile,side,state){
 const {w,h,t,r}=state.device
 const {wide,flip}=generate(mesh,profile,side,state.grip,null,null,state)
 const W=wide?h:w,H=wide?w:h
 grasp(mesh,profile,state,flip,W,H)
 mesh.userData.maxPush=seatEdges(mesh,flip,W,H,t,r)
}
// Place the second hand with its actual lowest fingertip vertices resting on
// the screen. The camera can then orbit independently of the anchor.
export function aim(mesh,side,angle){
 const mirror=side==='right'?1:-1
 mesh.scale.set(mirror,1,-1)
 const R=new T.Matrix4().makeRotationZ(mirror*angle*RAD)
 R.multiply(new T.Matrix4().makeRotationY(-mirror*30*RAD))
 R.multiply(new T.Matrix4().makeRotationX(-44*RAD))
 mesh.quaternion.setFromRotationMatrix(R)
 mesh.position.set(0,0,0);mesh.updateMatrix()
 const p=mesh.geometry.attributes.position,v=new T.Vector3(),m=mesh.matrix
 const up=new T.Vector3(m.elements[2],m.elements[6],m.elements[10])
 const pad=new T.Vector3()
 let low=Infinity,n=0,hard=Infinity
 const finish=mesh.geometry.attributes.finish
 const close=[]
 for(let i=0;i<p.count;i++){
  v.fromBufferAttribute(p,i).applyMatrix4(m)
  low=Math.min(low,v.z)
  if(finish.getW(i)>.5)hard=Math.min(hard,v.z)
 }
 for(let i=0;i<p.count;i++){
  v.fromBufferAttribute(p,i).applyMatrix4(m)
  if(v.z<low+.42){pad.add(v);n++}
  if(v.z<low+1.7)close.push(i,p.getX(i),p.getY(i),p.getZ(i),v.z-low)
 }
 pad.divideScalar(n);pad.z=low
 mesh.userData.anchor=pad
 // World glass normal in the reflected hand frame. Cache undeformed vertices
 // so that a rapid drag or repeated presses cannot accumulate distortion.
 const axis=new T.Vector3(m.elements[1],m.elements[5],m.elements[9])
 mesh.userData.contact={limit:Math.max(0,hard-low-.05),up,axis,close,depth:0,drag:0,
  solve:tapPatch(mesh.geometry,up,low,mesh.userData.radiusScale)}
}
export function place(mesh,x,y,lift,shear=0){
 const a=mesh.userData.anchor,q=mesh.userData.contact
 lift=Math.max(lift,-q.limit)
 const depth=Math.max(0,-lift),drag=clamp(shear,-.43,.43)*smooth(0,.45,depth)
 if(q.depth!==depth||q.drag!==drag){
  q.response=q.solve(depth,drag,q.axis)
  mesh.geometry.computeVertexNormals()
  mesh.geometry.boundsTree?.refit()
  q.depth=depth;q.drag=drag
 }
 mesh.position.set(x-a.x,y-a.y,lift+.08-a.z)
}
