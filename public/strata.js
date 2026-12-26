import {Vector3,BufferAttribute} from 'three'
import {boneDistance} from './bone-field.js'
import {ramp,unit} from './volume.js'

// A column is measured inward along a surface normal. Store the elastic
// rest depth of three different layers at each material point in mm.
// The remaining volume below the cushion is the deep supporting tissue.
export function depths(a,side,gap,tip,scale,tension=0,strain=0,bed=0){
 const contrast=a.regional??1
 side=unit(.4+contrast*(side-.4));tip*=contrast;bed*=contrast
 const e=(.115+.28*side+.092*tip)*a.epidermis
 const d=(1.02+.32*side+.18*tip+.65*bed)*a.dermis
 const available=Math.max(.28,gap)
 const bulk=(1.56+2.1*side+1.21*tip+2.18*bed)*a.fat*scale
 // With approximately constant volume, tangential stretch thins a sheet.
 // The broad tensile response and the local residual strain after
 // buckling both affect layer depth. Never consume the bone clearance.
 const stretch=(1+.23*tension)*Math.max(.81,Math.min(1.25,1+strain))
 const fit=Math.min(1/stretch,.84*available/(e+d))
 return [e*fit,d*fit,Math.min(available-(e+d)*fit,bulk)*(.99-.12*tension)]
}
export function bindStrata(g,field,stretch,{side,tip,ease,bulk,strain}){
 const seconds=new Float32Array(ease.length)
 const {skinCount}=g.userData.field,{profile,scale,chains}=field
 const {position,digit,chart,skinMasks,jointFit}=g.attributes
 const rest=new Float32Array(4*position.count),p=new Vector3()
 for(let i=0;i<skinCount;i++){
  const j=i*4,id=chart.getW(i),w=digit.getW(i)
  const ventral=side[i]
  const tension=unit(jointFit.getZ(i)*(skinMasks.getY(i)+.84*skinMasks.getX(i)))
  let gap=(5+4*ventral)*scale
  if(id>=0){
   p.fromBufferAttribute(position,i)
   const depth=boneDistance(chains[id],p)
   gap+=(depth-gap)*ramp(.4,.95,w)
  }
  const [e,d,f]=depths(profile.anatomy,ventral,gap,tip[i],scale,tension,stretch[i],bulk[i])
  seconds[i]=(.079+.074*ease[i]+.014*(e+d+f))*profile.anatomy.recovery/Math.sqrt(profile.anatomy.tension)
  rest[j]=e;rest[j+1]=d;rest[j+2]=f
 }
 // Store regional coefficients outside the render attributes.
 // W stores normalized transmitted pressure. Preserve the unloaded state
 // across any number of presses without accumulating displacement.
 g.setAttribute('strata',new BufferAttribute(rest.slice(),4))
 g.userData.tissue={rest,seconds,ease,strain,stiffness:profile.anatomy.tension}
}

export function resetStrata(g){
 const current=g.attributes.strata
 current.array.set(g.userData.tissue.rest)
 current.needsUpdate=true
}

// The layers act in series under a common compressive stress. The tangent
// modulus of each rises as its compression approaches a limiting fraction.
// Solve depth = sum(thickness_i * strain_i) with a bounded scalar solve.
// These relative stiffnesses are material controls, not clinical constants.
export function compress(rest,k,indentation,stiffness,out){
 const E=rest[k],D=rest[k+1],F=rest[k+2]
 if(!E||indentation<=0){
  out[k]=E;out[k+1]=D;out[k+2]=F;out[k+3]=0
  return 0
 }
 const e=.16*E,d=.37*D,f=.72*F,goal=Math.min(indentation,.965*(e+d+f))
 const ke=3.25*stiffness,kd=1.28*stiffness,kf=.245
 let lo=0,hi=64
 for(let step=0;step<19;step++){
  const p=(lo+hi)*.5
  if(p*(e/(ke+p)+d/(kd+p)+f/(kf+p))>goal)hi=p
  else lo=p
 }
 const P=(lo+hi)*.5
 out[k]=E-e*P/(ke+P)
 out[k+1]=D-d*P/(kd+P)
 out[k+2]=F-f*P/(kf+P)
 out[k+3]=unit(P/(P+.113))
 return P
}

// A thin dermal membrane exchanges load only across actual surface
// edges. Folds, opposed fingers and a nail cannot transmit across a gap.
export function membrane(g,rows){
 const {rest,stiffness}=g.userData.tissue,local=new Int32Array(g.attributes.position.count).fill(-1)
 const idx=g.index.array,n=rows.length,edges=[],a=new Float32Array(n),b=a.slice(),source=a.slice(),totals=a.slice()
 for(let j=0;j<n;j++){
  const e=rows[j],k=e.i*4
  if(!rest[k])continue
  local[e.i]=j
  e.compliance=(.91+.58*g.userData.tissue.ease[e.i])*rest[k+2]/(.36+rest[k+1]*stiffness)+.08
 }
 const p=g.attributes.position.array
 for(let j=0;j<idx.length;j++){
  const u=idx[j],i=local[u]
  if(i<0)continue
  const v=idx[j%3===2?j-2:j+1],l=local[v]
  if(l<0)continue
  const A=u*3,B=v*3
  const r2=(p[A]-p[B])**2+(p[A+1]-p[B+1])**2+(p[A+2]-p[B+2])**2
  const weight=.20*stiffness*(rest[4*u+1]+rest[4*v+1])/(.45+r2)
  edges.push(i,l,weight);totals[i]+=weight
 }
 return ()=>{
  const skin=g.attributes.strata
  for(let j=0;j<n;j++){
   const e=rows[j]
   source[j]=a[j]=e.rise*Math.max(.08,-e.cos)
  }
  // Jacobi iterations for the supported membrane. Hard surface contact
  // stays on the glass. The lower interfaces take the smoothed load.
  for(let nIter=0;nIter<5;nIter++){
   b.set(source)
   for(let k=0;k<edges.length;k+=3)b[edges[k]]+=a[edges[k+1]]*edges[k+2]
   for(let j=0;j<n;j++)a[j]=b[j]/(1+totals[j])
  }
  let force=0,peak=0
  for(let j=0;j<n;j++){
   const e=rows[j],k=e.i*4
   const P=compress(rest,k,.68*source[j]+.32*a[j],stiffness,skin.array)
   e.pressure=skin.array[k+3]
   force+=P*e.weight;peak=Math.max(peak,P)
   e.mobility=e.compliance?Math.min(1.55,.32+.38*e.compliance)*(.9+.67*e.pressure):0
  }
  skin.needsUpdate=true
  return {force,peak}
 }
}
export function sampleLayers(g,index){
 if(!Number.isInteger(index)||index<0||index>=g.userData.field.skinCount)throw RangeError('Supply a skin vertex')
 const {strata,position,normal}=g.attributes,k=index*4,A=strata.array
 const p=new Vector3().fromBufferAttribute(position,index),n=new Vector3().fromBufferAttribute(normal,index)
 const boundaries=[p.toArray()]
 for(let j=0;j<3;j++)boundaries.push(p.addScaledVector(n,-A[k+j]).toArray())
 const {seconds,ease,strain}=g.userData.tissue
 return {mobility:ease[index],recoverySeconds:seconds[index],strain:strain[index],rest:Array.from(g.userData.tissue.rest.subarray(k,k+3)),thickness:Array.from(A.subarray(k,k+3)),pressure:A[k+3],boundaries}
}

