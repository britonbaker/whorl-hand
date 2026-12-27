import {bindBulk} from './bulk.js'
import {address,coat} from './continuum.js'
import {bindMotion,linkSheets} from './recovery.js'
import {sheetAt} from './membrane.js'
import {extensor,bindSheets,dorsalSheet,knuckles,handBack,extensorTracks,veinRelief} from './dorsum.js'
import {bindStrata} from './strata.js'
import {padShape,chartAt} from './ridges.js'
import {crown,longitudinal,quick,nailBed,nailField,transverse,thickness} from './plate.js'
import {clawPoint} from './creature.js'
import * as T from 'three'
import {contour,unit,ramp} from './volume.js'
import {handGroups} from './fade.js'
const V=()=>new T.Vector3()
const bell=(x,w)=>Math.exp(-(x*x)/(w*w))
const dot=(x,y,z,u)=>x*u.x+y*u.y+z*u.z

// Find the first exposed point on each growth path, in the same field
// used to cut the skin mesh. Trace the two flanks separately so a buried
// side cannot be mistaken for a very long proximal fold.
export function nailSeam(b,model){
 const {R,base,top,forward,lateral}=b
 const p=V()
 function exposed(u,v){
  const t=longitudinal(b,u,v)
  p.copy(base).addScaledVector(forward,t).addScaledVector(lateral,transverse(b,u,t)).addScaledVector(top,crown(b,u,v))
  return nailBed(b,p.x,p.y,p.z,model.distance(p.x,p.y,p.z))>=0
 }
 function boundary(lo,hi,test){
  for(let i=0;i<9;i++){
   const mid=(lo+hi)*.5
   if(test(mid))hi=mid;else lo=mid
  }
  return (lo+hi)*.5
 }
 const roots=[],left=[],right=[]
 return function sample(i,j,u,v){
  if(roots[i]===undefined){
   const a=Math.min(.85,Math.max(-.85,u))
   const span=(longitudinal(b,a,1)-longitudinal(b,a,0))/R
   // Fixed units keep the seal in place when the distal edge is trimmed.
   roots[i]=boundary(0,Math.min(3.24,span*.44),s=>exposed(a,s/span))
  }
  const side=u<0?left:right
  if(side[j]===undefined){
   const section=Math.max(.3,v)
   side[j]=boundary(1,.79,w=>exposed(u<0?-w:w,section))
  }
  const t=longitudinal(b,u,v)
  const half=(transverse(b,1,t)-transverse(b,-1,t))/R
  return [roots[i],half*(side[j]-Math.abs(u))]
 }
}


// A nail is an independent solid. The two faces are the analytic roots of
// an arched shell between the radial sidewalls and rounded end planes.
const cols=46,rows=42,plateCount=(cols+1)*(rows+1)
function nail(digit,points,faces,write,model,fit){
 const seam=nailSeam(digit,model)
 const {R,top,lateral,forward,base,width,root,free,depth}=digit
 const stride=cols+1,N=plateCount,first=points.length/3
 const p=V()
 for(let layer=0;layer<2;layer++)for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
  const u=.28*(i/cols*2-1)-.72*Math.cos(Math.PI*i/cols)
  const v=.44*j/rows+.28*(1-Math.cos(Math.PI*j/rows))
  const t=longitudinal(digit,u,v)
  const x=transverse(digit,u,t)
  const z=crown(digit,u,v)-layer*thickness(digit,v,u)
  p.copy(base).addScaledVector(lateral,x).addScaledVector(forward,t).addScaledVector(top,z)
  points.push(p.x,p.y,p.z)
  const n=points.length/3-1
  write(n,digit,p,(u+1)/2,v,layer)
  // The plate has no joint folds. Its fit channels carry the cuticle chart.
  if(layer)fit.copyWithin(3*n,3*(n-N),3*(n-N)+2)
  else fit.set(seam(i,j,u,v),3*n)
  if(i&&j){
   const a=n-stride-1,b=n-stride,c=n-1
   if(layer)faces.push(a,b,n,a,n,c)
   else faces.push(a,n,b,a,c,n)
  }
 }
 function edge(a,b){faces.push(a,b,b+N,a,b+N,a+N)}
 for(let i=0;i<cols;i++){
  const a=first+i,b=first+N-1-i
  edge(a,a+1);edge(b,b-1)
 }
 for(let j=0;j<rows;j++){
  const a=first+j*stride,b=a+cols
  edge(a+stride,a);edge(b,b+stride)
 }
}

// A claw is one closed tube of rings from its buried root to its point.
const rings=44,around=40,clawCount=rings*around+2
function claw(digit,points,faces,write,fit){
 const {top,lateral,forward,base,claw:c}=digit,first=points.length/3,p=V()
 const put=(s,a,u)=>{
  const [x,t,z]=clawPoint(digit,s,a)
  p.copy(base).addScaledVector(lateral,x).addScaledVector(forward,t).addScaledVector(top,z)
  points.push(p.x,p.y,p.z)
  const n=points.length/3-1
  // v is 0 where the claw leaves the skin and 1 at its point.
  write(n,digit,p,u,Math.max(0,(s-c.s0*.9)/(1-c.s0*.9)),0)
  fit[3*n]=9;fit[3*n+1]=9
 }
 for(let j=0;j<rings;j++){
  const s=.5-.5*Math.cos(Math.PI*(j+.02)/(rings-.6))
  for(let i=0;i<around;i++)put(s,2*Math.PI*i/around,i/around)
 }
 put(0,0,.5);put(1,0,.5)
 const N=first+rings*around
 for(let i=0;i<around;i++){
  const k=(i+1)%around
  for(let j=0;j+1<rings;j++){
   const a=first+j*around+i,b=first+j*around+k,c=a+around,d=b+around
   faces.push(a,b,c,b,d,c)
  }
  faces.push(first+k,first+i,N,first+(rings-1)*around+i,first+(rings-1)*around+k,N+1)
 }
}

function angles(n){
 const dirs=n.slice(1).map((v,i)=>v.clone().sub(n[i]))
 const mid=dirs.at(-1).angleTo(dirs.at(-2))
 return [dirs.length>2?unit(dirs[0].angleTo(dirs[1])/1.24):.26,unit(mid/.96)]
}

// Material coordinates are evaluated on the contour. Triangle IDs are never
// carried from one shape to the next, even if the vertex counts coincide.
export function surface(field,map,pitch=1.04,previous){
 const {model,profile,scale,wrist,cross,long,up,digits,grip,flat=0}=field
 // lines: how much of the palm's lines is cut into the skin itself. A host that
 // draws its own lines wants 0, or every line shows twice. swell: how much is
 // left of the palm's cushions when the thumb is out and the palm is stretched.
 const lines=profile.palmLines??1,swell=1-.8*flat
 const half=digits[2].nodes[0].clone().sub(wrist)
 const palmY=half.clone().addScaledVector(cross,-half.dot(cross)).normalize()
 const palmZ=cross.clone().cross(palmY).normalize()
 // Resolve the palm at half pitch, using a fixed material region.
 // Editing, adding or removing a trace leaves vertex correspondence intact.
 const palmPatch=(x,y,z)=>{
  const u=x-wrist.x,v=y-wrist.y,w=z-wrist.z
  const h=dot(u,v,w,palmY)/(scale*profile.palm)
  const t=dot(u,v,w,palmZ)/(scale*profile.depth)
  return h>3&&h<84&&t>4&&t<32&&Math.abs(dot(u,v,w,cross))<44*scale*profile.width
 }
 const {points,faces,grid}=contour(model,pitch*scale,pitch<1.3?palmPatch:null)
 const relief=(u,v)=>{
  const x=Math.floor(u),y=Math.floor(v),i=y*512+x,du=u-x,dv=v-y
  return ((1-dv)*((1-du)*map[i]+du*map[i+1])+dv*((1-du)*map[i+512]+du*map[i+513]))/255
 }
 const skin=faces.length,skinCount=points.length/3
 const nailed=digits.filter(b=>!b.bare)
 const count=skinCount+nailed.reduce((n,b)=>n+(b.claw?clawCount:2*plateCount),0)
 const attrs=new Float32Array(count*16),rest=new Float32Array(count*8)
 const bend=new Float32Array(count),fit=new Float32Array(3*count),web=new Float32Array(count)
 const occlusion=new Float32Array(count).fill(.972),height=new Float32Array(count)
 const stretch=new Float32Array(skinCount)
 const charts=digits.map(d=>padShape(d,profile))
 const flex=digits.map(d=>angles(d.nodes))
 // An inner fold lies on the plane bisecting two phalanges. Sampling
 // whichever shaft is closer jumps several mm when the crease closes.
 const planes=digits.map(({frames,d,R})=>frames.slice(1).map((f,i)=>{
  const prev=frames[i],n=f.dir.clone().add(prev.dir).normalize()
  const side=f.side.clone().add(prev.side).normalize()
  const back=n.clone().cross(side).normalize()
  const sheet=bindSheets(extensor(prev,f,d,!d||i>0,R,profile.anatomy))
  return {origin:f.a,n,side,back,sheet,center:d&&i===0?62:113,
   slope:(d&&i===0?51:31)/f.length}
 }))
 const q=V()
 const heads=knuckles(field,palmY,palmZ)
 const sheets=[...heads.map(h=>h.sheet),...planes.flat().map(p=>p.sheet)]
 const lag=linkSheets(previous,field,sheets)?new Float32Array(skinCount):null
 const guard=grip?new Float32Array(skinCount):null
 const uvw=new Float32Array(count*4)
 const plates=(i,{d,top},p,u,v,layer)=>{
  const j=16*i
  attrs[j+1]=-125-29*v;attrs[j+2]=11;attrs[j+3]=1
  // Growth distance stays fixed on the plate as the tip is trimmed.
  const b=digits[d],a=2*u-1
  attrs[j+10]=b.claw?6:(longitudinal(b,a,1)-longitudinal(b,a,0))/b.R
  attrs[j+8]=u;attrs[j+9]=v;attrs[j+11]=d;attrs[j+12]=layer;attrs[j+13]=b.claw?.98:quick(digits[d],2*u-1);attrs[j+14]=-76;attrs[j+15]=1
  rest[8*i]=p.x;rest[8*i+1]=p.y;rest[8*i+2]=p.z
  bend[i]=flex[d][1];web[i]=45
 }
 for(const digit of nailed)digit.claw?claw(digit,points,faces,plates,fit):nail(digit,points,faces,plates,model,fit)
 const spacing=.57,anatomy=profile.anatomy
 // Capture the raised vessel on the same material plane as its relief.
 // Only the more exposed vessels need extra colour in a posed Whorl skin.
 const vessels=anatomy.veins>.42&&!profile.creature?new Float32Array(skinCount):null
 for(let i=0;i<skinCount;i++){
  const j=16*i,k=8*i,p=i*3
  const X=points[p],Y=points[p+1],Z=points[p+2]
  const dx=X-wrist.x,dy=Y-wrist.y,dz=Z-wrist.z
  const U=dot(dx,dy,dz,cross)/(scale*profile.width)
  const H=dot(dx,dy,dz,palmY)/(scale*profile.palm)
  const A=-dot(dx,dy,dz,long)/scale
  const W=dot(dx,dy,dz,A>0?up:palmZ)/(scale*profile.depth)
  let best=Infinity,station=0,d=-1,x=0,z=0,root=0,link=null
  if(H>12)for(const digit of digits){
   if(digit.missing)continue
   const id=digit.d,B=digit.frames,g=digit.R
   const rx=X-digit.nodes[0].x,ry=Y-digit.nodes[0].y,rz=Z-digit.nodes[0].z
   for(let l=0;l<B.length;l++){
    const {a,dir,length,side,back}=B[l]
    const ax=X-a.x,ay=Y-a.y,az=Z-a.z
    const t=dot(ax,ay,az,dir),r=Math.min(length,Math.max(0,t))
    const sq=ax*ax+ay*ay+az*az+r*(r-2*t)
    const score=sq/(g*g)
    if(score>=best||score>17**2)continue
    best=score;d=id;link=B[l]
    root=dot(rx,ry,rz,B[0].dir)/g
    const k=l+(id?0:1)
    const lo=k===0?0:k===1?(id?62:86):113
    const hi=k===0?62:k===1?113:144
    station=lo+(hi-lo)*(l===0&&t<0?t:l===B.length-1&&t>length?t:r)/length
    x=dot(ax,ay,az,side)/g*1.56
    z=dot(ax,ay,az,back)/g*1.56
   }
  }
  // Keep the distal shaft chart before unrolling the joint. A crease
  // follows the bisector, but pigment on the pad follows the distal link.
  // Skin pressed flat by a neighbour is addressed from where it would lie
  // unpressed, so its texture stays put under contact.
  let px=0,py=0,pz=0
  const field=d>=0&&digits[d].free0
  if(field){
   const f0=field(X,Y,Z)
   if(f0<-.1){
    const {side,back}=link,q=Math.hypot(x,z)||1,vx=(side.x*x+back.x*z)/q,vy=(side.y*x+back.y*z)/q,vz=(side.z*x+back.z*z)/q
    let t=0,v=f0
    for(let n=0;n<4&&v<-.02;n++){
     const slope=(field(X+vx*(t+.3),Y+vy*(t+.3),Z+vz*(t+.3))-v)/.3
     if(slope<.2)break
     t=Math.min(7,t-v/slope);v=field(X+vx*t,Y+vy*t,Z+vz*t)
    }
    t*=ramp(.1,.35,-f0)
    px=vx*t;py=vy*t;pz=vz*t
    x+=x/q*t*1.56/digits[d].R;z+=z/q*t*1.56/digits[d].R
   }
  }
  const shaftS=station,shaftX=x,shaftZ=z
  if(d>=0){
   const r=digits[d].R
   for(const {origin,n,side,back,center,slope} of planes[d]){
    const dx=X+px-origin.x,dy=Y+py-origin.y,dz=Z+pz-origin.z
    const distance=dot(dx,dy,dz,n)
    const influence=(1-ramp(4,10,Math.abs(distance)/r))*(1-ramp(12,17,Math.sqrt(dx*dx+dy*dy+dz*dz)/r))
    if(!influence)continue
    station+=(center+distance*slope-station)*influence
    x+=(dot(dx,dy,dz,side)*1.56/r-x)*influence
    z+=(dot(dx,dy,dz,back)*1.56/r-z)*influence
   }
  }
  const weight=d<0?0:ramp(-7,8,root)*(1-ramp(12.5,17,Math.sqrt(best)))
  const mask=1-weight
  const s=station
  const finger=d>=0&&weight>.42
  const dorsal=ramp(0,9,z)
  const tip=ramp(65,86,s)
  const inner=ramp(0,-8,z)
  attrs[j]=x*weight;attrs[j+1]=-s*weight;attrs[j+2]=z*weight;attrs[j+3]=weight
  attrs[j+4]=U*mask/spacing;attrs[j+5]=-H*mask/spacing;attrs[j+6]=-W*mask/spacing
  attrs[j+7]=mask*ramp(2,13,W)
  if(finger)chartAt(attrs,j+8,charts[d],x,z,s,weight*tip)
  attrs[j+11]=finger?d:-1
  attrs[j+14]=Math.max(-91,A)
  web[i]=d===0?root:-40
  rest[k]=X;rest[k+1]=Y;rest[k+2]=Z
  rest[k+3]=mask*ramp(4,12,-W)*(.26*bell(U+13-4*Math.sin(H*.058),1.6)+.32*bell(U-10+5*Math.sin(H*.04),1.8))
  if(finger&&s>109&&dorsal>0){
   const b=digits[d],gap=nailField(b,X,Y,Z)/b.R
   const along=dot(X-b.end.x,Y-b.end.y,Z-b.end.z,b.forward)/b.R
   const surround=weight*dorsal*(1-ramp(.95,3.08,along))
   attrs[j+12]=surround*bell(Math.max(0,gap),1.93)
   // Preserve the sign through interpolation. The zero of the plate
   // field at the skin is the visible line between both materials.
   rest[k+6]=unit(.5-gap*.89)*surround
  }
  const fixed=ramp(116,124,shaftS)
  address(U,H,W,d,x+(shaftX-x)*fixed,z+(shaftZ-z)*fixed,s+(shaftS-s)*fixed,weight,uvw,i)
  uvw[4*i+3]=rest[k+3]
  rest[k+7]=weight*inner*ramp(106,140,s)
  let shift=0
  if(finger){
   const active=flex[d],angle=active[0]+(active[1]-active[0])*ramp(76,102,s)
   bend[i]=angle
   const n=s>89?2:s>43?1:0
   const hit=n?profile.joints?.[2*d+n-1]:null,trust=hit?unit(hit[2]*profile.traceMix):0
   const joint=planes[d][n-(d?1:2)]
   if(inner>0){
    // Unroll the inner hinge around its accepted scan attachment.
    // A photo can move the tether or change its slope. It never supplies
    // an image of the crease or the height of either fold bank.
    const sheet=joint?.sheet??(d?heads[d-1].sheet:planes[0][0].sheet)
    const slope=(hit?.[1]||0)*trust
    const off=(hit?.[0]||0)*trust+.36*Math.sin(.32*x+1.9*d)
    const behind=joint&&digits[d].folds?digits[d].folds[d?2-n:0]*joint.slope:0,fold=(n===2?113.3:n===1?62.3:25.2)-behind
    const origin=fold+.007*x*x+(d-2)*.055*x+off+x*slope
    const length=joint?joint.slope*digits[d].R:1.56
    const u=(s-origin)/length
    const support=weight*inner*(1-ramp(7.75,13.1,Math.abs(x)))*(1-ramp(5.1,8.2,Math.abs(u)))
    if(support>0){
     const m=sheetAt(sheet.inner,x/1.56,u)
     stretch[i]=m.strain*support
     shift+=m.height*support*profile.foldDepth
     if(lag)lag[i]+=m.lag*support*profile.foldDepth
     attrs[j+13]=unit(m.cavity*support*profile.foldDepth)
     fit[3*i]=m.dist;fit[3*i+1]=m.cavity*support;fit[3*i+2]=trust
    }
   }
   if(joint&&z>1.1){
    const {origin,n:axis,side,back,sheet}=joint
    const dx=X-origin.x,dy=Y-origin.y,dz=Z-origin.z,r=digits[d].R
    const t=dot(dx,dy,dz,axis)/r,h=dot(dx,dy,dz,back)/r
    const lateral=dot(dx,dy,dz,side)*1.56/r
    const field=weight*dorsal*ramp(.65,4.35,h)*(1-ramp(13.2,17.8,Math.abs(t)))
    const limit=n===2?ramp(89,99,s)*(1-ramp(115,119,s)):ramp(43,49,s)*(1-ramp(81,89,s))
    if(field>0){
     const outer=dorsalSheet(sheet,t,h,lateral,field*limit,profile.foldDepth,fit,i)
     stretch[i]=outer.strain
     shift+=outer.height
     if(lag)lag[i]+=outer.lag
     attrs[j+13]+=outer.shade
     rest[k+5]=outer.area
    }
   }
  }else{
   const n=Math.max(1,Math.min(4,Math.round((U+37)/20)+1))
   bend[i]=flex[n][0]*bell(H-79,18)
   if(W>0&&H>0){
    const u=(50+U)*5.12,v=(10+H)*5.12
    if(u>10&&u<501&&v<501){
     const core=relief(u,v)
     // Local compression raises the banks as the valley deepens. The
     // shallow outer ring spreads load into neighbouring material.
     const load=bend[i],r=2.4*Math.sqrt(anatomy.dermis)/(1+.13*load)
     const trough=(core*3+relief(u-r,v)+relief(u+r,v)+relief(u,v-r)+relief(u,v+r))/7
     const width=Math.min(9,r*2.8)
     const bank=.25*(relief(u-width,v)+relief(u+width,v)+relief(u,v-width)+relief(u,v+width))
     const strength=attrs[j+7]*profile.foldDepth*lines
     attrs[j+13]=unit((.73*trough+.27*core)*strength)
     shift+=(bank*(.36+.13*load)-trough)*(.51+.42*load)*Math.sqrt(anatomy.dermis/anatomy.tension)*strength
    }
   }
   if(W>0){
    const arch=bell(H-59,24)*bell(U-4,16)
    const cushion=bell(H-39,24)*bell(U+23,13)+.58*bell(H-35,19)*bell(U-25,13)
    shift+=attrs[j+7]*swell*(cushion*(.58+.67*(anatomy.fat-1))-.42*arch)
   }
   if(W<0){
    const back=ramp(2,11,-W),path=anatomy.veins?veinRelief(U,H):0
    const exposed=ramp(.42,1.32,anatomy.veins)
    const vessel=path*(1-exposed*(1-ramp(-54,-28,H)))
    if(vessels)vessels[i]=back*exposed*vessel
    shift+=back*(extensorTracks(heads,U,H,anatomy.tendons*(1.45-.45*(anatomy.stylize??0)))+rest[k+3]*.67*heads[0].veil+anatomy.veins*vessel)
   }
  }
  if(H>36&&H<126&&W<5&&(!finger||s<39&&z>1.1)){
   const gate=(1-ramp(0,5,W))*(finger?ramp(1.1,4,z)*(1-ramp(30,39,s)):1)
   shift+=handBack(heads,X,Y,Z,gate,profile.foldDepth,fit,3*i,rest,k,attrs,j,stretch,i,lag)
  }
  if(guard)guard[i]=ramp(.8,5,model.obstacle(X,Y,Z))
  // Human folds, tendons and pads do not belong on a creature.
  if(profile.creature){height[i]=stretch[i]=0;if(lag)lag[i]=0}
  else{
   const detail=1-(anatomy.film??0)
   height[i]=shift*scale*(guard?guard[i]:1)*detail
   // Rounded hands keep just the broader part of an exposed vessel.
   if(vessels&&detail!==1)height[i]+=.47*(1-detail)*vessels[i]*scale*(guard?guard[i]:1)
   if(detail!==1){stretch[i]*=detail;if(lag)lag[i]*=detail}
  }
 }
 const g=new T.BufferGeometry(),inter=new T.InterleavedBuffer(attrs,16),bind=new T.InterleavedBuffer(rest,8)
 for(const [key,offset] of [['digit',0],['palm',4],['chart',8],['finish',12]])g.setAttribute(key,new T.InterleavedBufferAttribute(inter,4,offset))
 g.setAttribute('uv',new T.InterleavedBufferAttribute(inter,2,8))
 g.setAttribute('skinRestUV',new T.BufferAttribute(uvw,4))
 g.setAttribute('skinRest',new T.InterleavedBufferAttribute(bind,4,0))
 g.setAttribute('skinMasks',new T.InterleavedBufferAttribute(bind,4,4))
 for(const [key,arr,n] of [['position',new Float32Array(points),3],['web',web,1],['load',new Float32Array(count),1],['flow',new Float32Array(count*4),4],['occlusion',occlusion,1],['flexion',bend,1],['jointFit',fit,3]])
  g.setAttribute(key,new T.BufferAttribute(arr,n))
 handGroups(g,count>=65535?new Uint32Array(faces):new Uint16Array(faces),skin)
 g.computeVertexNormals()
 const {position,normal}=g.attributes
 for(let i=0;i<skinCount;i++)if(height[i]){
  q.fromBufferAttribute(normal,i).multiplyScalar(height[i])
  position.setXYZ(i,position.getX(i)+q.x,position.getY(i)+q.y,position.getZ(i)+q.z)
 }
 // Relax only the outer sheet interior after transfer to the irregular contour.
 // Reverse the low-frequency part of each pass to limit shrinkage. Pin
 // contacts, the patch boundary and the nail margin.
 const affected=[],links=[],sums=new Float32Array(skinCount*3)
 const factors=new Float32Array(skinCount),degree=new Uint8Array(skinCount)
 for(let i=0;i<skinCount;i++){
  const w=profile.creature?0:(1-(anatomy.film??0))*ramp(.025,.3,rest[i*8+5])
  if(!w)continue
  if(grip&&model.obstacle(points[3*i],points[3*i+1],points[3*i+2])<5*scale)continue
  affected.push(i);factors[i]=w
 }
 for(let k=0;k<skin;k++){
  const i=faces[k]
  if(factors[i]){links.push(3*i,3*faces[k%3===2?k-2:k+1]);degree[i]++}
 }
 const v=position.array
 for(const smoothing of [.58,-.31,.58,-.31]){
  for(let k=0;k<links.length;k+=2){
   const i=links[k],j=links[k+1]
   for(let a=0;a<3;a++)sums[i+a]+=v[j+a]-v[i+a]
  }
  for(const i of affected){
   const gain=factors[i]*smoothing/degree[i]
   for(let j=i*3;j<i*3+3;j++){v[j]+=sums[j]*gain;sums[j]=0}
  }
 }
 g.userData.chains=field.chains
 g.userData.field={grid,pitch:pitch*scale,skinCount,skin,scale,widths:digits.map(d=>d.R),pads:profile.anatomy?.pads??1,parts:model.parts.length}
 if(vessels)g.userData.field.vessels=vessels
 const regions=coat(g,field,stretch,lag,guard)
 g.computeVertexNormals();g.computeBoundingSphere();g.computeBoundingBox()
 bindStrata(g,field,stretch,regions)
 bindBulk(g,field,guard,lag,regions.graph)
 g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere()
 bindMotion(g,field,sheets,lag,previous)
 return g
}

