// One game asset per selected budget. Keep these imports out of the normal
// playback entry point. The game only needs a glTF 2.0 skinned mesh loader.
import {Color} from 'three'
import {colors} from '../public/proportions.js'
import {bakeForGame} from './game-bake.js'
import {gameGLB,quality} from './game-glb.js'
export {bakeForGame,gameGLB,quality}
export {solveForm} from '../public/form-mesh.js'

function plainAtlas(data,color){
 const n=data.buffers.position.length/3
 return {plain:true,tint:[...new Color(color).toArray(),1],size:0,groups:data.groups,
  from:Uint32Array.from({length:n},(_,i)=>i),index:data.buffers.index,uv:new Float32Array(n*2)}
}

// data is a completed solveForm result. settings carries the current pose,
// material, and form sliders. No reassignment of the live rig or its materials.
export async function exportGame(data,settings={},{level='game',renderer,addWhorl,progress=()=>{},...options}={}){
 if(!Object.hasOwn(quality,level))throw RangeError('Unknown hand detail level')
 if(settings.side&&settings.side!==data.side)throw RangeError('Solve this hand for the selected side first.')
 const color=settings.color??colors[settings.tone]??data.profile?.skin??colors.warm
 // A saved recipe remembers the ring count even while simplified loops are off.
 settings={...settings,color,rings:settings.drawn===false?0:settings.rings}
 const {size}=quality[level]
 const atlas=settings.plain?plainAtlas(data,settings.color)
  :await bakeForGame(data,settings,renderer,{addWhorl,size,progress})
 progress('Reducing the mesh')
 return gameGLB(data,atlas,{level,pose:settings.pose??'open',...options})
}
