// Millimetre-scale folds on the relaxed back of an SDF hand. Each chart
// starts at the actual joint centres. The finer skin texture, palm lines
// and friction ridges are still handled by the standard Whorl materials.
import {DataTexture,LinearFilter,LinearMipmapLinearFilter,RGBAFormat} from 'three'

const px=6,W=192*px,H=248*px
function sequence(seed){
 let n=1
 for(const c of seed)n=(Math.imul(n,31)+c.charCodeAt(0))>>>0
 return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)>>>8)/16777216
}

export function foldMap(knuckles,side,print){
 const flip=side==='left'?-1:1
 const rand=sequence((print??'W-0032')+'/'+side+'/folds')
 const between=(a,b)=>a+(b-a)*rand()
 const joints=knuckles.map(nodes=>nodes.map(([x,y])=>[1000*flip*x,1000*y]))
 const h=new Float32Array(W*H),data=new Uint8Array(W*H*4)
 // A tapered trough has lifted shoulders. Change course and depth along
 // its length so that adjacent folds can emerge and merge independently.
 function furrow(x,y,angle,length,width,depth,sag,phase){
  const a=Math.cos(angle),b=Math.sin(angle),r=length*.5
  const pad=3.5*width+Math.abs(sag)+.8,dx=Math.abs(a)*r+pad,dy=Math.abs(b)*r+pad
  const x0=Math.max(1,Math.floor((x+80-dx)*px)),x1=Math.min(W-2,Math.ceil((x+80+dx)*px))
  const y0=Math.max(1,Math.floor((y+40-dy)*px)),y1=Math.min(H-2,Math.ceil((y+40+dy)*px))
  const centre=between(-.24,.24),fade=between(.18,.56)
  for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
   const X=(i+.5)/px-80-x,Y=(j+.5)/px-40-y
   const s=X*a+Y*b,t=s/r
   if(Math.abs(t)>=1)continue
   const off=Y*a-X*b-sag*(t*t-.28)
   if(Math.abs(off)>pad)continue
   const u=off-.148*Math.sin(.86*s+phase)-.068*Math.sin(1.93*s+.6*phase)-.052*Math.sin(3.6*s+phase)
   const taper=Math.max(0,1-t*t),m=.78+.19*Math.cos(s*1.47+phase)+.085*Math.sin(s*3.21+phase)
   const z=u/(width*(.96+.39*m)*(.78+.27*taper)),q=z*z
   if(q>19)continue
   const pressure=depth*taper*m*(1-fade*Math.abs(t-centre))
   h[j*W+i]+=pressure*(.235*Math.exp(-.25*q)-1.21*Math.exp(-1.34*q))
  }
 }
 function fold(x,y,angle,length,width,depth,sag){
  const phase=rand()*6.28
  furrow(x,y,angle,length,width,depth,sag,phase)
  if(rand()<.49){
   const along=length*between(-.29,.29),across=between(.54,1.2)*(rand()<.5?-1:1)
   const a=Math.cos(angle),b=Math.sin(angle)
   furrow(x+along*a-across*b,y+along*b+across*a,angle+between(-.25,.25),
    length*between(.38,.76),width*.73,depth*between(.37,.74),sag*.62,phase+.48)
  }
 }
 // Shallow arcs fan across each extensor hood. Extra folds are shorter on
 // the fingers, where Whorl already gives the middle joints their hinges.
 for(const [digit,points] of joints.entries()){
  for(let k=0;k<points.length-1;k++){
   const [x,y]=points[k],[xx,yy]=points[k+1]
   const along=Math.atan2(yy-y,xx-x),a=along-Math.PI/2,big=k===0
   const r=(digit===4?.8:digit===0?.92:1)*(big?1:.78)
   const lines=big?8:k===1?5:4
   for(let j=0;j<lines;j++){
    const spread=(j-(lines-1)*.5)*1.6+between(-.45,.45)
    const offset=(spread-(big?1.5:0))*r,tangent=between(-3.4,3.4)*r
    const u=x+Math.cos(along)*offset+Math.cos(a)*tangent,v=y+Math.sin(along)*offset+Math.sin(a)*tangent
    fold(u,v,a+between(-.28,.28),r*between(7,17),between(.16,.35)*r,(big?.137:.072)*between(.5,1.18),between(-1.6,.54)*r)
   }
  }
 }
 // Sweeps over the back alternate with small islands of finer branches.
 // Space the guides by the knuckles rather than by a fixed hand width.
 const heads=joints.slice(1).map(p=>p[0])
 for(let k=0;k<3;k++){
  const [x,y]=heads[k],[X,Y]=heads[k+1]
  for(let j=0;j<13;j++){
   const f=between(.13,.93),t=between(.06,.94)
   const u=(x*(1-t)+X*t)*(.62+.38*f),v=(y*(1-t)+Y*t)*f
   const angle=between(-.74,.46)+.21*(k-1)
   const len=between(8,28)
   fold(u,v,angle,len,between(.15,.31),between(.038,.098),between(-2,1.6))
   if(j%2===0)fold(u-1,v+between(1.4,3.2),angle+.15,len*.72,.18,.047,-.65)
  }
 }
 const [tx,ty]=joints[0][0],[ix,iy]=heads[0]
 for(let i=0;i<9;i++){
  const f=(i+.55)/10
  fold(ix*.7*(1-f)+tx*.81*f,ty-16+f*(iy-ty)*.73,1.02+.4*f,between(13,26),between(.17,.32),between(.046,.10),-1.6)
 }
 for(let i=0;i<12;i++)fold(between(-16,16),between(-21,9),between(-.34,.34),between(12,40),between(.15,.32),between(.035,.077),between(-2.5,2))
 // Store gradients in skin coordinates and the short-range shadow of
 // the trough separately. Mipmaps filter both when the hand is far away.
 const byte=v=>Math.min(255,Math.max(0,Math.round(v)))
 for(let i=0;i<h.length;i++){
  const p=4*i
  data[p]=byte(128+px*112*(h[i+1]-h[i-1]||0))
  data[p+1]=byte(128+px*112*(h[i+W]-h[i-W]||0))
  data[p+2]=byte(-2090*h[i])
  data[p+3]=255
 }
 const map=new DataTexture(data,W,H,RGBAFormat)
 map.name='Dorsal folds'
 map.magFilter=LinearFilter
 map.minFilter=LinearMipmapLinearFilter
 map.generateMipmaps=true;map.needsUpdate=true
 return map
}

const anchor='#include <lights_physical_fragment>'
const start='#include <begin_vertex>'
// Rest coordinates keep the folds on the same patch during skinning.
// vSkinBend is Whorl's per-joint stretch. It flattens the skin over a fist.
const vertex=`
  foldRest=vec3(position.xy*vec2(foldSide*1000.,1000.),smoothstep(.045,.68,-normal.z));
`
const relief=`
  if(foldAmount>.001){
   vec2 mm=foldRest.xy;
   vec3 texel=texture2D(foldAtlas,(mm+vec2(80.,40.))/vec2(192.,248.)).rgb;
   vec3 gx=dFdx(-vViewPosition),gy=dFdy(-vViewPosition);
   vec2 sx=dFdx(mm),sy=dFdy(mm);
   float strength=foldAmount*foldRest.z*(1.-smoothstep(.28,.47,vSkinField.x))
        *(1.-.88*smoothstep(.04,.85,vSkinBend));
   vec2 slope=(255.*texel.rg-128.)/224.;
   vec3 bx=cross(gy,normal),by=cross(normal,gx);
   float area=dot(gx,bx);
   if(abs(area)>1.e-16){
    vec3 bend=.001*(dot(slope,sx)*bx+dot(slope,sy)*by)/area;
    normal=normalize(normal-strength*bend/(1.+.85*length(bend)));
   }
   diffuseColor.rgb*=exp(-vec3(.073,.102,.114)*texel.b*strength);
  }
`

export function dorsalFolds(material,diagnostics,side,print){
 const previous=material.onBeforeCompile,cache=material.customProgramCacheKey
 const foldAtlas={value:null},foldAmount={value:0},foldSide={value:side==='left'?-1:1}
 let supported=false
 function ensureMap(){
  if(supported&&foldAmount.value>.001&&!foldAtlas.value)foldAtlas.value=foldMap(diagnostics.knuckles,side,print)
 }
 function compile(s,renderer){
  previous.call(this,s,renderer)
  if(!s.uniforms.skinNet||!s.fragmentShader.includes('vSkinBend')||!s.fragmentShader.includes('vSkinField')||
     !s.fragmentShader.includes(anchor)||!s.vertexShader.includes(start))return
  // Small devices can still use the built-in skin and all of its folds.
  if(renderer.capabilities.maxVaryings<24||renderer.capabilities.maxTextures<16)return
  supported=true;ensureMap()
  Object.assign(s.uniforms,{foldAtlas,foldAmount,foldSide})
  s.vertexShader='uniform float foldSide;varying vec3 foldRest;\n'+s.vertexShader.replace(start,start+vertex)
  s.fragmentShader='uniform sampler2D foldAtlas;uniform float foldAmount;varying vec3 foldRest;\n'+s.fragmentShader.replace(anchor,relief+anchor)
 }
 const key=()=>cache.call(material)+'/dorsal-folds/1'
 material.onBeforeCompile=compile;material.customProgramCacheKey=key
 material.needsUpdate=true
 return {
  set(wrinkles,cartoon){
   const value=Math.min(1,Math.max(0,(wrinkles-.45)/.53))
   foldAmount.value=value*(cartoon?.91:1.78)
   ensureMap()
  },
  dispose(){
   if(material.onBeforeCompile===compile)material.onBeforeCompile=previous
   if(material.customProgramCacheKey===key)material.customProgramCacheKey=cache
   supported=false;foldAtlas.value?.dispose();foldAtlas.value=null
  }
 }
}
