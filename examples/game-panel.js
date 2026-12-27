// A snapshot for the exporter, with a fresh rig. The studio, camera,
// cached shapes and undoable JSON recipe remain independent of the GLB.
import {quality} from '../src/game-mesh.js'
import {addWhorl} from './vendor/whorl.js'

export function gamePanel(snapshot){
 const $=id=>document.getElementById(id)
 const panel=$('exportPanel'),open=$('game'),leave=$('leaveBake'),button=$('bake')
 const levels=$('detailLevels'),note=$('bakeNote'),fmt=n=>n.toLocaleString('en-US')
 const labels={distant:'Distant',game:'Game',close:'Close-up'}
 const prompt='Keep a settings file too if you want to edit the hand later.'
 let running=false,available=false,ready,session=0
 for(const [id,label] of Object.entries(labels)){
  const row=document.createElement('label'),radio=document.createElement('input'),info=document.createElement('span')
  radio.type='radio';radio.name='budget';radio.value=id;radio.checked=id==='game'
  row.append(radio,label,info);levels.append(row)
 }
 function refresh(){
  ready=null;button.textContent='Download GLB';note.textContent=prompt
  leave.textContent='Cancel'
 }
 function sync(){
  open.disabled=!available||running
  button.disabled=levels.disabled=running
 }
 open.onclick=()=>{
  if(running||!available)return
  const {settings}=snapshot()
  $('gameInfo').textContent='One mesh, 21 bones and six animation clips. '+(settings.plain?
   'Plain uses vertex colors and skips the textures.':'Skin, nails and fine detail are baked into three textures.')
  for(const input of levels.querySelectorAll('input')){
   const {triangles,size}=quality[input.value]
   input.nextElementSibling.textContent=fmt(triangles)+' tris'+(settings.plain?'':' · '+(size<1024?size:size/1024+'K')+' maps')
  }
  refresh();panel.showModal();levels.querySelector('input:checked').focus()
 }
 levels.onchange=refresh
 // Close is always available. A closed session cannot initiate a download.
 leave.onclick=()=>panel.close()
 panel.onclose=()=>{session++;ready=null}
 button.onclick=async()=>{
  if(ready)return ready()
  if(running||!available)return
  const id=++session,level=levels.querySelector('input:checked').value
  running=true;sync()
  leave.textContent='Close'
  const current=()=>panel.open&&session===id
  const progress=text=>{if(!current())throw new DOMException('Closed','AbortError');note.textContent=text+'…'}
  try{
   const {data,settings,renderer}=snapshot()
   const source=structuredClone(data),options=structuredClone(settings)
   progress('Preparing the rig')
   const {exportGame}=await import('../src/game.js')
   if(!current())return
   const {bytes,metrics}=await exportGame(source,options,{level,addWhorl,renderer,progress})
   if(!current())return
   const file=new Blob([bytes],{type:'model/gltf-binary'})
   const filename=['whorl',options.look,options.side,options.pose,level].join('-')+'.glb'
   ready=()=>{
    const a=document.createElement('a'),url=URL.createObjectURL(file)
    a.href=url;a.download=filename;a.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
   }
   button.textContent='Download again'
   note.textContent=fmt(metrics.triangles)+' triangles · '+(file.size/1e6).toFixed(2)+' MB · '+options.side+' hand'
   ready()
  }catch(error){
   if(current()){
    console.error(error)
    note.textContent='Export failed. Your hand is safe. Try a smaller mesh or use Plain.'
    button.textContent='Try again'
   }
  }finally{
   running=false;sync()
   if(current())button.focus()
  }
 }
 return value=>{available=value;sync()}
}
