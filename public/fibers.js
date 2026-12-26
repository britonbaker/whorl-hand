import * as T from 'three'

// Stratified point samples in the same hand-fixed atlas as skin pigment.
// Remeshing only changes the triangle and barycentric embedding of a root.
const cache=new WeakMap()
const sat=x=>Math.min(1,Math.max(0,x))
const step=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)}
export function follicles(g,side){
 const src=g.attributes.finish.data.array,r=g.attributes.skinRestUV
 let variants=cache.get(src)
 if(!variants){variants=new Map();cache.set(src,variants)}
 if(variants.has(side))return variants.get(side)
 const sideSeed=side==='left'?725311:875123
 const f=g.index.array,roots=[],seen=new Set()
 for(let j=0;j<g.userData.field.skin;j+=3){
  const i=f[j],k=f[j+1],l=f[j+2],x=i*16,y=k*16,z=l*16
  const d=src[x+11],arm=d<0
  if(d!==src[y+11]||d!==src[z+11]||src[x+15]+src[y+15]+src[z+15])continue
  const facing=arm?6:2
  if(Math.max(src[x+facing],src[y+facing],src[z+facing])<3)continue
  const ax=r.getX(i),ay=r.getY(i),bx=r.getX(k),by=r.getY(k),cx=r.getX(l),cy=r.getY(l)
  const ux=bx-ax,uy=by-ay,vx=cx-ax,vy=cy-ay,det=ux*vy-vx*uy
  if(Math.abs(det)<.0001||Math.max(Math.abs(ux),Math.abs(uy),Math.abs(vx),Math.abs(vy))>6)continue
  const cell=arm?1.75:3
  const X=Math.floor(Math.max(ax,bx,cx)/cell),Y=Math.floor(Math.max(ay,by,cy)/cell)
  for(let m=Math.floor(Math.min(ax,bx,cx)/cell);m<=X;m++)for(let n=Math.floor(Math.min(ay,by,cy)/cell);n<=Y;n++){
   const key=(d+1)*1048576+(n+512)*1024+m+512
   if(seen.has(key))continue
   let seed=key^sideSeed
   seed=Math.imul(seed^(seed>>>16),0x7feb352d)
   seed=Math.imul(seed^(seed>>>15),0x846ca68b)
   seed^=seed>>>16
   const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
   const U=(m+rand())*cell,H=(n+rand())*cell
   const b=((U-ax)*vy-(H-ay)*vx)/det,c=(ux*(H-ay)-uy*(U-ax))/det,a=1-b-c
   if(Math.min(a,b,c)<0)continue
   const sample=t=>src[x+t]*a+src[y+t]*b+src[z+t]*c
   const station=sample(14),prox=step(-16,44,station),s=-sample(1)
   const back=step(arm?3:4,arm?17:11,sample(facing))
   const coverage=arm?(.118+.15*prox)*step(-92,-57,station):
    .066*step(12,26,s)*step(94,46,s)*step(8,18,Math.abs(s-62))
   if(station>133||rand()>=coverage*back*cell*cell)continue
   const pick=rand(),down=rand()<.39
   const angle=.39*Math.sin(H*.074+U*.048)+.14*Math.sin(U*.37-H*.105)-.014*U+(rand()-.5)*1.4
   const dx=Math.sin(angle),dy=Math.cos(angle)
   const h=(dx*vy-dy*vx)/det,t=(ux*dy-uy*dx)/det
   const len=(arm?3.65+prox*5.8:2.65)*(.58+.76*rand())*(down?.46:1)
   const diameter=(down?.019:.044)*(.71+.61*rand())
   seen.add(key)
   roots.push({key,i,k,l,a,b,c,h,t,station,d,rank:pick*2,len,diameter,lift:.14+.27*rand(),
    curl:(rand()-.5)*1.35,pigment:.45+.55*rand()})
  }
 }
 roots.sort((a,b)=>a.rank-b.rank)
 variants.set(side,roots);return roots
}

function strands(roots){
 const geo=new T.InstancedBufferGeometry()
 const positions=[],index=[]
 for(let j=0;j<=4;j++){
  positions.push(-1,j/4,0,1,j/4,0)
  if(j)index.push(2*j-2,2*j-1,2*j,2*j,2*j-1,2*j+1)
 }
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geo.setIndex(index)
 for(const key of ['origin','up','along','sizeCurl','fiberColor']){
  const n=key==='sizeCurl'?4:3
  geo.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(roots.length*n),n))
 }
 const {sizeCurl,fiberColor}=geo.attributes
 roots.forEach((r,i)=>{
  sizeCurl.setXYZW(i,r.len,r.diameter,r.lift,r.curl)
  fiberColor.setXYZ(i,r.pigment,r.station,r.diameter<.03?.42:1)
 })
 return geo
}
const vertexShader=`
#include <clipping_planes_pars_vertex>
attribute vec3 origin,up,along,fiberColor;
attribute vec4 sizeCurl;
uniform float pixelHeight,armLimit,hairLength;
varying vec4 shade;
void main(){
 float u=position.y;
 float len=sizeCurl.x*hairLength;
 vec3 sideways=cross(up,along);
 vec3 delta=along*u+up*sizeCurl.z*u*(1.-.73*u)+sideways*(sizeCurl.w*u*u*.68);
 vec3 center=origin+up*.012+delta*len;
 vec3 tangent=normalize(mat3(modelViewMatrix)*(along+up*sizeCurl.z*(1.-1.46*u)+sideways*sizeCurl.w*1.36*u));
 vec4 mvPosition=modelViewMatrix*vec4(center,1.);
 vec3 axis=normalize(cross(tangent,normalize(mvPosition.xyz))+vec3(1.e-7));
 float mmPerPixel=max(.0001,-2.*mvPosition.z/(pixelHeight*projectionMatrix[1][1]));
 float diameter=sizeCurl.y*(1.-.83*u);
 float width=max(1.21*mmPerPixel,diameter);
 width+=.049*(1.-smoothstep(0.,.1,u));
 mvPosition.xyz+=axis*position.x*.5*width;
 gl_Position=projectionMatrix*mvPosition;
 float fade=1.-smoothstep(.20*armLimit,armLimit,fiberColor.y);
 float alpha=fade*min(1.,(diameter+.019*(1.-smoothstep(0.,.1,u)))/width)*fiberColor.z*(1.-smoothstep(.74,1.,u));
 float facing=abs(dot(normalize(normalMatrix*up),normalize(mvPosition.xyz)));
 shade=vec4(fiberColor.x,alpha,facing,u);
 #include <clipping_planes_vertex>
}
`
const fragmentShader=`
#include <clipping_planes_pars_fragment>
uniform float melanin;
varying vec4 shade;
void main(){
 #include <clipping_planes_fragment>
 vec3 pigment=mix(vec3(.47,.328,.206),vec3(.022,.014,.009),pow(melanin,.63));
 vec3 sheen=vec3(.73,.59,.37)*pow(1.-shade.z,4.)*(.23+.67*shade.w);
 vec3 color=pigment*(1.46-.83*shade.x)+sheen;
 gl_FragColor=vec4(color,shade.y*.92);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`

export function groom(hand){
 const screen=new T.Vector2()
 const material=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
  clipping:true,vertexShader,fragmentShader,
  uniforms:{pixelHeight:{value:900},armLimit:hand.userData.forearm,hairLength:{value:1},melanin:{value:.65}}})
 material.forceSinglePass=true
 const mesh=new T.Mesh(new T.BufferGeometry(),material)
 mesh.name='Fine hair';mesh.userData.fibers=true
 mesh.frustumCulled=false;mesh.renderOrder=1;mesh.visible=false
 mesh.onBeforeRender=renderer=>{
  const rt=renderer.getRenderTarget()
  material.uniforms.pixelHeight.value=rt?rt.height:renderer.getDrawingBufferSize(screen).y
 }
 hand.add(mesh)
 let roots,version=-1,geometry
 function bind(params,side){
  const set=follicles(hand.geometry,side)
  if(set!==roots){
   roots=set;mesh.geometry.dispose();mesh.geometry=strands(set)
  }
  const index=roots.findIndex(r=>r.rank>=params.density)
  mesh.geometry.instanceCount=index<0?roots.length:index
  mesh.visible=mesh.geometry.instanceCount>0
  material.uniforms.hairLength.value=params.length
  material.uniforms.melanin.value=params.melanin
  version=-1
  sync()
 }
 const a=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3(),n=new T.Vector3(),dir=new T.Vector3()
 function sync(){
  if(!mesh.visible)return
  const {position:p,normal:h}=hand.geometry.attributes
  if(geometry===hand.geometry&&version===p.version)return
  geometry=hand.geometry;version=p.version
  const {origin,up,along}=mesh.geometry.attributes
  for(let i=0;i<mesh.geometry.instanceCount;i++){
   const r=roots[i]
   a.fromBufferAttribute(p,r.i)
   u.fromBufferAttribute(p,r.k).sub(a);v.fromBufferAttribute(p,r.l).sub(a)
   a.addScaledVector(u,r.b).addScaledVector(v,r.c)
   dir.copy(u).multiplyScalar(r.h).addScaledVector(v,r.t)
   n.fromBufferAttribute(h,r.i).multiplyScalar(r.a)
    .addScaledVector(u.fromBufferAttribute(h,r.k),r.b).addScaledVector(v.fromBufferAttribute(h,r.l),r.c).normalize()
   dir.addScaledVector(n,-dir.dot(n)).normalize()
   origin.setXYZ(i,a.x,a.y,a.z);up.setXYZ(i,n.x,n.y,n.z);along.setXYZ(i,dir.x,dir.y,dir.z)
  }
  origin.needsUpdate=up.needsUpdate=along.needsUpdate=true
 }
 return {bind,sync,mesh,get roots(){return roots}}
}

