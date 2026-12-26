import * as T from 'three'
import {palmMap,insidePalm} from './creases.js'

// 35 broad zones on each side of the palm and five along each digit.
// These are relative color residuals. Never store a photo or ridge patch.
const cols=5,rows=7,digitRows=5
export const colorCount=(cols*rows+5*digitRows)*3
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const median=v=>v.sort((a,b)=>a-b)[v.length>>1]

export function measureComplexion(ctx,{p,span},back){
 if(!p||span<130)return null
 const {width:w,height:h}=ctx.canvas,{project}=palmMap(p)
 const image=ctx.getImageData(0,0,w,h).data
 const mm=span/185
 function region([x,y],radius){
  const values=[[],[],[]]
  const r=Math.max(1,Math.round(mm*radius)),step=Math.max(1,Math.floor(r/5))
  for(let u=-r;u<=r;u+=step)for(let v=-r;v<=r;v+=step){
   const X=Math.round(x+u),Y=Math.round(y+v)
   if(X<0||Y<0||X>=w||Y>=h||u*u+v*v>r*r)continue
   const j=4*(Y*w+X),R=image[j],G=image[j+1],B=image[j+2]
   if(image[j+3]<240||Math.min(R,G,B)<9||Math.max(R,G,B)>249)continue
   values[0].push(Math.log(R+6));values[1].push(Math.log(G+6));values[2].push(Math.log(B+6))
  }
  return values[0].length>=9?values.map(median):null
 }
 const samples=[]
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const x=(i-2)*13.5,y=10+j*10.8
  samples.push(insidePalm(x,y)?region(project(x,y),4.1):null)
 }
 const palm=samples.filter(Boolean)
 if(palm.length<12)return null
 const mean=[0,1,2].map(i=>median(palm.map(c=>c[i])))
 for(let d=0;d<5;d++)for(let k=0;k<digitRows;k++){
  const off=1+4*d
  const u=(d===0?[1.08,1.36,1.74,2.05,2.59]:[.26,.67,1.12,1.88,2.6])[k]
  const lo=off+Math.floor(u),t=u-Math.floor(u)
  const pt=[0,1].map(i=>p[lo][i]*(1-t)+p[lo+1][i]*t)
  // On a back view the last landmark can fall on nail polish.
  samples.push(back&&k===4?null:region(pt,d===4?2.0:2.65))
 }
 // Normalize chromaticity before estimating flush. Downweight luminance,
 // clip highlights and reject strongly mismatched regions (background,
 // rings, tattoos or hard shadows can all violate the color assumption).
 return samples.flatMap(sample=>{
  if(!sample)return [0,0,0]
  const q=sample.map((v,i)=>v-mean[i])
  const lum=.28*q[0]+.62*q[1]+.10*q[2]
  const dev=Math.max(...q.map(x=>Math.abs(x-lum)))
  const confidence=clamp((.58-Math.abs(lum))/.28,0,1)*clamp((.255-dev)/.12,0,1)
  return q.map(v=>Math.round(1000*confidence*clamp(1.68*(v-lum)+.41*lum,-.225,.225)))
 })
}

export function readComplexion(value){
 if(value==null)return null
 if(!Array.isArray(value)||value.length!==2||!value.every(v=>v===null||
   Array.isArray(v)&&v.length===colorCount&&v.every(x=>Number.isInteger(x)&&Math.abs(x)<=225))){
  throw Error('Invalid sampled skin colors.')
 }
 return value
}
const maps=new WeakMap()
export function bindComplexion(g,profile){
 const samples=profile.complexion
 const key=JSON.stringify(samples||null)
 if(maps.get(g)===key)return
 let color=g.attributes.pigment
 if(!color){
  color=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3)
  g.setAttribute('pigment',color)
 }
 color.array.fill(0)
 const a=g.attributes.finish.data.array
 if(samples)for(let i=0;i<color.count;i++){
  const j=i*16,d=a[j+11],p=1-a[j+3],mask=a[j+3]
  if(a[j+15]||d<0&&a[j+14]>0)continue
  const x=clamp(a[j+4]*.57/Math.max(.05,p)/13.5+2,0,4)
  const y=clamp((-a[j+5]*.57/Math.max(.05,p)-10)/10.8,0,6)
  const z=a[j+6]+a[j+2],front=clamp(.5-z/19,0,1)
  const along=clamp((-a[j+1]-(d?21:84))/(d?30:15),0,4)
  for(let face=0;face<2;face++){
   const data=samples[face]
   if(!data)continue
   const weight=(face?1-front:front)*.001
   function sample(n,w){
    for(let k=0;k<3;k++)color.array[i*3+k]+=data[n*3+k]*weight*w
   }
   if(p>.01){
    const lo=Math.min(cols-2,Math.floor(x)),row=Math.min(rows-2,Math.floor(y))
    const start=lo+row*cols,tx=x-lo,ty=y-row
    const fade=p*clamp(-a[j+14]/11,0,1)
    sample(start,fade*(1-tx)*(1-ty));sample(start+1,fade*tx*(1-ty))
    sample(start+cols,fade*(1-tx)*ty);sample(start+cols+1,fade*tx*ty)
   }
   if(d>=0){
    const k=Math.min(3,Math.floor(along)),t=along-k
    const start=rows*cols+d*digitRows+k
    const fade=mask*clamp((-a[j+1]-(d?10:85))/14,0,1)
    sample(start,fade*(1-t));sample(start+1,fade*t)
   }
  }
 }
 color.needsUpdate=true;maps.set(g,key)
}

