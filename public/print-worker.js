import {solveDigit} from './print-digit.js'

self.onmessage=({data})=>{
 try{
  const result=solveDigit(data)
  self.postMessage(result,[result.pixels.buffer,result.openings.buffer])
 }catch(error){
  self.postMessage({error:error.message})
 }
}
