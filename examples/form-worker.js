import {solveForm} from '../public/form-mesh.js'
self.onmessage=({data})=>{
 try{
  if(data.draft){
   const draft=solveForm(data)
   self.postMessage({draft},Object.values(draft.buffers).map(b=>b.buffer))
   return
  }
  const result=solveForm(data,step=>self.postMessage({step}),contour=>self.postMessage({contour}))
  const changes=Object.fromEntries(result.targets.map(k=>[k,result.buffers[k]]))
  if(result.contact)changes.release=result.buffers.release
  self.postMessage({changes},Object.values(changes).map(a=>a.buffer))
 }catch(e){self.postMessage({error:String(e.stack??e.message)})}
}
