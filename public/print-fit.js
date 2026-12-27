import {parsePrint} from './whorl-pads.js'
import {solveDigit} from './print-digit.js'

async function one(job){
 // Node and standalone bundles without module workers can use the
 // same solver on the calling thread.
 if(typeof Worker!=='function')return solveDigit(job)
 let worker
 try{
  worker=new Worker(new URL('./print-worker.js',import.meta.url),{type:'module'})
  return await new Promise((resolve,reject)=>{
   worker.onmessage=({data})=>resolve(data)
   worker.onerror=e=>{e.preventDefault();reject(Error(e.message))}
   worker.onmessageerror=()=>reject(Error('Print data could not be transferred'))
   worker.postMessage(job)
  })
 }catch{
  return solveDigit(job)
 }finally{
  worker?.terminate()
 }
}

// Cache per digit. A pose, light or material adjustment reuses every
// tile. Changing one finger costs one solve. Share the worker budget
// between hands, even with both visible in the editor.
const tiles=new Map(),fitted=new WeakMap(),waiting=[]
const budget=Math.max(1,Math.min(5,(globalThis.navigator?.hardwareConcurrency??3)-1))
let active=0
async function solve(job){
 if(active>=budget)await new Promise(resolve=>waiting.push(resolve))
 else active++
 try{return await one(job)}
 finally{if(waiting.length)waiting.shift()();else active--}
}
function tile(job){
 let entry=tiles.get(job.key)
 if(!entry){
  entry=solve(job).then(part=>{
   if(part.error)throw Error(part.error)
   return part
  })
  tiles.set(job.key,entry)
  entry.catch(()=>{if(tiles.get(job.key)===entry)tiles.delete(job.key)})
  if(tiles.size>15)tiles.delete(tiles.keys().next().value)
 }
 return entry
}
export async function printReady(mesh){
 let last
 do{
  last=fitted.get(mesh)
  if(!last)return
  try{await last.ready}
  catch(error){if(last===fitted.get(mesh))throw error}
 }while(last!==fitted.get(mesh))
}
// The solved distances are in the native distal frame. Remeshing
// after a pose change keeps the same chart, including under pressure.
export function fitPrint(mesh,field,id,repaint){
 const {side,digits,profile:p}=field
 const profile={...parsePrint(id),anatomy:{knuckles:p.anatomy.knuckles,pads:p.anatomy.pads},joints:p.joints,traceMix:p.traceMix}
 if(p.ridgeSpacing!=null){
  if(!Number.isFinite(p.ridgeSpacing)||p.ridgeSpacing<.7||p.ridgeSpacing>2.5)throw RangeError('Ridge spacing must be 0.7 to 2.5')
  profile.ridgeSpacing=p.ridgeSpacing
 }
 if(p.coreDensity!=null){
  if(!Number.isFinite(p.coreDensity)||p.coreDensity<1||p.coreDensity>1.3)throw RangeError('Core density must be 1 to 1.3')
  profile.flow={coreDensity:p.coreDensity}
 }
 const jobs=digits.map(({d,R,len,frames})=>{
  const digit={d,R,len,frames:[{length:frames.at(-2).length},{}]}
  const line=p.joints?.[2*d+1]
  const slope=line?line[1]*line[2]*p.traceMix:0
  const key=[id,side,profile.ridgeSpacing,p.coreDensity,...[d,R,len,digit.frames[0].length,p.anatomy.pads,p.anatomy.knuckles,slope].map(x=>x.toFixed(5))].join('/')
  return {key,digit,side,profile}
 })
 const key=jobs.map(j=>j.key).join(';'),prev=fitted.get(mesh)
 if(key===prev?.key&&!prev.failed)return prev.ready
 const entry={key}
 fitted.set(mesh,entry)
 // While dragging a dimension, wait for the current fit to finish, then
 // solve only the most recent geometry. Reusing a cached fit is immediate.
 const start=()=>fitted.get(mesh)===entry?Promise.all(jobs.map(tile)):null
 const run=prev&&!jobs.every(job=>tiles.has(job.key))?prev.ready.then(start,start):start()
 entry.ready=run.then(results=>{
  if(!results||fitted.get(mesh)!==entry)return
  apply(mesh,results)
  repaint?.(mesh)
 })
 // Keep a failed fit visible to printReady() and exporters. An explicit
 // retry, even for the same dimensions, starts a fresh solve.
 entry.ready.catch(()=>{entry.failed=true})
 return entry.ready
}
function apply(mesh,results){
 const map=mesh.material[0].bumpMap
 const {width,height,data}=map.image,pores=map.openings.image.data
 const w=width/3,h=height/2
 if(results.some(({pixels})=>pixels.length!==w*h))throw Error('Unexpected fingertip tile size')
 pores.fill(0)
 for(const {info:{digit:d},pixels,openings} of results){
  const base=Math.floor(d/3)*h*width+d%3*w
  for(let j=0;j<h;j++)data.set(pixels.subarray(j*w,(j+1)*w),base+j*width)
  for(const value of openings){
   const k=value>>>8
   pores[base+Math.floor(k/w)*width+k%w]=value&255
  }
 }
 map.needsUpdate=map.openings.needsUpdate=true
 mesh.userData.ridges=results.map(item=>item.info)
}
