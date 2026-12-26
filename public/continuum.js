import {unit,ramp} from './volume.js'

// A hand-fixed chart. The SDF is rebuilt in a different coordinate system
// for device poses. Never sample pigment using those XYZs or a triangle ID.
// Inputs are already normalized by local bone width and segment length.
const roots=[[-49,57,-29],[-27.5,85,-1],[-5.4,88,0],[15.5,85,-3],[32,80,-9.5]]
export function address(U,H,W,d,x,z,s,w,out,i){
 const b=4*i
 let a=U,h=H,v=-W
 if(d>=0&&w>0){
  const [u0,h0,v0]=roots[d]
  const l=d?s*.60:(s-86)*.97,r=x/1.56,t=z/1.56
  const lean=(d-2.3)*.2
  const X=d?u0+r+lean*l:u0+.1*r-.5*l-.8*t
  const Y=d?h0+l-lean*r:h0+.6*r+.7*l-.4*t
  const Z=d?v0+t:v0+.8*r-.4*l+.4*t
  const blend=ramp(.1,.96,w)
  a+=blend*(X-a);h+=blend*(Y-h);v+=blend*(Z-v)
 }
 out[b]=a;out[b+1]=h;out[b+2]=v
}

// One shared elastic domain on the actual surface. The oriented triangles
// of the closed contour supply both directions of each edge. Keratin is
// outside this range. No Euclidean shortcuts between adjacent fingers.
export function network(g){
 const {skinCount:n,skin,scale}=g.userData.field
 const f=g.index.array,v=g.attributes.position.array
 const row=new Int32Array(n+1),to=new Uint32Array(skin),weight=new Float32Array(skin)
 const sum=new Float32Array(n)
 for(let k=0;k<skin;k++)row[f[k]+1]++
 for(let i=0;i<n;i++)row[i+1]+=row[i]
 const ptr=row.slice()
 for(let k=0;k<skin;k++){
  const i=f[k],j=f[k%3===2?k-2:k+1],p=ptr[i]++,a=i*3,b=j*3
  const r2=((v[a]-v[b])**2+(v[a+1]-v[b+1])**2+(v[a+2]-v[b+2])**2)/(scale*scale)
  // Bound short-edge conductance near a contour corner.
  const kEdge=1/(.44+r2)
  weight[p]=kEdge;to[p]=j;sum[i]+=kEdge
 }
 return {row,to,weight,sum}
}

// Supported membrane energy. Solve (K + L) u = K u_local where K is
// attachment stiffness and L is the conductance-weighted Laplacian.
// Alternating traversal avoids a preferred direction on the voxel grid.
export function transmit(graph,source,attachment,passes=16){
 const {row,to,weight,sum}=graph,n=sum.length,result=source.slice(0,n)
 for(let pass=0;pass<passes;pass++){
  const dir=pass%2?-1:1
  for(let i=dir===1?0:n-1;i>=0&&i<n;i+=dir){
   const k=attachment[i]
   let v=source[i]*k
   for(let p=row[i];p<row[i+1];p++)v+=weight[p]*result[to[p]]
   result[i]=v/(k+sum[i])
  }
 }
 return result
}

// Weight between the palm and finger charts before any regional response.
// Preserve a continuous first derivative at both sides of every transition.
export function coat(g,field,stretch,lag,guard){
 const {digit,palm,skinMasks,finish}=g.attributes
 const {skinCount:n}=g.userData.field
 const a=field.profile.anatomy,contrast=a.regional
 const graph=network(g),array=()=>new Float32Array(n)
 const k=array(),face=array(),pad=array(),slip=array(),bed=array(),gate=array()
 for(let i=0;i<n;i++){
  const w=digit.getW(i),s=-digit.getY(i)/Math.max(.03,w)
  const inner=ramp(-4,7,-digit.getZ(i)/Math.max(.03,w))
  const hand=ramp(-5,7,-.57*palm.getZ(i)/Math.max(.03,1-w))
  const arm=ramp(-11,12,finish.getZ(i)),v=inner*w+hand*(1-w)
  const web=(1-arm)*4*w*(1-w),tip=skinMasks.getW(i)
  const joint=unit(skinMasks.getX(i)+skinMasks.getY(i))
  const u=.57*palm.getX(i),h=-.57*palm.getY(i)
  const heel=(1-w)*v*Math.exp(-(((Math.abs(u)-22)/16)**2+((h-34)/23)**2))
  face[i]=v*(1-.78*arm)
  pad[i]=tip
  slip[i]=unit(.83-.56*v-.14*tip+.17*web-.10*w+.14*joint+.12*heel)
  bed[i]=.26*heel-.19*web-.11*joint-.17*arm
  gate[i]=(1-ramp(.01,.54,finish.getX(i)))*(1-ramp(106,123,s)*w)*(guard?guard[i]:1)
  k[i]=1.45
 }
 const side=transmit(graph,face,k,4),tip=transmit(graph,pad,k,4)
 const ease=transmit(graph,slip,k,5),bulk=transmit(graph,bed,k,4)
 for(let i=0;i<n;i++){
  ease[i]=unit((.45+contrast*(ease[i]-.45))*a.slack/Math.sqrt(a.tension))
  // A thin mobile surface can draw material from farther away. Attached
  // regions transfer more load down through the subcutaneous layer.
  k[i]=(.16+1.34*(1-ease[i])**2)*a.tension/a.dermis
 }
 const strain=transmit(graph,stretch,k)
 const residual=lag?transmit(graph,lag,k):null
 const {position,normal}=g.attributes,v=position.array,N=normal.array
 const {row,to,weight,sum}=graph
 const original=v.slice(),scale=field.scale
 for(let i=0;i<n;i++){
  const b=i*3,s=strain[i]
  // Convert the gradient of surface tension into tangential slide. Remove
  // normal motion before adding the Poisson thickness correction.
  let x=0,y=0,z=0
  for(let p=row[i];p<row[i+1];p++){
   const j=to[p],q=j*3,c=weight[p]*(strain[j]-s)
   x+=(original[q]-original[b])*c;y+=(original[q+1]-original[b+1])*c;z+=(original[q+2]-original[b+2])*c
  }
  const dot=x*N[b]+y*N[b+1]+z*N[b+2]
  const amount=gate[i]*(1+ease[i]*4.3)/Math.max(.1,sum[i])
  const lift=-.84*scale*a.dermis*gate[i]*Math.max(-.17,Math.min(.17,s))
  const dx=amount*(x-dot*N[b])+lift*N[b],dy=amount*(y-dot*N[b+1])+lift*N[b+1],dz=amount*(z-dot*N[b+2])+lift*N[b+2]
  const limit=Math.min(1,.23*scale/Math.sqrt(dx*dx+dy*dy+dz*dz+1e-10))
  v[b]+=limit*dx;v[b+1]+=limit*dy;v[b+2]+=limit*dz
  stretch[i]=.62*stretch[i]+.38*s
  if(lag)lag[i]=gate[i]*Math.max(-.23,Math.min(.23,(.67*lag[i]+.33*residual[i])*(.39+.35*ease[i])))*scale
 }
 return {side,tip,ease,bulk,strain,graph}
}


// Membrane sliding over the subcutis. Drag comes from deformed volume
// nodes and tendon excursion. The geometry moves with the existing material
// addresses, including all crease and pigment samples, before contact.
export function glide(g,field,graph,shear,guard){
 const {position,normal,digit,chart,finish}=g.attributes
 const {ease,rest}=g.userData.tissue,n=ease.length
 const alloc=()=>new Float32Array(n),rhs=[alloc(),alloc(),alloc()],k=alloc(),gate=alloc()
 const force=field.motor.fingers,scale=field.scale
 for(let i=0;i<n;i++){
  const d=chart.getW(i),w=digit.getW(i),s=-digit.getY(i)/Math.max(.02,w)
  const t=3*i,layer=4*i
  gate[i]=(guard?guard[i]:1)*(1-ramp(.005,.24,finish.getX(i)))*
    (1-ramp(91,112,s)*w)*(1-ramp(30,62,finish.getZ(i)))
  const slip=ease[i]*Math.min(1.35,rest[layer+2]/(.65+rest[layer+1]))
  k[i]=.56+1.1*(1-ease[i])+9*(1-gate[i])
  for(let a=0;a<3;a++)rhs[a][i]=shear[t+a]*(.74-.49*ease[i])
  if(d<0||!gate[i])continue
  const {frames}=field.digits[d],f=force[d]
  const back=ramp(-5,6,digit.getZ(i)/Math.max(.05,w))
  const pull=(back*.036*f.excursionMM[0]-(1-back)*.018*f.excursionMM[1])
  const amount=pull*slip*gate[i]*w*ramp(-3,18,s)
  const weight=ramp(d?47:72,d?77:100,s)
  const a=frames[0].dir,b=frames[1].dir
  rhs[0][i]+=amount*(a.x+(b.x-a.x)*weight)
  rhs[1][i]+=amount*(a.y+(b.y-a.y)*weight)
  rhs[2][i]+=amount*(a.z+(b.z-a.z)*weight)
 }
 const [x,y,z]=rhs.map(v=>transmit(graph,v,k,7)),p=position.array,N=normal.array
 let max=0
 for(let i=0;i<n;i++){
  const t=i*3,dot=x[i]*N[t]+y[i]*N[t+1]+z[i]*N[t+2]
  const a=x[i]-dot*N[t],b=y[i]-dot*N[t+1],c=z[i]-dot*N[t+2]
  const length=Math.sqrt(a*a+b*b+c*c)
  const gain=gate[i]*Math.min(1,.68*scale/(length+1e-9))
  p[t]+=shear[t]=gain*a;p[t+1]+=shear[t+1]=gain*b;p[t+2]+=shear[t+2]=gain*c
  max=Math.max(max,gain*length)
 }
 g.userData.tissue.glide=shear
 return max
}
