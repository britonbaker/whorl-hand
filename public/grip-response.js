// Contact coordinates use the phone frame. Pressure on the skin remains
// local to each mirrored mesh. The wrist and palm have already been fitted.
import {solveLoad} from './grip-load.js'
import {holdMotion} from './hold-motion.js'
import {Vector3} from 'three'
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
export const defaultsPhysics=()=>({mass:200,friction:.58,motion:.42})
const zero=[0,0,0],floor=[.84,.63,.28]
const prior=new WeakMap()
// Carry compression between contours in material coordinates.
const key=(digit,d,i)=>d*10000-Math.round(digit.getY(i)/3)*64+
 Math.round(6*Math.atan2(digit.getZ(i),digit.getX(i)))
const reflect=(a,sign)=>[a[0]*sign,a[1],a[2]]

// Hold the true contact boundary fixed in its normal direction. In-plane
// compliance transmits shear from the case into the tissue. Store absolute
// targets once per fit so sub-frame updates cannot accumulate mesh drift.
function patch(mesh,contacts){
 const g=mesh.geometry,{load,strata,position,digit,chart,finish}=g.attributes
 const {rest}=g.userData.tissue,field=mesh.userData.handField
 const sign=field.flip,handles=new Map(),rows=[]
 const nearby=[],obstacle=field.model.obstacle,V=position.array
 // Retain only the narrow band that could be reached by shear plus travel.
 for(let j=0;j<V.length;j+=3)if(obstacle(V[j],V[j+1],V[j+2])<1.4)nearby.push(j)
 function clearance(x,y,limit){
  const dx=x*sign
  for(const j of nearby){
   const a=V[j],b=V[j+1],z=V[j+2]
   let gap=obstacle(a-limit*dx,b-limit*y,z)
   if(gap>=.025)continue
   // Retreat to the last feasible translation. Check full device distance
   // here since the nearby camera island can have a different normal.
   let low=0,high=limit
   for(let k=0;k<10;k++){
    const mid=(low+high)*.5
    if(obstacle(a-mid*dx,b-mid*y,z)<.025)high=mid
    else low=mid
   }
   limit=low
   if(!limit)break
  }
  return limit
 }
 const last=prior.get(mesh),history=new Map(),releasing=[]
 if(last&&last.pose===field.pose&&last.side===field.side&&last.g!==g){
  const {digit:coord,strata:skin}=last.g.attributes
  for(const row of last.rows){
   const bin=key(coord,row.d,row.i),old=history.get(bin)??[0,0,0,0,0]
   for(let a=0;a<3;a++)old[a]+=last.rest[row.k+a]-skin.array[row.k+a]
   old[3]+=skin.array[row.k+3];old[4]++
   history.set(bin,old)
  }
 }
 prior.set(mesh,{pose:field.pose,side:field.side,g,rest,rows})
 for(const {point,normal,capacity} of mesh.userData.palmSupport??[]){
  contacts.push({point:reflect(point,sign),normal:reflect(normal,sign),capacity})
 }
 for(const support of mesh.userData.support??[]){
  const {digit:d,depth,area,point,normal}=support
  if(!(area>.05))continue
  const baseline=area*.048*clamp(depth/.64,.025,1.32)
  const samples=support.footprint?.length?support.footprint:[{point,normal,share:1}]
  const slots=samples.map(q=>{
   const contact={thumb:!d&&field.wide?mesh:null,point:reflect(q.point,sign),
    normal:reflect(q.normal,sign),capacity:baseline*q.share}
   contacts.push(contact)
   return contacts.length-1
  })
  handles.set(d,{slots,normal,baseline})
 }
 for(let i=0;i<g.userData.field.skinCount;i++){
  const d=chart.getW(i),handle=handles.get(d)
  if(d<0||finish.getX(i)>.12||-digit.getY(i)<88||field.wide&&!d)continue
  const w=load.getX(i),k=4*i
  const id=3*i
  if(!handle||w<.001&&strata.array[k+3]<.005){
   if(history.size){
    const old=history.get(key(digit,d,i))
    if(old&&old[3]/old[4]>.012)releasing.push({k,id,i,layers:strata.array.slice(k,k+4),point:position.array.slice(id,id+3),old})
   }
   continue
  }
  rows.push({i,k,id,d,w,handle,point:position.array.slice(id,id+3),layers:strata.array.slice(k,k+4)})
 }
 let prev=null,age=0
 function apply(result,boost,pulse,dt){
  if(!releasing.length&&prev&&prev.result===result&&Math.abs(prev.boost-boost)<.0004&&(prev.pulse===pulse||pulse!==0&&Math.abs(prev.pulse-pulse)<.00008))return false
  prev={result,boost,pulse}
  for(const h of handles.values()){
   const f=[0,0,0],n=h.normal
   for(const slot of h.slots){
    const v=reflect(result.forces[slot]??zero,sign)
    for(let j=0;j<3;j++)f[j]+=v[j]
   }
   const force=-(f[0]*n[0]+f[1]*n[1]+f[2]*n[2])
   const limit=Math.max(.15,h.baseline)
   h.ratio=clamp(force/limit)
   h.tangent=f.map((x,j)=>clamp(-(x+force*n[j])/limit,-1,1))
  }
  for(const {i,id,k,d,w,handle:h,point,layers} of rows){
   if(field.wide&&!d)continue // The animated thumb owns its lift and release.
   const amount=clamp(boost*(.52+.48*h.ratio)+pulse,-.08,.44)
   const gain=1+amount
   load.array[i]=clamp(w*gain)
   for(let j=0;j<3;j++){
    const thickness=rest[k+j]
    const min=thickness*floor[j]
    strata.array[k+j]=Math.max(min,thickness-(thickness-layers[j])*gain)
    // Shear is limited to fractions of a mm. The pressure rim
    // swells outward while the seated center stays on the phone.
    position.array[id+j]=point[j]+w*(.24*h.tangent[j]+.34*amount*(1-w)*h.normal[j])
   }
   // A pad can straddle the rail. Shorten the shear at its curved edge
   // if the average contact tangent would enter the housing.
   if(obstacle(V[id],V[id+1],V[id+2])<.03){
    let low=0,high=1
    const dx=V[id]-point[0],dy=V[id+1]-point[1],dz=V[id+2]-point[2]
    for(let k=0;k<8;k++){
     const mid=(low+high)*.5
     if(obstacle(point[0]+mid*dx,point[1]+mid*dy,point[2]+mid*dz)<.03)high=mid
     else low=mid
    }
    V[id]=point[0]+low*dx;V[id+1]=point[1]+low*dy;V[id+2]=point[2]+low*dz
   }
   strata.array[k+3]=clamp(layers[3]*gain)
  }
  const changed=!!(rows.length||releasing.length)
  age+=dt
  for(const {i,k,id,layers,point,old} of releasing){
   const f=age>.9?0:Math.exp(-age/g.userData.tissue.seconds[i])/old[4]
   const n=g.attributes.normal.array
   for(let j=0;j<3;j++){
    strata.array[k+j]=Math.max(floor[j]*rest[k+j],layers[j]-old[j]*f)
    position.array[id+j]=point[j]-.085*old[3]*f*n[id+j]
   }
   strata.array[k+3]=Math.max(layers[3],old[3]*f)
  }
  if(age>.9)releasing.length=0
  if(changed)load.needsUpdate=strata.needsUpdate=position.needsUpdate=true
  return changed
 }
 return {apply,clearance}
}
export function carry(meshes,settings){
 const contacts=[],patches=meshes.filter(m=>m.visible).map(m=>patch(m,contacts))
 const cfg={...defaultsPhysics(),...settings.physics}
 const center=[0,0,-settings.device.t/2]
 let base,report,down,boost=0,goal=0,elapsed=0,level=-1
 // Only incipient slip is allowed in a product shot. The palm provides
 // a compliant stop. Limit motion to the available normal clearance at
 // load-bearing patches, including the end rails on a landscape phone.
 let travel=0,speed=0
 const offset=new Vector3()
 function sag(gravity,dt){
  let support=0,cap=.72
  const along=new Vector3(gravity.x,gravity.y,0),projected=along.length()
  along.normalize()
  for(const [i,force] of report.forces.entries()){
   support-=force[0]*along.x+force[1]*along.y
   if(contacts[i].seated===0)continue
   const n=contacts[i].normal,across=n[0]*along.x+n[1]*along.y
   if(across>.05)cap=Math.min(cap,.075/across)
  }
  const weight=.00980665*cfg.mass
  const unbalanced=clamp(projected-support/weight)
  const goal=contacts.some(c=>c.seated!==0)?Math.min(cap,unbalanced*1.6):0
  const old=travel
  if(dt===Infinity){travel=goal;speed=0}
  else{
   const k=33,t=Math.max(0,dt),a=travel-goal,b=speed+k*a,decay=Math.exp(-k*t)
   travel=clamp(goal+(a+b*t)*decay,0,cap)
   speed=(speed-k*b*t)*decay
   if(Math.abs(travel-goal)<1e-5&&Math.abs(speed)<.001){travel=goal;speed=0}
  }
  if(travel<1e-7)travel=0
  if(travel>0)for(const patch of patches){
   const safe=patch.clearance(along.x,along.y,travel)
   if(safe<travel){travel=safe;speed=0}
  }
  offset.copy(along).multiplyScalar(travel)
  return Math.abs(old-travel)>1e-6
 }
 const worldDown=new Vector3(0,-1,0)
 function balance(gravity,gain){
  const active=contacts.map(c=>({...c,capacity:c.capacity*(1+gain)*(c.seated??1)}))
  const result=solveLoad(active,{mass:cfg.mass,friction:cfg.friction,center,gravity})
  // A tiny peripheral patch can saturate immediately. Recruit from the
  // load-weighted fraction of available pressure across the whole grip.
  let used=0,total=0
  for(const [i,c] of active.entries()){
   if(c.capacity<=0)continue
   const f=result.forces[i],n=c.normal
   const normal=Math.max(0,-f[0]*n[0]-f[1]*n[1]-f[2]*n[2])
   used+=normal*clamp(normal/c.capacity)
   total+=normal
  }
  result.effort=total>0?used/total:0
  return result
 }
 function step(dt,rotation,intensity=cfg.motion){
  const gravity=worldDown.clone()
  if(rotation)gravity.applyQuaternion(rotation.clone().invert())
  let lifted=false
  for(const c of contacts)if(c.thumb){
   const seated=c.thumb.userData.thumbContact??1
   if(seated!==c.seated){lifted=true;c.seated=seated}
  }
  const tilted=lifted||!down||gravity.distanceToSquared(down)>(dt===Infinity?0:.0001)
  if(tilted){
   down=gravity
   base=balance(down.toArray(),0)
   goal=contacts.length?.4*clamp(1.42*base.slip+.68*Math.max(0,base.effort-.38)):0
  }
  const target=dt===Infinity?goal:goal+(boost-goal)*Math.exp(-Math.max(0,dt)/(goal>boost?.085:.29))
  boost=Math.abs(target-goal)<1e-4?goal:target
  if(tilted||Math.abs(level-boost)>.001||boost===goal&&level!==goal){
   const candidate=boost?balance(down.toArray(),boost):base
   // The original forces remain feasible in expanded cones.
   report=candidate.slip<=base.slip?candidate:{...base,utilization:candidate.utilization}
   level=boost
  }
  if(dt===Infinity)elapsed=0
  else elapsed+=dt
  const motion=holdMotion(elapsed,{intensity,utilization:report.effort,slip:clamp(report.slip),seed:31})
  let changed=false
  for(const {apply} of patches)if(apply(report,boost,motion.squeeze,dt))changed=true
  if(sag(down,dt))changed=true
  return {changed,motion,offset}
 }
 return {step,get status(){
  return report&&{...report,gravity:down.toArray(),mass:cfg.mass,friction:cfg.friction,
   contacts:contacts.filter(c=>c.seated!==0).length,boost,initialSlip:base.slip,slipMM:travel,offset:offset.toArray(),weight:cfg.mass*.00980665}
 }}
}

