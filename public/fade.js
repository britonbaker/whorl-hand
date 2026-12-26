import * as T from 'three'

// Millimetres along the forearm in the original hand. Both meshes have
// complete cross sections through 134. Keep the working palm fully opaque.
const start=.20
export function alphaAt(s,end){
 const t=Math.max(0,Math.min(1,(s/end-start)/(1-start)))
 return 1-t*t*(3-2*t)
}
const ranges=new WeakMap()
export function handGroups(g,indices,skin){
 let r=ranges.get(indices)
 if(!r){
  const rest=g.attributes.finish,order=indices.slice()
  let core=0
  for(let j=0;j<skin;j+=3){
   if(Math.max(rest.getZ(indices[j]),rest.getZ(indices[j+1]),rest.getZ(indices[j+2]))>12)continue
   order[core++]=indices[j];order[core++]=indices[j+1];order[core++]=indices[j+2]
  }
  let k=core
  for(let j=0;j<skin;j+=3){
   if(Math.max(rest.getZ(indices[j]),rest.getZ(indices[j+1]),rest.getZ(indices[j+2]))<=12)continue
   order[k++]=indices[j];order[k++]=indices[j+1];order[k++]=indices[j+2]
  }
  r={order,core};ranges.set(indices,r)
 }
 g.setIndex(new T.BufferAttribute(r.order,1))
 g.addGroup(0,r.core,0)
 g.addGroup(skin,indices.length-skin,1)
 g.addGroup(r.core,skin-r.core,2)
}

// Use regular alpha compositing for colour and a screened shadow in light
// space. The depth-writing palm and nails render before the fading sleeve.
export function fadeMaterial(m,end,shadow=false){
 const compile=m.onBeforeCompile,key=m.customProgramCacheKey()
 m.customProgramCacheKey=()=>key+'-forearm-'+shadow
 if(!shadow)m.transparent=true
 m.onBeforeCompile=function(s,renderer){
  compile.call(this,s,renderer)
  s.uniforms.fadeEnd=end
  s.vertexShader='attribute vec4 finish; varying float station;\n'+
    s.vertexShader.replace('attribute vec4 digit, palm, finish, skinRest','attribute vec4 digit, palm, skinRest')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nstation=finish.z;')
  const alpha=`float opacityArm=1.-smoothstep(${start}*fadeEnd,fadeEnd,station);
    if(opacityArm<.001)discard;
  `
  s.fragmentShader='varying float station; uniform float fadeEnd;\n'+s.fragmentShader.replace('void main() {',
    'void main() {\n'+alpha+(shadow?`
     if(opacityArm<fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;
    `:'')).replace('#include <opaque_fragment>','diffuseColor.a*=opacityArm;\n#include <opaque_fragment>')
 }
 return m
}

export function exportFade(g,end){
 const attr=g.attributes.finish,rgba=new Uint8Array(attr.count*4).fill(255)
 for(let i=0;i<attr.count;i++)rgba[4*i+3]=Math.round(alphaAt(attr.getZ(i),end)*255)
 return new T.BufferAttribute(rgba,4,true)
}

