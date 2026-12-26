import {gradient} from './grasp-solve.js'
import {bulkContact} from './bulk.js'
import {tapMemory} from './recovery.js'
import {membrane} from './strata.js'
// Surface contact in millimetres. We integrate swept volume over triangles,
// not vertices, so the denser fingerprint mesh doesn't act like stiffer skin.
const clamp=x=>Math.min(1,Math.max(0,x))
function ramp(lo,hi,x){const t=clamp((x-lo)/(hi-lo));return t*t*(3-2*t)}
function weights(g){
 const v=g.attributes.position.array,f=g.index.array,A=new Float32Array(v.length/3)
 for(let j=0;j<f.length;j+=3){
  const a=f[j]*3,b=f[j+1]*3,c=f[j+2]*3
  const u=v[b]-v[a],w=v[b+1]-v[a+1],t=v[b+2]-v[a+2]
  const x=v[c]-v[a],y=v[c+1]-v[a+1],z=v[c+2]-v[a+2]
  const dx=w*z-t*y,dy=t*x-u*z,dz=u*y-w*x
  const share=Math.sqrt(dx*dx+dy*dy+dz*dz)/6
  A[a/3]+=share;A[b/3]+=share;A[c/3]+=share
 }
 return A
}

// Each row binds a patch to the unloaded mesh. 'gap' is the separation
// along the active plane normal, 'seat' the motion of the distal bone.
function patch(g,area,rows,nx,ny,nz,scale){
 const {position,normal,load}=g.attributes,V=position.array,N=normal.array
 for(const row of rows){
  const j=row.i*3
  row.x=V[j];row.y=V[j+1];row.z=V[j+2]
  row.cos=N[j]*nx+N[j+1]*ny+N[j+2]*nz
  // Component of the outward skin normal in the plane. A single multiplier
  // redistributes the displaced volume into the compliant ring of tissue.
  row.tx=N[j]-row.cos*nx;row.ty=N[j+1]-row.cos*ny;row.tz=N[j+2]-row.cos*nz
  row.weight=area[row.i]
  row.elastic=row.soft*ramp(8.7,3.3,row.gap/scale)*ramp(.34,-.18,row.cos)
 }
 const deform=bulkContact(g,rows,nx,ny,nz,scale)
 const relax=membrane(g,rows),memory=rows[0]?.drive?null:tapMemory(g,rows)
 return function solve(depth,drag=0,axis=null){
  memory?.before(depth)
  let lost=0,capacity=0,touch=0,maxSpread=0
  for(const e of rows){
   const d=depth*e.seat-e.gap,blend=Math.min(.23*scale,depth*.55)
   // C1 transition from a flat centre into the rounded edge of the pad.
   e.rise=d>=blend?d:d<=-blend?0:(d+blend)**2/(4*blend)
   const face=Math.max(0,-e.cos)*e.weight
   lost+=face*e.rise
   if(d>=0&&depth>0)touch+=face
   e.yield=e.elastic*ramp(-.42,1.25,-d/scale)
  }
  const bulk=deform(depth),traction=relax()
  for(const e of rows){
   e.yield*=e.mobility
   capacity+=e.weight*e.yield*Math.max(0,1-e.cos*e.cos)
  }
  // First-order volume constraint, capped for tiny/sliver contacts.
  const spread=Math.min(.68*scale,lost/Math.max(.001,capacity))
  for(const e of rows){
   const push=e.rise-depth*(e.drive?e.seat:0)
   const side=e.yield*spread
   maxSpread=Math.max(maxSpread,side*Math.sqrt(Math.max(0,1-e.cos*e.cos)))
   const stress=clamp(.49*e.rise/(.71*scale)+.78*e.pressure)
   const slip=drag*stress*Math.min(1,.46+.54*e.mobility)
   const j=e.i*3
   V[j]=e.x+nx*push+e.tx*side+(axis?axis.x*slip:0)
   V[j+1]=e.y+ny*push+e.ty*side+(axis?axis.y*slip:0)
   V[j+2]=e.z+nz*push+e.tz*side+(axis?axis.z*slip:0)
   load.array[e.i]=stress
  }
  memory?.after()
  position.needsUpdate=load.needsUpdate=true
  return {...traction,bulk,area:touch,displaced:lost,restored:spread*capacity,maxSpread}
 }
}
export function tapPatch(g,up,low,scale){
 const {position:p,finish}=g.attributes,a=finish.data.array,rows=[]
 for(let i=0;i<p.count;i++){
  const gap=Math.max(0,up.x*p.getX(i)+up.y*p.getY(i)+up.z*p.getZ(i)-low)
  if(gap>9*scale||a[16*i+15])continue
  rows.push({i,gap,seat:1,soft:ramp(9,3,a[16*i+2])})
 }
 return patch(g,weights(g),rows,up.x,up.y,up.z,scale)
}

// Active plane per fingertip. Keep the offsets for the raised keys,
// rounded rails and camera plate. Unloaded fingers stay where the fit put them.
export function grasp(mesh,profile,state,flip,W,H){
 const {grip,device:{t}}=state,g=mesh.geometry
 const {position:p,normal,finish}=g.attributes,a=finish.data.array
 const wide=grip==='landscape',A=weights(g)
 const report=[]
 // Integrate broad proximal contact separately from the fingertip pads.
 // Split by face and station to retain lever arms across the heel.
 const bearing=new Map(),rig=mesh.userData.handField
 const drive=rig.motor.squeeze??state.gripPressure??.65
 const groups=[[],[],[],[],[]]
 for(let i=0;i<p.count;i++){
  const k=i*16,d=a[k+11]
  if(d>=0&&-a[k+1]>78)groups[d].push(i)
  else if(drive&&i<g.userData.field.skinCount&&A[i]){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const gap=rig.model.obstacle(x,y,z)
   if(gap>.42)continue
   const n=gradient(rig.model.obstacle,{x,y,z}),w=A[i]*ramp(.42,.105,gap)
   const key=[Math.round(n.x),Math.round(n.y),Math.round(n.z),Math.floor(y/28),Math.floor(x/38)].join()
   const b=bearing.get(key)??{area:0,normal:[0,0,0],point:[0,0,0]}
   b.area+=w
   b.point[0]+=w*x;b.point[1]+=w*y;b.point[2]+=w*z
   b.normal[0]+=w*n.x;b.normal[1]+=w*n.y;b.normal[2]+=w*n.z
   bearing.set(key,b)
  }
 }
 for(let d=0;d<5;d++){
  const hand=mesh.userData.handField,field=hand.model.obstacle
  const scale=profile.girth[d]*profile.size/185
  const contact=hand.motor.fingers[d].contact
  const rows=[]
  let nx=0,ny=0,nz=0,min=Infinity,weight=0
  for(const i of groups[d]){
   const k=16*i,x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const seat=ramp(79,121,-a[k+1])
   if(!seat)continue
   const distance=field(x,y,z)
   if(distance>9)continue
   let gap=distance-.092
   // Model the button standoff only on the vertical part of the rail.
   if(Math.abs(x)>W*.5-.3&&z<0&&z>-t){
    const key=flip*x>0?ramp(12,9,Math.abs(y-22)):
     Math.max(ramp(9,6,Math.abs(y-16)),ramp(9,6,Math.abs(y-31)),ramp(6,3.5,Math.abs(y-46)))
    gap-=.72*key*ramp(4,1.8,Math.abs(z+t/2))
   }
   const n=gradient(field,{x,y,z})
   const soft=(1-a[k+15])*ramp(8,2,a[k+2])*seat
   if(soft>.12&&-a[k+1]>103){
    min=Math.min(min,gap)
    const w=soft*soft*ramp(1.42,.16,gap)
    nx+=w*n.x;ny+=w*n.y;nz+=w*n.z;weight+=w
   }
   rows.push({i,gap:Math.max(0,gap),seat,drive:true,soft,n})
  }
  if(min>.91||weight<.01)continue
  const mag=Math.hypot(nx,ny,nz)
  if(mag<1e-5)continue
  nx/=mag;ny/=mag;nz/=mag
  for(const row of rows){
   const n=row.n
   row.seat*=ramp(-.05,.75,n.x*nx+n.y*ny+n.z*nz)*ramp(8,2,row.gap)
   row.soft*=row.seat
  }
  const depth=(hand.motor.squeeze??state.gripPressure??.65)*scale*(d===0?.97:d===4?.71:.86)*ramp(.91,.22,min)*(.78+.33*ramp(0,1.8,contact.reaction))
  if(!depth)continue
  if(wide&&d===0){
   const free=mesh.userData.freeThumb=new Map()
   for(const i of groups[d])free.set(i,[p.getX(i),p.getY(i),p.getZ(i),normal.getX(i),normal.getY(i),normal.getZ(i)])
  }
  const solve=patch(g,A,rows,nx,ny,nz,scale)
  const patchResult=solve(depth)
  let total=0,x=0,y=0,z=0
  for(const e of rows){
   const w=e.rise*e.weight*Math.max(0,-e.cos)
   total+=w;x+=p.getX(e.i)*w;y+=p.getY(e.i)*w;z+=p.getZ(e.i)*w
  }
  const point=total>0?[x/total,y/total,z/total]:hand.digits[d].end.toArray()
  // Preserve the pressure footprint for torque balance. Keep two
  // physical centers across a wide pad instead of one hinge at its mean.
  const bands=[[],[]]
  let sum=0
  const lateral=Math.abs(nx)>.65?1:0
  for(const e of rows){
   const w=e.rise*e.weight*Math.max(0,-e.cos)
   if(!w)continue
   const q=[p.getX(e.i),p.getY(e.i),p.getZ(e.i)]
   bands[+(q[lateral]>point[lateral])].push({q,w,n:e.n})
   sum+=w
  }
  const footprint=[]
  for(const band of bands){
   const q=[0,0,0],dir=[0,0,0]
   let value=0
   for(const {q:v,w,n} of band){
    value+=w
    for(let a=0;a<3;a++)q[a]+=v[a]*w
    dir[0]+=n.x*w;dir[1]+=n.y*w;dir[2]+=n.z*w
   }
   const len=Math.hypot(...dir)
   if(len>1e-6)footprint.push({point:q.map(x=>x/value),normal:dir.map(x=>x/len),share:value/sum})
  }
  report.push({digit:d,footprint,normal:[nx,ny,nz],point,depth,...patchResult})
 }
 mesh.userData.palmSupport=[]
 for(const b of bearing.values()){
  const l=Math.hypot(...b.normal)
  if(b.area<1||l<.01)continue
  mesh.userData.palmSupport.push({area:b.area,point:b.point.map(x=>x/b.area),
   normal:b.normal.map(x=>x/l),capacity:Math.min(6,b.area*.026)*drive})
 }
 mesh.userData.support=report
 if(report.length){
  g.computeVertexNormals();g.computeBoundingSphere();g.computeBoundingBox()
 }
}
