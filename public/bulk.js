// Small-strain tetrahedral finite elements in millimetres. The field is
// reassembled about each articulated configuration. Only the additional
// deformation of soft tissue is linearized, never the rotation of a bone.
import {Vector3} from 'three'
import {sampleField,ramp,unit} from './volume.js'
import {glide} from './continuum.js'
import {boneDistance} from './bone-field.js'

const domains=new WeakMap()
export const orders=[[1,2,4],[1,4,2],[2,1,4],[2,4,1],[4,1,2],[4,2,1]]
const arr=n=>new Float32Array(n)
const sq=x=>x*x
function supports(field){
 const {chains,wrist,palm,cross,scale,fore}=field
 const links=chains.slice()
 function add(nodes,radii){
  links.push({nodes,radii:radii.map(r=>r*scale),lengths:nodes.slice(1).map((p,i)=>p.distanceTo(nodes[i]))})
 }
 for(const [i,row] of palm.entries())add([row[0],chains[i+1].nodes[0]],[4.3,4.1])
 add([palm[0][0],chains[0].nodes[0]],[4.1,4.2])
 for(const side of [-1,1])add(fore.map((p,i)=>p.clone().addScaledVector(cross,side*(10+i)*scale)),[6,7,8])
 return links
}

function lattice(field){
 const h=3.55*field.scale,{x0,y0,z0,nx,ny,nz,slice,N,f}=sampleField(field.model,h)
 const corner=[0,1,nx,nx+1,slice,slice+1,slice+nx,slice+nx+1]
 const point=new Vector3(),links=supports(field),nodes=[],locked=[],cells=[],depth=[]
 const ids=new Int32Array(N).fill(-1),owner=new Int32Array(N).fill(-1)
 const tags=[],alternates=new Map()
 // The SDF samples are cell centres. Only a negative centre contributes
 // material. Distal links on opposite sides of a narrow gap must not share
 // nodes even if the two surface cells touch on this coarser grid.
 const label=new Int8Array(N).fill(-1)
 for(let k=0;k<N;k++)if(f[k]<0){
  const i=k%nx,j=Math.floor(k/nx)%ny,l=Math.floor(k/slice)
  point.set(x0+h*i,y0+h*j,z0+h*l)
  let best=Infinity,d=-1
  for(let b=0;b<5;b++){
   const gap=boneDistance(links[b],point)
   if(gap<best){d=b;best=gap}
  }
  if(best<10*field.scale&&point.distanceTo(links[d].nodes[0])>(d?15:12)*field.scale)label[k]=d
 }
 for(let k=0;k<N;k++)if(f[k]<0){
  const i=k%nx,j=Math.floor(k/nx)%ny,l=Math.floor(k/slice)
  const d=label[k]
  owner[k]=cells.length
  depth.push(-f[k])
  for(let b=0;b<8;b++){
   const q=k+corner[b]
   let n=ids[q]
   const split=n>=0&&d>=0&&tags[n]>=0&&tags[n]!==d
   if(split)n=alternates.get(q*5+d)??-1
   if(n<0){
    n=nodes.length/3
    if(split)alternates.set(q*5+d,n)
    else ids[q]=n
    tags.push(d)
    point.set(x0+(i+(b&1)-.5)*h,y0+(j+((b>>1)&1)-.5)*h,z0+(l+(b>>2)-.5)*h)
    nodes.push(point.x,point.y,point.z)
    locked.push(links.some(chain=>boneDistance(chain,point)<.08*h)?1:0)
   }
   cells.push(n)
  }
 }
 return {x0,y0,z0,nx,ny,nz,slice,h,owner,label,depth:new Float32Array(depth),
  cells:new Int32Array(cells),nodes:new Float32Array(nodes),locked:new Uint8Array(locked)}
}

// A trilinear transfer between a dense surface and the eight corners of
// the closest occupied cell. This is independent of render triangulation.
function embed(g,m){
 const {skinCount:n}=g.userData.field
 const {skinRest:p,chart}=g.attributes
 const {x0,y0,z0,nx,ny,nz,slice,h,owner,label,cells}=m
 const ids=new Int32Array(8*n),w=arr(8*n)
 let missing=0
 for(let i=0;i<n;i++){
  const x=(p.getX(i)-x0)/h,y=(p.getY(i)-y0)/h,z=(p.getZ(i)-z0)/h
  const a=Math.round(x),b=Math.round(y),c=Math.round(z),d=chart.getW(i)
  let id=a+b*nx+c*slice,r=x-a,s=y-b,t=z-c
  if(owner[id]<0||d>=0&&label[id]>=0&&label[id]!==d){
   let best=Infinity
   for(let k=c-1;k<=c+1;k++)for(let j=b-1;j<=b+1;j++)for(let l=a-1;l<=a+1;l++){
    const q=l+j*nx+k*slice
    if(owner[q]<0||d>=0&&label[q]>=0&&label[q]!==d)continue
    const score=sq(x-l)+sq(y-j)+sq(z-k)
    if(score<best){id=q;r=x-l;s=y-j;t=z-k;best=score}
   }
   // Skin pressed between two closed fingers can lie just outside the flesh of
   // its own finger. Then look a little further.
   for(let far=2;best===Infinity&&far<4;far++)for(let k=c-far;k<=c+far;k++)for(let j=b-far;j<=b+far;j++)for(let l=a-far;l<=a+far;l++){
    if(k<0||j<0||l<0||k>=nz||j>=ny||l>=nx)continue
    const q=l+j*nx+k*slice
    if(owner[q]<0||d>=0&&label[q]>=0&&label[q]!==d)continue
    const score=sq(x-l)+sq(y-j)+sq(z-k)
    if(score<best){id=q;r=x-l;s=y-j;t=z-k;best=score}
   }
   if(best===Infinity){missing++;continue}
  }
  r=unit(r+.5);s=unit(s+.5);t=unit(t+.5)
  for(let b=0;b<8;b++){
   ids[i*8+b]=cells[owner[id]+b]
   w[i*8+b]=(b&1?r:1-r)*(b&2?s:1-s)*(b&4?t:1-t)
  }
 }
 return {ids,w,missing}
}

// Passive tissue directions. These bands give a cell a preferred
// material axis in the posed frame. They are not actuator forces or
// a prescription for the range of a joint. All lengths are mm.
function tissueAxes(m,field){
 const {scale,digits,palm,musclePaths}=field
 const paths=[]
 const band=(a,b,radius,kind,gain,effort=0)=>{
  const dir=b.clone().sub(a),len=dir.length()
  if(len<1e-4)return
  dir.divideScalar(len)
  paths.push({a,dir,len,radius,kind,gain,effort})
 }
 const [thumb,index,middle,ring,little]=field.motor.fingers.map(x=>x.effort)
 const load=[thumb,thumb,little,(thumb+index)/2,(index+middle)/2,(middle+ring)/2,(ring+little)/2]
 musclePaths.forEach(([a,b,r],i)=>band(a,b,r*scale,1,.63,load[i]))
 for(const {frames,R,d} of digits){
  for(let j=0;j<frames.length;j++){
   const frame=frames[j],prev=frames[j-1]
   const origin=frame.a
   const prox=prev?.dir??origin.clone().sub(palm[Math.max(0,d-1)][0]).normalize()
   const side=frame.side.clone().add(prev?.side??frame.side).normalize()
   const radius=(j===0?5.85:j===1?5.12:4.38)*R
   // Two collateral bands per pivot. The mapped incremental stiffness
   // increases with flexion. The rigid core carries articulated motion.
   const load=1.42+.62*unit(1-prox.dot(frame.dir))
   for(const sign of [-1,1]){
    const centre=origin.clone().addScaledVector(side,radius*sign)
    band(centre.clone().addScaledVector(prox,-4.8*R),
     centre.clone().addScaledVector(frame.dir,5.5*R),2.82*R,2,load)
   }
  }
 }
 const {cells,nodes,h,depth}=m
 const axis=arr(depth.length*4),kind=new Uint8Array(depth.length),activation=arr(depth.length)
 let muscleCells=0,collateralCells=0
 for(let c=0;c<depth.length;c++){
  if(depth[c]<.58*scale)continue
  const k=3*cells[8*c],x=nodes[k]+h*.5,y=nodes[k+1]+h*.5,z=nodes[k+2]+h*.5
  const j=4*c
  for(const p of paths){
   const {a,dir,len,radius}=p
   const dx=x-a.x,dy=y-a.y,dz=z-a.z
   const t=dx*dir.x+dy*dir.y+dz*dir.z
   if(t<-radius||t>len+radius)continue
   const s=Math.min(len,Math.max(0,t))
   const r=radius*(p.kind===1?.63+.37*Math.sin(Math.PI*s/len):1)
   const radial=(dx*dx+dy*dy+dz*dz+s*(s-2*t))/(r*r)
   if(radial>=1)continue
   const weight=p.gain*(1-ramp(.08,1,radial))*ramp(.58*scale,2.1*scale,depth[c])
   if(weight<=axis[j+3])continue
   axis[j]=dir.x;axis[j+1]=dir.y;axis[j+2]=dir.z;axis[j+3]=weight
   kind[c]=p.kind;activation[c]=p.effort
  }
  if(kind[c]===1)muscleCells++
  if(kind[c]===2)collateralCells++
 }
 Object.assign(m,{axis,kind,activation,muscleCells,collateralCells})
}

function assemble(m,field,g){
 tissueAxes(m,field)
 const {cells,locked,depth,ids,w,h}=m,n=locked.length
 const {rest,ease}=g.userData.tissue,a=field.profile.anatomy
 const tissue=arr(n),mass=arr(n),slide=arr(n),diag=arr(n)
 for(let i=0;i<ease.length;i++)for(let j=8*i;j<8*i+8;j++){
  const p=ids[j],u=w[j]
  tissue[p]+=u*(rest[4*i]+rest[4*i+1]);mass[p]+=u;slide[p]+=u*ease[i]
 }
 const count=6*depth.length,edges=new Int32Array(count*6)
 const mu=arr(count),lambda=arr(count)
 // Each Kuhn simplex follows three orthogonal edges in some order.
 // Derivatives are exact differences along those edges divided by h.
 let at=0
 for(let c=0;c<depth.length;c++)for(const order of orders){
  const o=c*8,base=6*at
  let b=0,thickness=0,mobility=0,total=0
  for(let j=0;j<4;j++){
   const v=cells[o+b]
   thickness+=tissue[v];mobility+=slide[v];total+=mass[v]
   if(j===3)break
   const step=order[j],pair=base+(step===1?0:step===2?2:4)
   edges[pair]=3*v
   b+=step
   edges[pair+1]=3*cells[o+b]
  }
  const cover=total?thickness/total:1.3*a.dermis,loose=total?mobility/total:.45
  // Effective Lamé coefficients, integrated over a boundary cell. The
  // separate thin skin layers run at surface resolution. A cell can mix
  // stiff dermis with softer fat rather than rounding away a thin sheet.
  const shell=1-ramp(0,cover+h*.65,depth[c])
  const E=(1-shell)*.48/a.fat+shell*(1.82-.65*loose)*a.tension*a.dermis
  const nu=.415-.06*shell
  mu[at]=E/(2+2*nu);lambda[at]=mu[at]*2*nu/(1-2*nu)
  const stiffness=mu[at]*4/3+lambda[at]/3+m.axis[4*c+3]/9
  for(let k=0;k<6;k++)diag[edges[base+k]/3]+=stiffness
  at++
 }
 m.diag=diag;m.mu=mu;m.lambda=lambda;m.edges=edges
}

// Matrix-free K u. Stress = 2 mu sym(grad u) + lambda div(u) I.
// The common element factor h/6 cancels with the boundary penalty.
function multiply(m,u,out,pin){
 const {edges:e,mu,lambda,locked,axis}=m
 out.fill(0)
 for(let l=0,k=0;l<mu.length;l++,k+=6){
  const a=e[k],b=e[k+1],c=e[k+2],d=e[k+3],p=e[k+4],q=e[k+5]
  const x=u[b]-u[a],y=u[d+1]-u[c+1],z=u[q+2]-u[p+2],s=mu[l]
  const f=lambda[l]*(x+y+z)
  let xx=2*s*x+f,yy=2*s*y+f,zz=2*s*z+f
  let xy=s*(u[b+1]-u[a+1]+u[d]-u[c])
  let xz=s*(u[b+2]-u[a+2]+u[q]-u[p])
  let yz=s*(u[d+2]-u[c+2]+u[q+1]-u[p+1])
  // Energy = 0.5 k (a^T strain a)^2, a positive semidefinite
  // directional contribution. Six elements share each cell axis.
  const j=4*Math.floor(l/6),gain=axis[j+3]
  if(gain){
   const i=axis[j],v=axis[j+1],w=axis[j+2]
   const stress=gain*(x*i*i+y*v*v+z*w*w+(xy*i*v+xz*i*w+yz*v*w)/s)
   xx+=stress*i*i;yy+=stress*v*v;zz+=stress*w*w
   xy+=stress*i*v;xz+=stress*i*w;yz+=stress*v*w
  }
  out[b]+=xx;out[b+1]+=xy;out[b+2]+=xz
  out[a]-=xx;out[a+1]-=xy;out[a+2]-=xz
  out[d]+=xy;out[d+1]+=yy;out[d+2]+=yz
  out[c]-=xy;out[c+1]-=yy;out[c+2]-=yz
  out[q]+=xz;out[q+1]+=yz;out[q+2]+=zz
  out[p]-=xz;out[p+1]-=yz;out[p+2]-=zz
 }
 for(let i=0;i<locked.length;i++)for(let j=3*i;j<3*i+3;j++)
  out[j]=locked[i]?0:out[j]+pin[i]*u[j]
}

function minJacobian(m,v,scale){
 const e=m.edges,s=scale/m.h
 let low=1
 for(let k=0;k<e.length;k+=6){
  const a=e[k],b=e[k+1],c=e[k+2],d=e[k+3],p=e[k+4],q=e[k+5]
  const x=1+s*(v[b]-v[a]),y=1+s*(v[d+1]-v[c+1]),z=1+s*(v[q+2]-v[p+2])
  const xy=s*(v[d]-v[c]),xz=s*(v[q]-v[p])
  const yx=s*(v[b+1]-v[a+1]),yz=s*(v[q+1]-v[p+1])
  const zx=s*(v[b+2]-v[a+2]),zy=s*(v[d+2]-v[c+2])
  low=Math.min(low,x*(y*z-yz*zy)-xy*(yx*z-yz*zx)+xz*(yx*zy-y*zx))
 }
 return low
}
function solve(m,pin,rhs){
 const {diag,locked}=m
 const u=arr(rhs.length),d=u.slice(),Ad=u.slice(),inverse=arr(diag.length)
 let norm=0
 for(let i=0;i<diag.length;i++){
  inverse[i]=locked[i]?0:1/(diag[i]+pin[i])
  for(let k=i*3;k<i*3+3;k++){
   if(locked[i])rhs[k]=0
   d[k]=inverse[i]*rhs[k];norm+=rhs[k]*d[k]
  }
 }
 const start=norm
 let iterations=0
 for(;iterations<26&&norm>start*1e-5;iterations++){
  multiply(m,d,Ad,pin)
  let curvature=0
  for(let k=0;k<d.length;k++)curvature+=d[k]*Ad[k]
  if(curvature<=1e-15)break
  const alpha=norm/curvature
  let next=0
  for(let k=0;k<d.length;k++){
   u[k]+=alpha*d[k]
   rhs[k]-=alpha*Ad[k];next+=rhs[k]*rhs[k]*inverse[(k/3)|0]
  }
  const beta=next/norm
  for(let k=0;k<d.length;k++)d[k]=rhs[k]*inverse[(k/3)|0]+beta*d[k]
  norm=next
 }
 let scale=1,minJ=minJacobian(m,u,1)
 while(minJ<.45&&scale>.015625){scale*=.5;minJ=minJacobian(m,u,scale)}
 if(!Number.isFinite(minJ)||minJ<=0)throw Error('Invalid tissue element')
 if(scale!==1)for(let k=0;k<u.length;k++)u[k]*=scale
 return {u,minJ,iterations,residual:start?Math.sqrt(norm/start):0}
}


// Preferred strain contracts along a muscle fiber and expands equally
// on both transverse axes. Its trace vanishes. Integrate the equivalent
// balanced nodal loads on the same six tetrahedra used by multiply().
function contract(m,rhs){
 const {activation,edges,axis,h,mu}=m
 for(let c=0;c<activation.length;c++){
  if(!activation[c])continue
  const i=c*4,stress=.26*h*activation[c]*axis[i+3]
  for(let l=6*c;l<6*c+6;l++){
   for(let j=0;j<3;j++)for(let k=0;k<3;k++){
    const t=stress*(2*mu[l]*((j===k?.5:0)-1.5*axis[i+j]*axis[i+k])
     -axis[i+3]*axis[i+j]*axis[i+k])
    const e=6*l+2*j
    rhs[edges[e]+k]-=t;rhs[edges[e+1]+k]+=t
   }
  }
 }
}
function system(m){
 const rhs=arr(m.nodes.length),density=arr(m.locked.length)
 const add=(i,x,y,z,strength)=>{
  for(let q=i*8;q<i*8+8;q++){
   const j=m.ids[q],k=3*j,w=m.w[q]*strength
   density[j]+=w;rhs[k]+=w*x;rhs[k+1]+=w*y;rhs[k+2]+=w*z
  }
 }
 return {add,finish(gain,active=false){
  for(let i=0;i<density.length;i++){
   const amount=m.diag[i]*gain/Math.max(.35,density[i])
   density[i]*=amount
   for(let k=3*i;k<3*i+3;k++)rhs[k]*=amount
  }
  if(active)contract(m,rhs)
  return solve(m,density,rhs)
 }}
}
function transfer(m,v,i,out){
 let x=0,y=0,z=0
 for(let q=8*i;q<8*i+8;q++){
  const k=3*m.ids[q],w=m.w[q]
  x+=v[k]*w;y+=v[k+1]*w;z+=v[k+2]*w
 }
 out.set(x,y,z)
}

export function bindBulk(g,field,guard,lag,graph){
 const m=lattice(field)
 Object.assign(m,embed(g,m))
 assemble(m,field,g)
 const {position:p,skinRest:r,finish,digit,normal}=g.attributes
 const {ease}=g.userData.tissue,systemLoad=system(m),v=new Vector3()
 for(let i=0;i<ease.length;i++){
  systemLoad.add(i,p.getX(i)-r.getX(i),p.getY(i)-r.getY(i),p.getZ(i)-r.getZ(i),1.2-.7*ease[i])
 }
 const base=systemLoad.finish(.57,true)
 m.base=base;m.press=arr(m.nodes.length)
 m.timeScale=field.profile.anatomy.recovery/Math.sqrt(field.profile.anatomy.tension)
 if(lag){
  const load=system(m)
  for(let i=0;i<lag.length;i++)load.add(i,normal.getX(i)*lag[i],normal.getY(i)*lag[i],normal.getZ(i)*lag[i],1.2-.7*ease[i])
  m.history=load.finish(.57).u
  m.bend=arr(m.history.length)
 }
 domains.set(g,m)
 let moved=0
 const shear=new Float32Array(ease.length*3)
 for(let i=0;i<ease.length;i++){
  const free=(guard?guard[i]:1)*(1-ramp(.01,.38,finish.getX(i)))*(1-ramp(108,124,-digit.getY(i)))
  if(!free)continue
  transfer(m,base.u,i,v)
  const dot=v.x*normal.getX(i)+v.y*normal.getY(i)+v.z*normal.getZ(i)
  // Keep the fine relief. Transfer bulk shear and a fraction of normal
  // support, attenuating towards attachments and the nail seal.
  const gain=free*(.26+.42*ease[i])
  shear[3*i]=v.x;shear[3*i+1]=v.y;shear[3*i+2]=v.z
  v.fromBufferAttribute(normal,i).multiplyScalar(dot*.68)
  v.multiplyScalar(gain).clampLength(0,.16*field.scale)
  p.setXYZ(i,p.getX(i)+v.x,p.getY(i)+v.y,p.getZ(i)+v.z)
  moved=Math.max(moved,v.length())
 }
 const maxSlip=glide(g,field,graph,shear,guard)
 g.userData.field.volume={maxSlip,muscleCells:m.muscleCells,collateralCells:m.collateralCells,nodes:m.locked.length,tetrahedra:m.mu.length,cellMM:m.h,volumeML:m.depth.length*m.h**3/1000,
  fixed:m.locked.reduce((a,b)=>a+b,0),unbound:m.missing,minJ:base.minJ,residual:base.residual,maxTransfer:moved}
}

// Interpolate nodal response back to the unconstrained rim. The contact
// patch still owns the exact glass constraint and its volume integral.
export function bulkContact(g,rows,nx,ny,nz,scale){
 const m=domains.get(g)
 if(!m)return ()=>null
 const v=new Vector3(),grip=!!rows[0]?.drive
 let mode,last=0
 return depth=>{
  if(!mode&&depth>0){
   const force=system(m)
   // Static condensation of a unit indent. Grip patches use the actual
   // fitted load footprint. A tap retains the same tangent basis as its
   // depth changes, so an interactive drag does not refactor the hand.
   const ref=grip?depth:scale*.9
   for(const e of rows){
    const rise=grip?e.rise:Math.max(0,ref-e.gap)
    if(rise>0)force.add(e.i,nx*rise/ref,ny*rise/ref,nz*rise/ref,e.weight)
   }
   mode=force.finish(3.8)
   for(const e of rows){
    transfer(m,mode.u,e.i,v)
    e.outward=Math.max(0,e.tx*v.x+e.ty*v.y+e.tz*v.z)
    e.backing=unit(nx*v.x+ny*v.y+nz*v.z)
   }
  }
  if(!mode)return null
  if(!grip){
   m.before=depth<last?m.press.slice():null
   m.goal=depth<last?arr(m.press.length):null
  }
  for(let i=0;i<m.press.length;i++){
   if(grip)m.press[i]+=mode.u[i]*depth
   else if(m.goal)m.goal[i]=mode.u[i]*depth
   else m.press[i]=mode.u[i]*depth
  }
  last=depth
  for(const e of rows)if(e.yield>0)e.yield*=.73+Math.min(2.8,e.outward*10)+.27*e.backing
  return {minJ:mode.minJ,iterations:mode.iterations,residual:mode.residual}
 }
}
export function clearBulk(g){
 const m=domains.get(g)
 if(m){m.press.fill(0);m.before=m.goal=m.history=m.bend=null}
}
export function advanceBulk(g,t,remaining){
 const m=domains.get(g)
 if(!m)return
 if(m.history){
  const r=remaining(t,3,.65,.17*m.timeScale)
  for(let j=0;j<m.bend.length;j++)m.bend[j]=r*m.history[j]
  if(!r)m.history=m.bend=null
 }
 if(m.before){
  const r=remaining(t,4,.12,.147*m.timeScale)
  for(let j=0;j<m.press.length;j++)m.press[j]=r?(m.before[j]-m.goal[j])*r+m.goal[j]:m.goal[j]
  if(!r)m.before=m.goal=null
 }
}
export function volumeState(g){
 const m=domains.get(g)
 const current=m.nodes.slice(),shift=m.base.u.slice()
 let peak=0
 for(let k=0;k<current.length;k++){
  shift[k]+=m.press[k]+(m.bend?.[k]??0);current[k]+=shift[k]
  peak=Math.max(peak,Math.abs(m.press[k]))
 }
 return {...g.userData.field.volume,origin:m.nodes.slice(),position:current,fixedNodes:m.locked.slice(),
  activation:m.activation.slice(),cellType:m.kind.slice(),fiber:m.axis.slice(),cells:m.cells.slice(),compression:m.press.slice(),peak,minJ:minJacobian(m,shift,1)}
}
