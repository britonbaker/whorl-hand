import {layout} from './field-rig.js'
import {shapeFit,standard,register} from './morphology.js'
// Detector response measured on renderings of this rig. The surface landmarks
// and MediaPipe's estimated internal joints are different coordinate systems.
const base={
 left:[[.340,.443,.303,.520,.557,.492,.421],[.334,.459,.276,.515,.541,.491,.412]],
 right:[[.326,.450,.300,.525,.550,.504,.432],[.334,.450,.253,.504,.550,.497,.404]]
}
export const tips=[4,8,12,16,20]
export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export const cap=(x,a,b)=>Math.min(b,Math.max(a,x))
const avg=values=>values.reduce((s,x)=>s+x,0)/values.length
const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1]
// Search for paired edges across the middle phalanx. A finger only gets
// a measurement when the edge positions agree across at least four slices.
export function widths(ctx,p,span,mirror){
 const {width:w,height:h}=ctx.canvas
 const pixels=ctx.getImageData(0,0,w,h).data
 function sample(x,y){
  const i=4*(Math.round(y)*w+Math.round(mirror?w-1-x:x))
  return [pixels[i],pixels[i+1],pixels[i+2]]
 }
 return tips.map((tip,i)=>{
  const a=p[tip-2],b=p[tip-1],length=distance(a,b)
  const nx=(b[1]-a[1])/length,ny=(a[0]-b[0])/length
  const expected=span*[.115,.103,.105,.094,.081][i]
  const slices=[]
  if(expected<10)return null
  for(let k=0;k<9;k++){
   const t=.24+k*.061,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t
   const walk=s=>sample(x+s*nx,y+s*ny)
   const edge=sign=>{
    let best=0,radius=null
    const step=Math.max(1,expected*.038)
    for(let r=Math.floor(.25*expected);r<.83*expected;r++){
     const near=walk((r-step)*sign),far=walk((r+step)*sign)
     const contrast=Math.hypot(...near.map((v,j)=>v-far[j]))
     const score=contrast*Math.exp(-3.4*(r/expected-.5)**2)
     if(score>best&&contrast>28){best=score;radius=r}
    }
    return radius
   }
   const l=edge(-1),r=edge(1)
   if(l&&r&&Math.abs(l-r)<expected*.52)slices.push((l+r)/expected)
  }
  if(slices.length<4)return null
  const value=median(slices)
  if(value<.64||value>1.38||median(slices.map(x=>Math.abs(x-value)))>.09)return null
  return value
 })
}
export function inspect(result,w,h,side,back,mirror){
 if(!result.landmarks.length)return {issue:'Show your whole hand, including your wrist.'}
 if(result.landmarks.length>1)return {issue:'Keep just one hand in the frame.'}
 const p=result.landmarks[0].map(q=>[(mirror?1-q.x:q.x)*w,q.y*h])
 return measurePoints(p,w,h,side,back)
}
export function measurePoints(p,w,h,side,back){
 const d=(a,b)=>distance(p[a],p[b]),span=d(0,12)
 const leftThumb=(side==='left')!==back
 if(p.some(([x,y])=>x<w*.012||x>w*.988||y<h*.012||y>h*.988))return {issue:'Leave a little space around the fingers and wrist.'}
 if(span<Math.min(w,h)*.39)return {issue:'Move closer so your hand fills more of the frame.'}
 if(p[0][1]-p[12][1]<.88*span)return {issue:'Point your fingers straight up.'}
 if((p[4][0]<p[20][0])!==leftThumb)return {issue:'Turn your '+side+' '+(back?'hand over, nails toward the camera.':'palm toward the camera.')+' If the picture is reversed, use Mirror.'}
 if(tips.some((k,i)=>d(k,0)<d(i===0?2:k-3,0)*1.15)||tips.slice(1).some(k=>d(k,k-3)<.88*(d(k,k-1)+d(k-1,k-2)+d(k-2,k-3))))return {issue:'Straighten your fingers and open your hand.'}
 if(tips.slice(1).some((k,i)=>d(k,tips[i])<.105*span))return {issue:'Leave a gap between each finger.'}
 if(d(5,17)/span<.235||d(5,17)/span>.51)return {issue:'Keep the hand flat and parallel to the camera.'}
 const measurements=[d(5,17),d(0,9),...tips.map(k=>d(k,k===4?2:k-3))].map(n=>n/span)
 return {p,span,measurements}
}
export function fit(views,side){
 const ratios=views.map(({measurements,back,outline})=>measurements.map((m,i)=>m/(outline?standard(side,back).marks:base[side][back?1:0])[i]))
 const r=ratios[0].map((_,i)=>avg(ratios.map(row=>row[i])))
 const width=1+(r[0]-1)*1.04
 const palm=1+(r[1]-1)*1.12
 const digits=r.slice(2).map((x,i)=>1+(x-1)*(i===0?.88:1.04))
 const bounded=[width,palm,...digits].map(x=>cap(x,.8,1.2))
 const disagreement=ratios.length>1&&ratios[0].some((x,i)=>Math.abs(x-ratios[1][i])>.13)
 const limited=bounded.some(x=>x===.8||x===1.2)
 const girth=tips.map((_,i)=>{
  const estimates=views.map(v=>v.girth?.[i]).filter(Number.isFinite)
  if(!estimates.length||estimates.length===2&&Math.abs(estimates[0]-estimates[1])>.25)return 1
  return cap(1+.82*(avg(estimates)-1)-.35*(bounded[0]-1),.84,1.16)
 })
 const profile={width:bounded[0],palm:bounded[1],digits:bounded.slice(2),girth,source:views.length===2?'Palm + back':views[0].back?'Back':'Palm',limited,disagreement}
 profile.scanShape=shapeFit(views,side,profile)
 if(profile.scanShape)register(profile,views,side,layout)
 return profile
}
// Estimate only an editable color swatch from the hand centre. No pixels
// or geometry of a user's actual fingerprints are saved in a hand profile.
export function swatch(ctx,p,w,mirror){
 const red=[],green=[],blue=[]
 for(const i of [5,9,13,17])for(const f of [.37,.52,.66,.77]){
  let x=p[i][0]*f+p[0][0]*(1-f),y=p[i][1]*f+p[0][1]*(1-f)
  const rgba=ctx.getImageData((mirror?w-x:x)-2,y-2,5,5).data
  for(let k=0;k<rgba.length;k+=4){
   red.push(rgba[k]);green.push(rgba[k+1]);blue.push(rgba[k+2])
  }
 }
 return '#'+[red,green,blue].map((c,i)=>{
  const mid=c.sort((a,b)=>a-b)[c.length>>1]
  return Math.round(cap(mid*[1.015,.95,.925][i],18,243)).toString(16).padStart(2,'0')
 }).join('')
}

