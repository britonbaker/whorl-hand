// Restore the studio plate material on a baked rig. Only the plate charts
// are needed, so the SDF never needs to be meshed or rigged again.
import * as T from 'three'
import {blank} from '../public/hands.js'
import {layout} from '../public/field-rig.js'
import {nailSeam} from '../public/surface.js'
import {longitudinal, transverse, crown, quick, thickness} from '../public/plate.js'
import {makeMaterial} from '../public/material.js'
import {biology} from '../public/biology.js'
import {naturalPlate} from './nail-finish.js'

// At the baked mesh's spacing a triangle of the nail bed can break
// through the bevel. Keep a fraction of a millimetre under the free edge.
// Work on a private position buffer. A different fit keeps its own bed.
function seatFreeEdges(geometry, digits, flip, nails, chart) {
  const P=geometry.attributes.position.clone(), p=new T.Vector3()
  const mask=new Uint8Array(P.count)
  for(const i of nails)mask[i]=1
  const {smoothstep,clamp}=T.MathUtils
  const stats=[]
  for(const d of digits){
    let count=0, peak=0
    for(let i=0;i<P.count;i++){
      if(mask[i]) continue
      p.fromBufferAttribute(P,i).multiplyScalar(1000)
      p.x*=flip
      p.sub(d.base)
      if(p.lengthSq()>1600) continue
      const t=p.dot(d.forward),h=p.dot(d.top)
      if(h<=0||h>10*d.R||t<d.root-3*d.R||t>d.free+3*d.R)continue
      const center=transverse(d,0,t)
      const u=(p.dot(d.lateral)-center)/(transverse(d,1,t)-center)
      if(Math.abs(u)>=1.8)continue
      const a=clamp(u,-1,1), root=longitudinal(d,a,0)
      const v=(t-root)/(longitudinal(d,a,1)-root)
      // The skin and plate occupy disjoint indices. Keep the distance to
      // the proximal and lateral rolls in the spare skin chart, in local mm.
      // A soft fade to zero avoids a seam around the whole patch.
      const R=d.R, prox=(t-root)/R, lat=(Math.abs(u)-1)*d.width/R
      const rootAt=Math.min(1.68,.115*((d.len-root)/R+3.1))
      const away=(d.len-t)/R
      const contact=smoothstep(h/R,1,3.4)*smoothstep(prox,-2.6,-1.3)*
        (1-smoothstep(lat,1.8,3.2))*smoothstep(away,-2.6,-1.2)
      if(contact>chart.getW(i))chart.setXYZW(i,rootAt-prox,lat+.22,u*7.3+t/R,contact)
      if(Math.abs(u)>=1.14 || t<d.root || v<.77 || v>1.16)continue
      const feather=smoothstep(v,.77,.92)*(1-smoothstep(v,1.01,1.16))*(1-smoothstep(Math.abs(u),.9,1.14))
      const delta=clamp(h-crown(d,a,Math.min(1,v))+.205*d.R,0,.43*d.R)*feather
      if(delta<.0001)continue
      peak=Math.max(delta,peak)
      count++
      p.fromBufferAttribute(P,i)
      p.x*=flip
      p.addScaledVector(d.top,-delta*.001)
      P.setXYZ(i,flip*p.x,p.y,p.z)
    }
    stats.push({count,peak})
  }
  geometry.setAttribute('position',P)
  return stats
}

export function studioPlates(hand, geometry, color, profile = {}) {
  const part = hand.meshes.find(m => m.material.name==='Nail')
  if (!part || !geometry.attributes.uv) return null
  const {position:P,uv} = geometry.attributes
  const fit={...blank(),...profile}
  const {model, digits, flip, profile:solved} = layout(fit,hand.rig.side??'right','palm')
  const verts = [...new Set(part.geometry.index.array)].sort((a,b)=>a-b)
  const points = verts.length / (2*digits.length)
  if (!Number.isInteger(points) || !points || digits.some(d=>d.bare||d.claw)) return null
  const chart = new T.BufferAttribute(new Float32Array(P.count*4),4)
  const edge = new T.BufferAttribute(new Float32Array(P.count*4),4)
  const seam = new T.BufferAttribute(new Float32Array(P.count*3),3)
  const p = new T.Vector3(), q = new T.Vector3()
  let n=0, worst=0
  for(const d of digits) {
    const boundary=nailSeam(d,model)
    const columns=new Map(), rows=new Map()
    for(let layer=0;layer<2;layer++)for(let s=0;s<points;s++){
      const i=verts[n++], x=uv.getX(i), u=2*x-1, v=uv.getY(i)
      const t=longitudinal(d,u,v)
      const gauge=thickness(d,v,u)
      const z=crown(d,u,v)-layer*gauge
      p.copy(d.base).addScaledVector(d.forward,t).addScaledVector(d.lateral,transverse(d,u,t)).addScaledVector(d.top,z)
      p.x*=flip
      const error=p.distanceTo(q.fromBufferAttribute(P,i).multiplyScalar(1000))
      // A different shape or an edited file keeps Whorl's fitted plates.
      if (!Number.isFinite(error) || error>.10) return null
      worst=Math.max(worst,error)
      if(!columns.has(x))columns.set(x,columns.size)
      if(!rows.has(v))rows.set(v,rows.size)
      const [root,wing]=boundary(columns.get(x),rows.get(v),u,v)
      chart.setXYZW(i,x,v,(longitudinal(d,u,1)-longitudinal(d,u,0))/d.R,d.d)
      edge.setXYZW(i,layer,quick(d,u),-76,1)
      // Carry the physical thickness in the spare cuticle channel.
      seam.setXYZ(i,root,wing,gauge)
    }
  }
  const optics=biology(fit.biology)
  // The field has already combined both cartoon controls into stylize.
  const natural=1-T.MathUtils.smoothstep(solved.anatomy.stylize,0,1)
  // Enable the studio material's differential bump code. The plate uses
  // its analytic height function and never samples the skin's print atlas.
  const empty = new T.DataTexture(new Uint8Array([128]),1,1,T.RedFormat)
  empty.needsUpdate=true
  const plate=makeMaterial(empty,true)
  plate.color.copy(color)
  for(const [key,value] of Object.entries(optics))plate.userData.biology['bio_'+key].value=value
  plate.userData.trim.value=fit.trim
  if(fit.nail!=null&&fit.nail!=='natural'){
    plate.userData.tint.set(fit.nail)
    plate.userData.amount.value=1
  }
  plate.userData.handOffset.value=flip<0?5:0
  plate.userData.fitMM=worst
  plate.name='Hand Studio keratin'
  const compile=plate.onBeforeCompile
  plate.onBeforeCompile=(shader,renderer)=>{
    const vertex=shader.vertexShader
    compile(shader,renderer)
    if(natural)naturalPlate(shader,natural)
    // The full studio vertex shader includes motion and blood-flow
    // fields. This rig needs those slots for the joints and weights.
    shader.vertexShader=`
      attribute vec4 chart, finish;
      attribute vec3 jointFit;
      varying vec4 chartV, finishV, flowV;
      varying vec3 jointFitV;
    `+vertex
      .replace('vViewPosition = - mvPosition.xyz;', 'vViewPosition = - mvPosition.xyz * 1000.;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        chartV=chart; finishV=finish; jointFitV=jointFit; flowV=vec4(0.);`)
  }
  plate.customProgramCacheKey=()=>natural?'hand-studio-bare-keratin':'hand-studio-keratin-metres'
  plate.addEventListener('dispose',()=>empty.dispose())
  // The nail shader and skin shader are separate draws. Whorl budgets
  // its attributes while fitting, so attach the plate-only streams last.
  const mantle={value:natural}
  return {plate, mantle, natural, attach(skin){
    geometry.setAttribute('chart',chart)
    geometry.setAttribute('finish',edge)
    geometry.setAttribute('jointFit',seam)
    plate.userData.bed=seatFreeEdges(geometry,digits,flip,verts,chart)
    if(natural&&skin)foldsBesidePlate(skin,mantle)
  }}
}

// A fitted nail sits inside the surrounding fold. Give just the skin at
// the contact a narrow shadow, then a softly illuminated, drier shoulder.
// The distances come from the same distal frame as the nail field.
function foldsBesidePlate(skin,weight) {
  const compile=skin.onBeforeCompile, cache=skin.customProgramCacheKey
  skin.onBeforeCompile=function(s,renderer){
    compile.call(this,s,renderer)
    const anchor='#include <lights_physical_fragment>'
    if(!s.fragmentShader.includes(anchor))return
    s.uniforms.whorlFoldLight=weight
    s.vertexShader='attribute vec4 chart;varying vec4 vNailRim;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvNailRim=chart;')
    s.fragmentShader='uniform float whorlFoldLight;varying vec4 vNailRim;\n'+s.fragmentShader
      .replace(anchor,`
      {
        vec2 rimD=vNailRim.xy;
        float outer=max(rimD.x,rimD.y)+.14*max(0.,1.-abs(rimD.x-rimD.y)/.48);
        float coverage=whorlFoldLight*vNailRim.w*(1.-smoothstep(.45,1.1,fwidth(outer)));
        float tangent=vNailRim.z;
        float err=.026*sin(tangent*6.31)+.018*sin(tangent*11.5+outer);
        float seam=outer+err;
        float touch=exp(-min(32.,max(0.,seam-.045)*4.4));
        float roll=exp(-min(32.,pow(abs(seam-.57)*2.4,2.)));
        float soft=exp(-min(32.,max(0.,seam)*.94));
        diffuseColor.rgb*=1.+coverage*(vec3(.074,.062,.041)*roll-vec3(.19,.23,.245)*touch+vec3(.016,-.069,-.055)*soft);
        roughnessFactor+=coverage*(.054*roll+.022*soft);
      }
      `+anchor)
  }
  skin.customProgramCacheKey=()=>cache.call(skin)+'/nail-walls-1'
  skin.needsUpdate=true
}
