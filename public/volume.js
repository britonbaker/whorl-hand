import {nailBed} from './plate.js'
// Compact implicit primitives in millimetres. The field is negative inside.
// The zero set is sampled independently of the renderer, UVs or pose files.
import {Vector3,Box3} from 'three'
const vec=()=>new Vector3()
export const unit=x=>Math.min(1,Math.max(0,x))
export const ramp=(lo,hi,v)=>{const t=unit((v-lo)/(hi-lo));return t*t*(3-2*t)}
export function union(a,b,k){
 const s=k-Math.abs(a-b)
 return s>0&&k>0?Math.min(a,b)-s*s/(4*k):Math.min(a,b)
}
// The same fullness, but the blend's curvature also starts and ends at zero, so
// no line shows where a thick digit meets the palm.
export function melt(a,b,k){
 const s=1.5*k-Math.abs(a-b)
 return s>0&&k>0?Math.min(a,b)-s*s*s/(13.5*k*k):Math.min(a,b)
}

// An elliptical section swept between two stations. A linear radius change
// has its minimum slightly away from the orthogonal projection on the axis.
export function sweep(A,B,ra,rb,join,axis=null,aspect=1,belly=0){
 const dir=B.clone().sub(A),len=dir.length()
 dir.divideScalar(len||1)
 const U=axis?axis.clone().addScaledVector(dir,-dir.dot(axis)).normalize():vec()
 const x=A.x,y=A.y,z=A.z,u=dir.x,v=dir.y,w=dir.z
 const h=U.x,i=U.y,j=U.z,ell=1/(aspect*aspect)-1
 const slope=Math.max(-.96,Math.min(.96,(rb-ra)/(len||1)))
 const shift=slope/Math.sqrt(1-slope*slope)
 const radius=(Math.max(ra,rb)+Math.max(0,belly))*Math.max(aspect,1)
 const bounds=new Box3().setFromPoints([A,B]).expandByScalar(radius)
 function distance(X,Y,Z){
  const a=X-x,b=Y-y,c=Z-z
  const t=a*u+b*v+c*w,r=a*h+b*i+c*j
  const rr=Math.max(0,a*a+b*b+c*c-t*t+ell*r*r)
  const f=Math.min(len,Math.max(0,t+shift*Math.sqrt(rr)))
  const q=f/(len||1)
  // Evaluate a continuous shaft radius. Its two endpoints and all
  // adjacent joint centres stay fixed when the belly changes.
  return Math.sqrt(rr+(t-f)*(t-f))-ra-f*slope-4*q*(1-q)*belly
 }
 // The same numbers for the live hand's compiled field.
 const spec=()=>[x,y,z,u,v,w,h,i,j,len,ell,slope,shift,ra,join,belly]
 return {bounds,distance,join,spec}
}

// One continuous digit. Capsules that share a joint swell there, because a
// smooth union of two equal distances sits k/4 outside both. A finger then
// reads as a row of beads. Here a single section law runs along the whole
// chain instead: half width, half depth and a dorsal offset, each a monotone
// cubic through its stations [arc length, width, dorsal, palmar]. Segments
// meet with a hard minimum when straight. Only a closing hinge blends, on the
// flexor side, where real skin does bunch.
// round: mm of each link given to a smooth turn at the joints, instead of a
// corner between two straight links. skip: frames before the first link.
function arcs(frames,round,skip){
 const out=[],cut=frames.slice(1).map((g,i)=>Math.min(round,.42*frames[i].length,.42*g.length))
 frames.forEach((f,i)=>{
  const a=i?cut[i-1]:0,b=cut[i]??0,p=f.a.clone().addScaledVector(f.dir,a),q=f.a.clone().addScaledVector(f.dir,f.length-b)
  out.push({...f,a:p,b:q,length:f.length-a-b,link:Math.max(0,i-skip)})
  const g=frames[i+1];if(!g)return
  const J=f.a.clone().addScaledVector(f.dir,f.length),K=g.a.clone().addScaledVector(g.dir,b)
  // One smooth curve from q to K that leaves along f and arrives along g, with
  // no bend at either end, or its ends show as rings around a thick digit.
  const A=J.clone().sub(q).multiplyScalar(2),B=q.clone().add(K).addScaledVector(J,-2)
  let length=0,last=q
  for(let k=1;k<=16;k++){const t=k/16,p=q.clone().addScaledVector(A,t).addScaledVector(B,t*t*t*(2-t));length+=p.distanceTo(last);last=p}
  out.push({dir:K.clone().sub(q).normalize(),side:f.side,back:f.back,a:q,b:K,length,link:Math.max(0,i-skip),
   curve:{A,B,s0:f.side,s1:g.side}})
 })
 return out
}
export function tube(frames,stations,joinAt,round=0,skip=0){
 if(round){
  const long=frames.reduce((s,f)=>s+f.length,0)
  frames=arcs(frames,round,skip)
  const k=frames.reduce((s,f)=>s+f.length,0)/long
  stations=stations.map(([s,...r])=>[s*k,...r])
 }
 const past=Math.max(1,frames.findIndex(f=>f.link>0))
 const starts=[0];for(const f of frames)starts.push(starts.at(-1)+f.length)
 const total=starts.at(-1),M=160,table=new Float64Array(4*(M+2))
 const S=stations.map(r=>r[0]),n=S.length
 const law=c=>{
  const y=stations.map(r=>r[c]),d=S.slice(1).map((x,i)=>(y[i+1]-y[i])/(x-S[i])),m=y.map((_,i)=>i?i<n-1?d[i-1]*d[i]<=0?0:2*d[i-1]*d[i]/(d[i-1]+d[i]):d[n-2]:d[0])
  return s=>{let i=0;while(i<n-2&&s>S[i+1])i++;const h=S[i+1]-S[i],t=unit((s-S[i])/h),a=1-t
   return y[i]*(1+2*t)*a*a+y[i+1]*(3-2*t)*t*t+h*(m[i]*t*a*a-m[i+1]*t*t*a)}
 }
 const W=law(1),D=law(2),P=law(3)
 let reach=0
 for(let i=0;i<=M+1;i++){const s=Math.min(total,total*i/M),d=D(s),p=P(s),w=W(s),h=(d+p)/2
  table[4*i]=h;table[4*i+1]=(d-p)/2;table[4*i+2]=h*h/(w*w);table[4*i+3]=joinAt(s);reach=Math.max(reach,w,d,p)}
 if(round){
  // The laws bend abruptly at their stations, which shows as rings around a
  // thick digit. Even the outline out over a share of the thickness.
  const sd=.22*reach/total*M,n=Math.ceil(3*sd),w=Array.from({length:2*n+1},(_,i)=>Math.exp(-((i-n)**2)/(2*sd*sd))),sum=w.reduce((a,b)=>a+b),from=table.slice()
  for(let c=0;c<4;c++)for(let i=0;i<=M+1;i++){let v=0;for(let j=-n;j<=n;j++)v+=w[j+n]*from[4*Math.min(M,Math.max(0,i+j))+c];table[4*i+c]=v/sum}
 }
 const seg=frames.map((f,i)=>({f,start:starts[i],k:i?3.4*reach/9*ramp(.12,.7,frames[i-1].dir.angleTo(f.dir)):0,
  flex:i?frames[i-1].back.clone().add(f.back).normalize():null}))
 // For skipping links that cannot be the nearest: no point of the link's
 // surface is closer than thin*(distance to its axis - lift) - fat.
 let thin=1,lift=0
 const lap=.12*reach
 for(let i=0;i<=M+1;i++){thin=Math.min(thin,Math.sqrt(table[4*i+2]));lift=Math.max(lift,Math.abs(table[4*i+1]))}
 for(const s of seg){
  let fat=0
  for(let i=Math.max(0,Math.floor(s.start/total*M)),e=Math.min(M+1,Math.ceil((s.start+s.f.length)/total*M));i<=e;i++)fat=Math.max(fat,table[4*i])
  s.fat=fat+thin*(lift+lap)+1e-6
  if(s.f.curve){const {A,B}=s.f.curve,a=s.f.a;s.mid=[a.x+A.x/2+B.x*.1875,a.y+A.y/2+B.y*.1875,a.z+A.z/2+B.z*.1875];s.fat+=thin*1.2*s.f.length}
 }
 const bounds=new Box3().setFromPoints([...frames.map(f=>f.a),frames.at(-1).b]).expandByScalar(reach)
 let last=0,lastSeg=0
 let lastAt=0
 // Where the width changes along a digit, the nearest ball of the sweep sits
 // a little up the slope from the plain projection. rho: distance from the
 // axis, w: distance past the end, c: station, from lo to hi.
 const slope=(c,rho,w,lo,hi,u2,vv)=>{
  // Links overlap a little, so that both sides of a seam find the same ball.
  const e=Math.min(total,Math.max(0,Math.min(hi+lap,Math.max(lo-lap,c+w)))),s0=Math.max(0,e-.6),s1=Math.min(total,e+.6)
  let q=s0/total*M,j=4*(q|0),r=q-(q|0)
  const h0=table[j]+(table[j+4]-table[j])*r
  q=s1/total*M;j=4*(q|0);r=q-(q|0)
  const g=(table[j]+(table[j+4]-table[j])*r-h0)/(s1-s0)
  const c2=Math.min(total,hi+lap,Math.max(0,lo-lap,c+w+rho*Math.max(-.7,Math.min(.7,g/Math.sqrt(Math.max(.4,1-g*g))))))
  q=c2/total*M;j=4*(q|0);r=q-(q|0)
  const v=vv-(table[j+1]+(table[j+5]-table[j+1])*r)
  lastAt=table[j+3]+(table[j+7]-table[j+3])*r
  return Math.sqrt(v*v+u2*(table[j+2]+(table[j+6]-table[j+2])*r)+(w+c-c2)*(w+c-c2))-(table[j]+(table[j+4]-table[j])*r)
 }
 const bent=({f:{a,length,curve:{A,B,s0,s1}},start},X,Y,Z)=>{
  const x=X-a.x,y=Y-a.y,z=Z-a.z
  // Nearest station on the curve: point(t) = A t + B (2t^3 - t^4).
  let t=.5,cx,cy,cz,tx,ty,tz
  for(let i=0;;i++){
   const b=t*t*t*(2-t),e=t*t*(6-4*t)
   cx=A.x*t+B.x*b;cy=A.y*t+B.y*b;cz=A.z*t+B.z*b;tx=A.x+B.x*e;ty=A.y+B.y*e;tz=A.z+B.z*e
   if(i===7)break
   const dx=x-cx,dy=y-cy,dz=z-cz,g=tx*tx+ty*ty+tz*tz
   const step=(dx*tx+dy*ty+dz*tz)/Math.max(.35*g,g-12*t*(1-t)*(dx*B.x+dy*B.y+dz*B.z)),u=unit(t+step)
   if(Math.abs(u-t)<1e-6)i=6
   t=u
  }
  const l=1/Math.sqrt(tx*tx+ty*ty+tz*tz);tx*=l;ty*=l;tz*=l
  const m=t*t*(3-2*t)
  let sx=s0.x+(s1.x-s0.x)*m,sy=s0.y+(s1.y-s0.y)*m,sz=s0.z+(s1.z-s0.z)*m
  const o=sx*tx+sy*ty+sz*tz;sx-=o*tx;sy-=o*ty;sz-=o*tz
  const r=1/Math.sqrt(sx*sx+sy*sy+sz*sz);sx*=r;sy*=r;sz*=r
  const dx=x-cx,dy=y-cy,dz=z-cz,w=dx*tx+dy*ty+dz*tz
  const q=(start+t*length)/total*M,i=q|0,e=q-i,j=4*i,at=n=>table[j+n]+(table[j+4+n]-table[j+n])*e
  const p=dx*sx+dy*sy+dz*sz,v=dx*(ty*sz-tz*sy)+dy*(tz*sx-tx*sz)+dz*(tx*sy-ty*sx)-at(1)
  return slope(start+t*length,Math.sqrt(v*v+p*p*at(2)),w,start,start+length,p*p,v+at(1))
 }
 const measure=(X,Y,Z,first)=>{
  let out=Infinity,near=Infinity
  for(let n=first;n<seg.length;n++){
   if(seg[n].f.curve){
    const m=seg[n].mid,x=X-m[0],y=Y-m[1],z=Z-m[2]
    if(thin*Math.sqrt(x*x+y*y+z*z)-seg[n].fat>out)continue
    const d=bent(seg[n],X,Y,Z)
    if(d<near){near=d;last=lastAt;lastSeg=seg[n].f.link}
    out=Math.min(out,d);continue
   }
   const {f:{a,dir,side,back,length},start,k,flex}=seg[n]
   const x=X-a.x,y=Y-a.y,z=Z-a.z,t=x*dir.x+y*dir.y+z*dir.z,c=Math.min(length,Math.max(0,t))
   if(round&&thin*Math.sqrt(Math.max(0,x*x+y*y+z*z-t*t+(t-c)*(t-c)))-seg[n].fat>out)continue
   const q=(start+c)/total*M,i=q|0,r=q-i,j=4*i,at=o=>table[j+o]+(table[j+4+o]-table[j+o])*r
   const h=at(0),u=x*side.x+y*side.y+z*side.z,v=x*back.x+y*back.y+z*back.z-at(1)
   let d,joint=0
   if(round){d=slope(start+c,Math.sqrt(v*v+u*u*at(2)),t-c,start,start+length,u*u,v+at(1));joint=lastAt}
   else{d=Math.sqrt(v*v+u*u*at(2)+(t-c)*(t-c))-h;joint=at(3)}
   if(d<near){near=d;last=joint;lastSeg=seg[n].f.link??n}
   const fill=!round&&k>.01?k*ramp(1,-5,x*flex.x+y*flex.y+z*flex.z):0
   out=fill>.01?union(out,d,fill):Math.min(out,d)
  }
  return out
 }
 const distance=(X,Y,Z)=>measure(X,Y,Z,0)
 // The part of the digit past its first link, which can come to rest on
 // the palm or on another digit.
 const beyond=(X,Y,Z)=>measure(X,Y,Z,past)
 // span: the most the distance can change per mm, for skipping empty space.
 let wide=1
 for(let i=0;i<=M+1;i++)wide=Math.max(wide,Math.sqrt(table[4*i+2]))
 const spec=()=>({total,table,thin,reach,seg:seg.map(({f,start,k,flex})=>({f,start,k,flex}))})
 return {bounds,distance,beyond,spec,span:round?1.35*wide:0,join:Math.max(...S.map(joinAt)),joinLast:()=>last,segLast:()=>lastSeg}
}

// One human digit from measured outlines. form(s) gives half width, dorsal and
// palmar height, mm, at s along the bones; it closes to nothing at `end`, the tip
// of the finger. Each section is an ellipse round its own middle. Up to the last
// frame's end the skin is swept section by section. Past it the tip is one round
// surface, told by its reach from the middle of that last section, so the pad can
// slant up to the nail and the tip can be as slim as it is on a real finger.
// folds: [station, depth, half width] of the soft valleys on the palm side.
const END={crease:.5,from:.45,to:.8}
export const tuneEnd=o=>Object.assign(END,o)
export function limb(frames,form,end,folds,joinAt,past=1){
 const starts=[0];for(const f of frames)starts.push(starts.at(-1)+f.length)
 const total=starts.at(-1),M=240,table=new Float64Array(5*(M+2))
 let reach=0
 for(let i=0;i<=M+1;i++){
  const s=Math.min(total,total*i/M),[w,d,p]=form(s),j=5*i
  table[j]=w;table[j+1]=(d+p)/2;table[j+2]=(d-p)/2;table[j+4]=joinAt(s)
  for(const [at,deep,wide] of folds)table[j+3]+=deep*Math.exp(-((s-at)**2)/(wide*wide))
  reach=Math.max(reach,w,d,p)
 }
 // The tip, by direction from the middle of the last section: A steps from
 // straight ahead to square on the bone, B steps round. It waits until the skin
 // is asked for: a phone grip is solved many times from its joints alone.
 const A=40,B=48,mid=table[5*M+2]
 let cap=null,lean,fat
 const within=(u,v,t)=>{if(total+t>=end)return false;const [w,d,p]=form(total+t),h=(d+p)/2,q=(v+mid-(d-p)/2)/h;return u*u/(w*w)+q*q<1}
 const round=()=>{
  cap=new Float64Array((A+1)*(B+1));lean=new Float64Array(cap.length)
  for(let a=0;a<=A;a++)for(let b=0;b<=B;b++){
   const x=a/A*Math.PI/2,y=b/B*2*Math.PI,t=Math.cos(x),u=Math.sin(x)*Math.sin(y),v=Math.sin(x)*Math.cos(y)
   let lo=0,hi=2*(end-total)+reach
   for(let i=0;i<30;i++){const r=(lo+hi)/2;if(within(u*r,v*r,t*r))lo=r;else hi=r}
   cap[a*(B+1)+b]=lo
  }
  // How far the skin there leans away from the line it is measured on.
  for(let a=0;a<=A;a++)for(let b=0;b<=B;b++){
   const at=(i,j)=>cap[Math.min(A,Math.max(0,i))*(B+1)+(j+B)%B],r=at(a,b),i0=Math.max(0,a-1),i1=Math.min(A,a+1)
   const g=(at(i1,b)-at(i0,b))/((i1-i0)/A*Math.PI/2),k=(at(a,b+1)-at(a,b-1))/(2/B*2*Math.PI)/Math.max(.2,Math.sin(a/A*Math.PI/2))
   lean[a*(B+1)+b]=r/Math.sqrt(r*r+g*g+k*k)
  }
  // No skin of any link lies farther from its bone than this.
  fat=Math.max(1.45*reach,end-total+Math.abs(mid),...cap)+Math.abs(mid)
 }
 // The corner inside a bend is filled round. At the end joint it closes to a
 // crease, so the pad beyond it keeps its shape.
 const tight=(i,angle)=>ramp(.12,.7,angle)*(i===frames.length-1?1-END.crease*ramp(END.from,END.to,angle):1)
 const seg=frames.map((f,i)=>({f,start:starts[i],k:i?3.4*reach/9*tight(i,frames[i-1].dir.angleTo(f.dir)):0,
  flex:i?frames[i-1].back.clone().add(f.back).normalize():null}))
 const bounds=new Box3().setFromPoints([...frames.map(f=>f.a),frames.at(-1).b]).expandByScalar(Math.max(reach,end-total+2))
 let last=0,lastSeg=0
 const tip=(u,v,w)=>{
  const r=Math.sqrt(u*u+v*v),R=Math.sqrt(r*r+w*w)
  if(R<1e-6)return -reach
  const x=Math.atan2(r,w)/(Math.PI/2)*A,y=(Math.atan2(u,v)/(2*Math.PI)+1)%1*B,i=Math.min(A-1,x|0),j=Math.min(B-1,y|0),a=x-i,b=y-j,o=i*(B+1)+j,n=o+B+1
  const pick=t=>(t[o]*(1-b)+t[o+1]*b)*(1-a)+(t[n]*(1-b)+t[n+1]*b)*a
  return (R-pick(cap))*pick(lean)
 }
 const measure=(X,Y,Z,first)=>{
  if(!cap)round()
  let out=Infinity,near=Infinity
  for(let n=first;n<seg.length;n++){
   const {f:{a,dir,side,back,length},start,k,flex}=seg[n]
   const x=X-a.x,y=Y-a.y,z=Z-a.z,t=x*dir.x+y*dir.y+z*dir.z,c=Math.min(length,Math.max(0,t))
   // A link too far off to matter beside the ones before it is passed over.
   if(n>first){const s=fat+2*Math.max(near,out+k);if(s>0&&x*x+y*y+z*z-t*t+(t-c)*(t-c)>s*s)continue}
   const q=(start+c)/total*M,i=q|0,r=q-i,j=5*i,at=o=>table[j+o]+(table[j+5+o]-table[j+o])*r
   const u=x*side.x+y*side.y+z*side.z,v=x*back.x+y*back.y+z*back.z
   let d
   if(n===seg.length-1&&t>length)d=tip(u,v-mid,t-length)
   else{
    const w=at(0),h=at(1),p=v-at(2),R=Math.sqrt(u*u+p*p),g=Math.sqrt(u*u/(w*w)+p*p/(h*h)),e=t-c
    // Round a bend the skin is a cap over the end of the link.
    if(e){const m=g*h,b=m*m/(m*m+e*e||1);d=(Math.sqrt(m*m+e*e)-h)*(1+((g>1e-6?R/(g*h):1)-1)*b)}
    else d=g>1e-6?R-R/g:-Math.min(w,h)
    const fold=at(3);if(fold>.005&&p<0)d+=fold*ramp(0,.75,-p/(R||1))
   }
   if(d<near){near=d;last=at(4);lastSeg=seg[n].f.link??n}
   const fill=k>.01?k*ramp(1,-5,x*flex.x+y*flex.y+z*flex.z):0
   out=fill>.01?union(out,d,fill):Math.min(out,d)
  }
  return out
 }
 const distance=(X,Y,Z)=>measure(X,Y,Z,0),beyond=(X,Y,Z)=>measure(X,Y,Z,past)
 return {bounds,distance,beyond,span:0,join:table.reduce((m,v,i)=>i%5===4?Math.max(m,v):m,0),joinLast:()=>last,segLast:()=>lastSeg}
}
// A smooth line through [x, value...] rows. It keeps to their rises and falls and
// is told in the root of x, so an outline can close round at x = 0.
export function outline(rows){
 const S=rows.map(r=>Math.sqrt(r[0])),n=S.length
 const laws=[1,2,3].map(c=>{
  const y=rows.map(r=>r[c]),d=S.slice(1).map((x,i)=>(y[i+1]-y[i])/(x-S[i])),m=y.map((_,i)=>i?i<n-1?d[i-1]*d[i]<=0?0:2*d[i-1]*d[i]/(d[i-1]+d[i]):d[n-2]:d[0])
  return s=>{let i=0;while(i<n-2&&s>S[i+1])i++;const h=S[i+1]-S[i],t=unit((s-S[i])/h),a=1-t
   return y[i]*(1+2*t)*a*a+y[i+1]*(3-2*t)*t*t+h*(m[i]*t*a*a-m[i+1]*t*t*a)}
 })
 return x=>{const s=Math.sqrt(Math.max(0,x));return laws.map(f=>f(s))}
}

// Soft contact. Two bodies that would overlap flatten against each other:
// each keeps to its own side of the surface equally deep in both, with a thin
// crevice between them. a and b are the two distances at one point.
export const press=(a,b,gap)=>Math.max(a,(a-b+gap)/2)

// A rounded crevice in the negative volume occupied by the phone. The lens
// block is kept separate so the rear fingers can seat against the housing.
export function deviceField(w,h,t,r,flip){
 const wide=w>h,cx=(wide?-w/2+22:w/2-22)*flip,cy=h/2-22
 return (x,y,z)=>{
  const a=Math.abs(x)-w/2+r,b=Math.abs(y)-h/2+r
  const u=Math.max(0,a),v=Math.max(0,b)
  const side=Math.sqrt(u*u+v*v)+Math.min(0,Math.max(a,b))-r
  const body=Math.max(side,Math.abs(z+t/2)-t/2)
  const island=Math.max(Math.abs(x-cx)-23,Math.abs(y-cy)-23,Math.abs(z+t+2)-2.3)
  return Math.min(body,island)
 }
}

// fillet: a local swelling, mm, that rounds one corner between the groups.
export function solid(parts,obstacle=null,fillet=null){
 const box=new Box3()
 for(const part of parts)box.union(part.bounds)
 // A grouped part blends only within its own group. Groups meet each
 // other with a hard minimum, so digits can touch without webbing.
 const distance=(x,y,z)=>{
  let f=Infinity,g=Infinity
  for(const p of parts){const d=p.distance(x,y,z),k=p.joinLast?p.joinLast():p.join,mix=p.span?melt:union;if(p.group)g=mix(g,d,k);else f=mix(f,d,k)}
  f=Math.min(f,g)
  if(fillet)f-=fillet.amount(x,y,z)
  return obstacle?Math.max(f,.24-obstacle(x,y,z)):f
 }
 return {box,parts,obstacle,distance,fillet}
}

// Sparse influence sampling on a uniform lattice. Primitives touch only
// samples in their expanded bounds. Keep the lattice transient.
export function sampleField(model,pitch){
 const {box,parts,obstacle,fillet}=model
 const [x0,y0,z0]=box.min.toArray().map(v=>Math.floor(v/pitch)*pitch-4*pitch)
 const nx=5+Math.ceil((box.max.x-x0)/pitch),ny=5+Math.ceil((box.max.y-y0)/pitch),nz=5+Math.ceil((box.max.z-z0)/pitch)
 const slice=nx*ny,N=slice*nz
 // The fold around a claw stands a rim clear of the bare finger.
 const high=Math.max(3,...model.digits.map(b=>b.claw?1.2*b.claw.rim+4.3*pitch:0))
 if(!Number.isSafeInteger(N)||N>25000000)throw RangeError('Field grid outside working bounds')
 const f=new Float32Array(N).fill(80)
 const grouped=parts.some(p=>p.group)?new Float32Array(N).fill(80):null
 // The thumb's group starts from its own copy of the palm, the same field as
 // the first part. Sample it once.
 const twin=grouped&&parts[1]?.group&&parts[1].distance===parts[0].distance
 for(const [index,{bounds:{min:a,max:b},distance,join,joinLast,group,span,rate=span}] of parts.entries()){
  if(twin&&index===1){grouped.set(f);continue}
  const F=group?grouped:f
  const mix=span?melt:union,m=Math.max(6,span?1.5*join:join,1.5*high)+pitch
  const i0=Math.max(0,Math.floor((a.x-x0-m)/pitch)),i1=Math.min(nx-1,Math.ceil((b.x-x0+m)/pitch))
  const j0=Math.max(0,Math.floor((a.y-y0-m)/pitch)),j1=Math.min(ny-1,Math.ceil((b.y-y0+m)/pitch))
  const k0=Math.max(0,Math.floor((a.z-z0-m)/pitch)),k1=Math.min(nz-1,Math.ceil((b.z-z0+m)/pitch))
  // Most of the box around a spread digit is empty, or deep inside a thick
  // one. One sample in the middle of a block of B cells a side settles those:
  // 1 empty, 2 deep inside, where only the sign counts.
  const B=3,bx=Math.ceil((i1-i0+1)/B),by=Math.ceil((j1-j0+1)/B),bz=Math.ceil((k1-k0+1)/B)
  let empty=null,held=null
  if(rate){
   empty=new Uint8Array(Math.max(0,bx*by*bz))
   const o=(B-1)/2,slack=rate*pitch*o*Math.sqrt(3),clear=m+slack,deep=-(5*pitch+1.5*join+slack)
   held=new Float32Array(empty.length)
   for(let k=0,n=0;k<bz;k++)for(let j=0;j<by;j++)for(let i=0;i<bx;i++,n++){
    const d=held[n]=distance(x0+(i0+i*B+o)*pitch,y0+(j0+j*B+o)*pitch,z0+(k0+k*B+o)*pitch)
    empty[n]=d>clear?1:d<deep?2:0
   }
  }
  for(let k=k0;k<=k1;k++)for(let j=j0;j<=j1;j++){
   const y=y0+j*pitch,z=z0+k*pitch,row=empty?bx*(by*((k-k0)/B|0)+((j-j0)/B|0)):0
   let idx=k*slice+j*nx+i0
   for(let i=i0;i<=i1;i++,idx++){
    if(empty){
     const n=row+((i-i0)/B|0)
     if(empty[n]===1)continue
     if(empty[n]){F[idx]=Math.min(F[idx],held[n]);continue}
    }
    const d=distance(x0+i*pitch,y,z)
    F[idx]=mix(F[idx],d,joinLast?joinLast():join)
   }
  }
 }
 if(grouped)for(let o=0;o<N;o++)if(grouped[o]<f[o])f[o]=grouped[o]
 if(fillet){
  const {min:a,max:b}=fillet.bounds,lo=(v,o)=>Math.max(0,Math.ceil((v-o)/pitch)),hi=(v,o,n)=>Math.min(n-1,Math.floor((v-o)/pitch))
  for(let k=lo(a.z,z0);k<=hi(b.z,z0,nz);k++)for(let j=lo(a.y,y0);j<=hi(b.y,y0,ny);j++)for(let i=lo(a.x,x0);i<=hi(b.x,x0,nx);i++){
   const o=k*slice+j*nx+i
   if(f[o]<8&&f[o]>-8)f[o]-=fillet.amount(x0+i*pitch,y0+j*pitch,z0+k*pitch)
  }
 }
 if(obstacle)for(let z=0,o=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++,o++)
  if(f[o]<4)f[o]=Math.max(f[o],.24-obstacle(x0+x*pitch,y0+y*pitch,z0+z*pitch))
 // Intersect with the five nail beds in their own local frames.
 for(const b of model.digits){
  const mid=b.base.clone().lerp(b.end,.75)
  const extent=22*b.R+5
  const lo=[x0,y0,z0].map((v,i)=>Math.max(0,Math.floor((mid.getComponent(i)-extent-v)/pitch)))
  const hi=[x0,y0,z0].map((v,i)=>Math.min([nx,ny,nz][i],Math.ceil((mid.getComponent(i)+extent-v)/pitch)))
  for(let z=lo[2];z<hi[2];z++)for(let y=lo[1];y<hi[1];y++)for(let x=lo[0];x<hi[0];x++){
   const k=z*slice+y*nx+x
   if(f[k]>(b.claw?high:3))continue
   const X=x0+pitch*x,Y=y0+pitch*y,Z=z0+pitch*z
   const d=nailBed(b,X,Y,Z,f[k])
   f[k]=obstacle&&d<f[k]?Math.max(d,.24-obstacle(X,Y,Z)):d
  }
 }
 return {x0,y0,z0,nx,ny,nz,slice,N,f}
}
const inside=t=>Math.min(.995,Math.max(.005,t))
export function contour(model,pitch,palmPatch=null,refine=true){
 const {x0,y0,z0,nx,ny,nz,slice,N,f}=sampleField(model,pitch)
 const stride=[1,nx,slice],corner=[0,1,nx,1+nx,slice,slice+1,slice+nx,slice+nx+1]
 // Opposite body-diagonal tips can also touch at just one vertex even
 // when all six faces are clean. Re-open the thinnest interior corner.
 const pinch=new Uint8Array(256)
 for(const pair of [129,66,36,24])pinch[pair]=pinch[255-pair]=1
 // On a checkerboard face, four quads would otherwise share one edge.
 // Resolve towards open space to retain gaps between adjacent pads.
 for(let pass=0;pass<5;pass++){
  let changed=false
  for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++){
   for(let i=z*slice+y*nx+1,end=i+nx-2;i<end;i++){
    if(Math.abs(f[i])>pitch*4)continue
    if(Math.abs(f[i])<pitch*2){
     let bits=0
     for(let k=0;k<8;k++)bits|=Number(f[i+corner[k]]<0)<<k
     if(pinch[bits]){
      let best=-Infinity,l=0
      for(let k=0;k<8;k++){
       const j=i+corner[k]
       if(f[j]<0&&f[j]>best){best=f[j];l=j}
      }
      f[l]=Math.max(.06,-best*.4);changed=true
     }
    }
    for(let k=0;k<3;k++){
     const a=i+(k===0?nx:1),b=i+(k===2?nx:slice),c=a+b-i
     if((f[i]<0)===(f[a]<0)||(f[i]<0)===(f[b]<0)||(f[i]<0)!==(f[c]<0))continue
     const l=f[i]<0?(f[i]>f[c]?i:c):(f[a]>f[b]?a:b)
     f[l]=Math.max(.06,-f[l]*.4);changed=true
    }
   }
  }
  if(!changed)break
 }
 // Surface nets. Each crossing gets a single shared quad, including across
 // material boundaries. A rolling two-slice index limits peak memory.
 const ids=new Int32Array(2*slice),points=[],faces=[]
 for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++){
  let o=slice*z+nx*y
  for(let x=0;x<nx-1;x++,o++){
   if(Math.abs(f[o])>pitch*2.6){
    const neg=f[o]<0
    if((f[o+1]<0)===neg&&(f[o+nx]<0)===neg&&(f[o+nx+1]<0)===neg&&
     (f[o+slice]<0)===neg&&(f[o+slice+1]<0)===neg&&(f[o+slice+nx]<0)===neg&&(f[o+slice+nx+1]<0)===neg)continue
   }
   const sign=f[o]<0
   let mask=0
   for(let k=1;k<8;k++)if((f[o+corner[k]]<0)!==sign)mask|=1<<k
   if(!mask)continue
   let ax=0,ay=0,az=0,count=0
   for(let k=0;k<8;k++)for(let axis=0;axis<3;axis++){
    const bit=1<<axis
    if(k&bit)continue
    const v=f[o+corner[k]],u=f[o+corner[k]+stride[axis]]
    if((v<0)===(u<0))continue
    const t=v/(v-u)
    ax+=axis===0?t:k&1
    ay+=axis===1?t:(k>>1)&1
    az+=axis===2?t:k>>2
    count++
   }
   const id=points.length/3,idx=o%(2*slice)
   ids[idx]=id
   // Points of two cells must never land on the wall between them, or the
   // sliver there has no meaningful normal.
   points.push(x0+(x+inside(ax/count))*pitch,y0+(y+inside(ay/count))*pitch,z0+(z+inside(az/count))*pitch)
   for(let k=0;k<3;k++)if(mask&(1<<(1<<k))){
    const j=stride[(k+1)%3],l=stride[(k+2)%3],m=2*slice
    const a=ids[(idx+m-j)%m],b=ids[(idx+m-j-l)%m],c=ids[(idx+m-l)%m]
    if(sign)faces.push(id,a,b,id,b,c)
    else faces.push(id,c,b,id,b,a)
   }
  }
 }
 // A transient slider draft uses the same zero surface without the
 // extra loops around folds, nail beds and traced palm lines.
 if(!refine)return {points,faces,grid:[nx,ny,nz],pitch}
 const out=refineFolds(model,points,faces,palmPatch)
 if(EXACT&&!model.smooth&&!model.obstacle)settle(model,points)
 return {points,faces:out,grid:[nx,ny,nz],pitch}
}
// The net's points lie a few hundredths of a millimeter off the surface, enough
// to show as facets under a low light. A hand that is baked once can afford to
// have every point put exactly where it belongs. The live hand cannot.
let EXACT=false
export function tuneExact(on){EXACT=on}
function settle(model,points){
 const {digits}=model,e=.04
 for(let i=0;i<points.length;i+=3){
  const near=digits.filter(b=>{const x=points[i]-b.base.x,y=points[i+1]-b.base.y,z=points[i+2]-b.base.z,t=x*b.forward.x+y*b.forward.y+z*b.forward.z;return t>b.root-7*b.R&&x*x+y*y+z*z<(45*b.R)**2})
  const at=(x,y,z)=>{let d=model.distance(x,y,z);for(const b of near)d=nailBed(b,x,y,z,d);return d}
  let moved=0
  for(let k=0;k<3;k++){
   const x=points[i],y=points[i+1],z=points[i+2],d=at(x,y,z)
   if(Math.abs(d)<.002||Math.abs(d)>.7)break
   const u=(at(x+e,y,z)-at(x-e,y,z))/(2*e),v=(at(x,y+e,z)-at(x,y-e,z))/(2*e),w=(at(x,y,z+e)-at(x,y,z-e))/(2*e),g=d/Math.max(.3,u*u+v*v+w*w),l=Math.abs(g)*Math.hypot(u,v,w)
   if((moved+=l)>.7)break
   points[i]-=g*u;points[i+1]-=g*v;points[i+2]-=g*w
  }
 }
}


// Bisect shared edges only near the nail margins and both sides of the joint folds.
// Project margins to the bed field, smooth the hinge patches in place.
// Both remain part of the same closed skin.
function refineFolds(model,points,faces,palmPatch){
 const n=points.length/3,mark=new Uint8Array(n)
 function proximity(b,x,y,z){
  const X=x-b.base.x,Y=y-b.base.y,Z=z-b.base.z
  const t=X*b.forward.x+Y*b.forward.y+Z*b.forward.z
  if(t<b.root-5.5*b.R||t>b.len+4.1*b.R)return 0
  const h=X*b.top.x+Y*b.top.y+Z*b.top.z
  if(h<b.depth-3.32*b.R||h>b.depth+2.2*b.R)return 0
  const w=Math.abs(X*b.lateral.x+Y*b.lateral.y+Z*b.lateral.z)
  const side=(w-b.width)/b.R,root=(t-b.root)/b.R
  return ramp(-5.5,-1.56,root)*(1-ramp(2.84,4.1,(t-b.len)/b.R))*
   (1-ramp(.88,2.03,side))*Math.max(ramp(-2.1,-1,side),1-ramp(3,5.2,root))*
   ramp(-3.32,-2.16,(h-b.depth)/b.R)
 }
 const {digits,obstacle}=model
 // A creature has no folds to refine, only the skin around its claws.
 const hinges=model.smooth?[]:digits.flatMap(b=>b.frames.slice(1).map((f,i)=>{
  const prev=b.frames[i],normal=f.back.clone().add(prev.back).normalize()
  const tang=f.dir.clone().add(prev.dir).normalize()
  return {p:f.a,normal,tang,R:b.R,distal:!b.d||i>0}
 }))
 function hingeWeight(b,x,y,z){
  const X=x-b.p.x,Y=y-b.p.y,Z=z-b.p.z
  const r=b.R,sq=(X*X+Y*Y+Z*Z)/(r*r)
  if(sq>188)return 0
  const {normal:h,tang:t}=b
  const along=(X*t.x+Y*t.y+Z*t.z)/r,high=(X*h.x+Y*h.y+Z*h.z)/r
  if(high<0)return ramp(3.2,6,-high)*(1-ramp(128,188,sq))*(1-ramp(3.6,5.9,Math.abs(along)))
  return ramp(2.8,5,high)*(1-ramp(127,188,sq))*
   (1-ramp(b.distal&&along>0?2:6,b.distal&&along>0?4.5:9,Math.abs(along)))
 }
 for(let i=0;i<n;i++){
  const j=i*3
  for(const b of digits)if(!(model.smooth&&b.bare)&&proximity(b,points[j],points[j+1],points[j+2])>0){mark[i]=1+b.d;break}
  if(mark[i])continue
  for(let k=0;k<hinges.length;k++){
   if(hingeWeight(hinges[k],points[j],points[j+1],points[j+2])>.02){mark[i]=6+k;break}
  }
  if(!mark[i]&&!model.smooth&&palmPatch?.(points[j],points[j+1],points[j+2]))mark[i]=255
 }
 const edges=new Map(),out=[],added=[]
 function split(i,j){
  if(!mark[i]||mark[i]!==mark[j])return -1
  const key=i<j?i*n+j:j*n+i
  let k=edges.get(key)
  if(k===undefined){
   k=points.length/3;edges.set(key,k);added.push(mark[i])
   for(let a=0;a<3;a++)points.push(.5*(points[3*i+a]+points[3*j+a]))
  }
  return k
 }
 for(let j=0;j<faces.length;j+=3){
  const a=faces[j],b=faces[j+1],c=faces[j+2]
  if(!(mark[a]|mark[b]|mark[c])){out.push(a,b,c);continue}
  // Only edges with two identical labels split, so there can be
  // zero, one or three midpoints in a face, never two.
  const u=split(a,b),v=split(b,c),w=split(c,a)
  if(u>=0&&v>=0)out.push(a,u,w,u,b,v,w,v,c,u,v,w)
  else if(u>=0)out.push(a,u,c,u,b,c)
  else if(v>=0)out.push(b,v,a,v,c,a)
  else if(w>=0)out.push(c,w,b,w,a,b)
  else out.push(a,b,c)
 }
 // Attenuate grid-scale kinks without flattening the arch. Each pass
 // follows only actual edges within each patch. The reverse step limits
 // shrinkage. Contacts and the unrefined hand stay pinned.
 const active=[],links=[],weights=new Float32Array(points.length/3)
 for(let i=0;i<points.length/3;i++){
  const id=i<n?mark[i]:added[i-n]
  if(!id||id===255)continue
  const j=3*i,x=points[j],y=points[j+1],z=points[j+2]
  if(id>5){
   const hinge=hinges[id-6]
   if(obstacle&&obstacle(x,y,z)<1.25*hinge.R)continue
   const w=hingeWeight(hinge,x,y,z)
   if(w>0){weights[i]=w;active.push(i)}
   continue
  }
  const b=digits[id-1],weight=proximity(b,x,y,z)
  if(!weight||obstacle&&obstacle(x,y,z)<1.25*b.R)continue
  const d=nailBed(b,x,y,z,model.distance(x,y,z))
  const step=Math.max(-.51*b.R,Math.min(.51*b.R,d))*weight*.83
  points[j]-=step*b.top.x;points[j+1]-=step*b.top.y;points[j+2]-=step*b.top.z
  weights[i]=weight;active.push(i)
 }
 const sum=new Float32Array(3*weights.length),counts=new Uint8Array(weights.length)
 for(let k=0;k<out.length;k++){
  const i=out[k]
  if(weights[i]){
   links.push(3*i,3*out[k%3===2?k-2:k+1])
   counts[i]++
  }
 }
 for(const strength of [.61,-.34,.61,-.34,.61,-.34]){
  for(let k=0;k<links.length;k+=2){
   const i=links[k],j=links[k+1]
   for(let a=0;a<3;a++)sum[i+a]+=points[j+a]-points[i+a]
  }
  for(const i of active){
   const gain=strength*weights[i]/counts[i]
   for(let j=3*i;j<3*i+3;j++){
    points[j]+=gain*sum[j];sum[j]=0
   }
  }
 }
 if(model.smooth){
  // Put the refined skin back on the field, so no seam shows around it.
  const at=(b,x,y,z)=>nailBed(b,x,y,z,model.distance(x,y,z)),e=.05
  for(let i=0;i<points.length/3;i++){
   const id=i<n?mark[i]:added[i-n]
   if(!id)continue
   const b=digits[id-1],j=3*i
   for(let k=0;k<3;k++){
    const x=points[j],y=points[j+1],z=points[j+2],d=at(b,x,y,z)
    if(Math.abs(d)<.008||Math.abs(d)>1.5)break
    const u=(at(b,x+e,y,z)-d)/e,v=(at(b,x,y+e,z)-d)/e,w=(at(b,x,y,z+e)-d)/e,s=d/Math.max(.25,u*u+v*v+w*w)
    points[j]-=s*u;points[j+1]-=s*v;points[j+2]-=s*w
   }
  }
 }
 return out
}
