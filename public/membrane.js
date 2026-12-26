// A small elastic sheet in the unrolled coordinates of a hinge. The
// transverse coordinate is fixed. Each particle has two free coordinates,
// along the surface and normal to it. Units below are rest edge lengths.
const N=29,center=14,lanes=11,last=lanes-1,count=N*lanes
const square=x=>x*x
const bell=(x,w)=>Math.exp(-square(x/w))
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))

// The sheet stays a graph. A hard spacing floor keeps neighboring rows
// ordered. Non-neighbor particles on the same meridian have a finite
// exclusion radius. Enforcing the previous three inequalities in order
// also separates more distant pairs (4 * .30 > the maximum thickness).
// Transverse samples are further apart than the thickness by construction.
export function separate(y,z,start,diameter){
 let hits=0
 for(let i=start+1;i<start+N-1;i++){
  let bound=y[i-1]+.30
  for(let j=i-2;j>=start&&j>=i-3;j--){
   const delta=y[i]-y[j]
   if(delta>=diameter)break
   const gap=diameter*diameter-square(z[i]-z[j])
   if(gap>0&&(delta<=0||delta*delta<gap)){
    bound=Math.max(bound,y[j]+Math.sqrt(gap))
    hits++
   }
  }
  // Keep enough space before the pinned far end for all remaining rows.
  const end=start+N-1
  y[i]=Math.min(y[end]-(end-i)*Math.max(.30,diameter*.5),Math.max(bound,y[i]))
 }
 return hits
}

// Integrate to a reproducible, damped near-equilibrium. Start from the
// unloaded chart for every pose, independent of the previous mesh or fps.
// 'inside' exchanges the lengthening outer arc for the shortening inner one.
export function solveSheet(b,inside=false,base=false,steps=52){
 const {tissue,radius,angle,phase,size,reserve}=b
 const step=(inside?.69:base?.78:.53)*size
 const z=new Float64Array(count),y=z.slice(),dy=z.slice(),dz=z.slice()
 const before=z.slice(),vy=z.slice(),vz=z.slice(),support=z.slice(),origin=z.slice()
 const adhesion=z.slice(),anchor=z.slice(),tension=new Float64Array(lanes)
 const pitch=tension.slice(),offset=tension.slice()
 const width=base?10.5:radius*1.04
 const depth=.72*tissue.dermis+.28*tissue.epidermis
 const stiffness=tissue.tension,looseness=tissue.slack??1
 const diameter=clamp(.91*depth/size,.65,1.17)
 const bend=Math.min(.20,(inside?.076:.021)*depth**1.5*stiffness**.37)
 const bed=(inside?.026:.035)*stiffness**.46/tissue.fat**.6
 const floor=-Math.min(1.30,(inside?1.14:.92)*tissue.fat**.36/Math.sqrt(stiffness))
 for(let u=0;u<lanes;u++){
  const lateral=2*u/last-1,x=lateral*width
  const travel=radius*angle*Math.sqrt(1-.88*lateral*lateral)
  // Reserve length is greatest beside the extensor tendon, less at
  // the pad attachments. Fade across the lane, including both margins.
  const mobile=looseness*(1+(tissue.regional??1)*(inside?-.13+.08*lateral*lateral:
   (base?.071:.038)+.071*Math.sin(Math.PI*lateral)**2))
  const draw=travel/(reserve*mobile)
  // A portion of the required arc is supplied by slide from each shaft.
  // Only the remainder moves the boundary of this local patch. Soft
  // tissue supplies more loose length. Clamp before a boundary can invert.
  const spare=(inside?.054:base?.084:.104)*mobile*stiffness**(-.24)
  const uptake=1-Math.exp(-draw)
  const compression=inside?Math.min(.217,spare+.251*uptake):
   Math.max(-.12,spare-(base?.068:.066)*uptake)
  tension[u]=inside?0:1-Math.exp(-.72*draw*draw)
  // The attachments define where the dermis is tethered to deeper
  // tissue. They apply forces only. No prescribed height or wrinkle map.
  // The footprint of the attachment is wider over the tendon and
  // tapers toward the sides of the joint. The relaxed material rows
  // therefore follow a curved boundary on the round finger.
  const crown=bell(x-1.2*Math.sin(phase),4.7)
  pitch[u]=step*(inside?1:.74+.49*crown)
  offset[u]=inside?0:size*(.072*x*Math.sin(phase)+.29*Math.sin(.53*x+phase))
  const skew=.19*Math.sin(.83*x+phase)
  const spread=base?2.52:1.69+.22*Math.cos(.67*x+phase)
  for(let k=0;k<N;k++){
   const i=u*N+k,v=k-center,m=v*step/size
   y[i]=origin[i]=v*(1-compression)
   // Outer tethers arc around the knuckle. Two weaker, interrupted lines
   // beyond them break the patch into a cluster rather than a pair of rings.
   const arc=m+skew-.0105*x*x
   const a=inside?bell(m,.81):
    bell(arc+spread,.43)*(.85+.23*Math.cos(.67*x-phase))
    +bell(arc-spread,.45)*(.73+.24*Math.sin(.56*x+phase))
    +.46*bell(arc+2.05*spread,.4)*Math.max(0,Math.sin(1.13*x+phase))
    +.42*bell(arc-1.95*spread,.4)*Math.max(0,Math.cos(.97*x-phase))
   adhesion[i]=a
   support[i]=bed*(looseness/mobile)*(1+(inside?3.6:2.4)*square(Math.abs(v)/center)+.22*Math.sin(.71*x+.81*m+phase))
   anchor[i]=(inside?.51:.215)*Math.max(0,compression)*a
   // Break perfect symmetry with small, deterministic material imperfections.
   if(k&&k<N-1)z[i]=Math.max(0,compression)*.055*Math.sin(.91*k+.7*x+phase)
  }
 }
 let hits=0,residual=0
 for(let n=0;n<steps;n++){
  dy.fill(0);dz.fill(0)
  for(let u=0;u<lanes;u++){
   const a=u*N,end=a+N-1
   for(let i=a;i<end;i++){
    // Negative gradient of 1/2 (length - restLength)^2.
    const t=y[i+1]-y[i],h=z[i+1]-z[i]
    const f=1-1/Math.sqrt(t*t+h*h)
    dy[i]+=t*f;dy[i+1]-=t*f;dz[i]+=h*f;dz[i+1]-=h*f
   }
   for(let i=a+1;i<end;i++){
    // Curvature energy, elastic backing and tangential slip. Tethers
    // resist sliding more strongly near each ligament attachment.
    const c=bend*(z[i+1]-2*z[i]+z[i-1])
    dz[i-1]-=c;dz[i]+=2*c;dz[i+1]-=c
    const tether=adhesion[i]
    dy[i]-=((inside?.033:.009)+.17*tether)*(y[i]-origin[i])
    dz[i]-=(support[i]+.035*tether)*z[i]+anchor[i]
    if(u){
     // Couples rows across the whole patch, so a fold cannot pop
     // independently on each strip. Shear is relative to the base arc.
     const j=i-N,h=.023*(z[i]-z[j]),t=.052*((y[i]-origin[i])-(y[j]-origin[j]))
     dz[i]-=h;dz[j]+=h;dy[i]-=t;dy[j]+=t
    }
   }
  }
  residual=0
  for(let u=0;u<lanes;u++){
   const a=u*N,end=a+N-1
   for(let i=a+1;i<end;i++){
    vy[i]=.73*vy[i]+.45*dy[i];vz[i]=.73*vz[i]+.45*dz[i]
    before[i]=y[i]
    y[i]+=vy[i]
    vz[i]=clamp(vz[i],floor-z[i],1.18-z[i])
    z[i]+=vz[i]
    residual=Math.max(residual,Math.abs(vz[i]))
   }
   hits+=separate(y,z,a,diameter)
   for(let i=a+1;i<end;i++){
    vy[i]=y[i]-before[i]
    residual=Math.max(residual,Math.abs(vy[i]))
   }
  }
 }
 // Resolve creases from local concavity of the deformed sheet. Rendering
 // and exported geometry use this same solution, including scan-fit bends.
 const cavity=z.slice(),distance=z.slice(),strain=z.slice()
 for(let u=0;u<lanes;u++){
  const a=u*N,end=a+N-1
  for(let i=a+1;i<end;i++){
   const slopeL=(z[i]-z[i-1])/(y[i]-y[i-1])
   const slopeR=(z[i+1]-z[i])/(y[i+1]-y[i])
   // Material stretch remaining after the fold has accommodated part
   // of the compression. Adjacent chord lengths are in rest-edge units.
   strain[i]=.5*((y[i]-y[i-1])*Math.sqrt(1+slopeL*slopeL)
     +(y[i+1]-y[i])*Math.sqrt(1+slopeR*slopeR))-1
   cavity[i]=clamp(.56*(slopeR-slopeL)-.55*z[i],0,1)
   // Local distance to the low point of the quadratic through three
   // particles. A curvature floor keeps shallow patches continuous.
   const v=(y[i+1]-y[i])*slopeL+(y[i]-y[i-1])*slopeR
   distance[i]=pitch[u]*clamp(.5*v/Math.max(.13,slopeR-slopeL),-1.32,1.32)
  }
 }
 return {y,z,cavity,distance,strain,pitch,offset,step,width,diameter,tension,hits,residual,lanes,rows:N}
}

// Reconstruct a continuous surface from the particles. Cubic B-spline
// weights form a convex combination, so interpolation cannot overshoot
// the neighboring particles. Recover material position before filtering.
function spline(a,b,c,d,u){
 return b+(c-a)*u*.5+(a-2*b+c)*(.16666666666666666+.5*u*u)+
        (d-a+3*(b-c))*u*u*u/6
}
function sampleLane(p,lane,t,out){
 const a=lane*N,b=a+N-1,{y,z,cavity}=p
 if(t<=y[a]||t>=y[b]){out.h=out.ink=out.strain=0;out.v=t;out.dist=0;return}
 let i=a,hi=b
 while(hi-i>1){const k=(i+hi)>>1;if(y[k]>t)hi=k;else i=k}
 const prev=Math.max(a,i-1),next=Math.min(b,i+2)
 const u=(t-y[i])/(y[i+1]-y[i])
 // Continuous inverse derivative at the shared particle of two segments.
 const left=2*(y[i+1]-y[i])/(y[i+1]-y[prev])
 const right=2*(y[i+1]-y[i])/(y[next]-y[i])
 const v=u+u*(1-u)*((left-1)*(1-u)-(right-1)*u)
 const value=arr=>spline(arr[prev],arr[i],arr[i+1],arr[next],v)
 out.strain=value(p.strain)
 out.h=value(z)
 out.ink=value(cavity)
 out.v=i-a+v-center
 out.dist=value(p.distance)
}

// Invert each solved meridian at a point on the SDF contour. The
// triangulation can change on every frame without changing material IDs.
export function sheetAt(p,x,t){
 const col=clamp((x/p.width+1)*last*.5,0,last),i=Math.min(last-1,Math.floor(col)),w=col-i
 const a={},b={},c={},d={}
 const sample=(n,r)=>sampleLane(p,n,(t+p.offset[n])/p.pitch[n],r)
 sample(Math.max(0,i-1),a);sample(i,b);sample(i+1,c);sample(Math.min(last,i+2),d)
 const value=k=>spline(a[k],b[k],c[k],d[k],w)
 const height=value('h')*p.step
 const lag=p.previous?sheetAt(p.previous,x,t).height-height:0
 return {height,lag,cavity:value('ink'),strain:value('strain'),dist:value('dist'),
  material:value('v')*p.step,tension:p.tension[i]+w*(p.tension[i+1]-p.tension[i])}
}

