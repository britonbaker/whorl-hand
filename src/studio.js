// Optional generator entry. Normal game playback only needs the exported GLB.
import {solveForm} from '../public/form-mesh.js'
import {blendShape,shapes,formProfile} from '../public/proportions.js'
import {bindForm} from './form-hand.js'
import {finishOptions} from './form-skin.js'
import {studioOptions,filmSettings,filmLook} from './film-look.js'
export {filmLook,studioOptions}

// Keep the expensive solve separate so it can also run in a worker.
export function studioRecipe(options={}){
 const defaults=filmSettings(blendShape,shapes)
 const {side,blend,age,look,pose}= {...defaults,...options}
 if(!['left','right'].includes(side))throw RangeError('Expected left or right')
 if(!Object.hasOwn(shapes,look))throw RangeError('Unknown hand shape')
 const shape={...blendShape(shapes[look],blend,age),...options.shape}
 const color=options.color??filmLook.color,print=options.print??filmLook.print
 const profile=formProfile(shape,{...options.profile,print,palmLines:0})
 const settings={...defaults,look,shape,side,age,blend,color,print,pose,
   spacing:options.spacing??defaults.spacing,coreDensity:options.coreDensity??defaults.coreDensity,
   skinEdits:{...options.skinEdits},adjusted:Object.keys(options.skinEdits??{}),rings:0}
 return {settings,profile,side,pitch:options.pitch??filmLook.pitch}
}

export async function bindStudioHand(addWhorl,data,settings=studioRecipe({side:data.side}).settings){
 if(typeof addWhorl!=='function')throw TypeError('Pass addWhorl from whorl-three')
 if(data.side!==settings.side||data.profile.palmLines!==0)
   throw Error('Solve the studio recipe on this side with palmLines set to 0')
 const model=bindForm(data,settings.color)
 try{
   await model.dress(addWhorl,studioOptions(finishOptions(settings),data.profile.foldDepth))
   model.hand.mesh.material[0].roughness=filmLook.material.roughness+.025
   model.pose(settings.pose??'open')
   model.finish.update(0)
   return Object.assign(model,{settings})
 }catch(error){model.dispose();throw error}
}

export async function createStudioHand(addWhorl,options={}){
 if(typeof addWhorl!=='function')throw TypeError('Pass addWhorl from whorl-three')
 const recipe=studioRecipe(options)
 const data=solveForm(recipe,options.progress)
 return bindStudioHand(addWhorl,data,recipe.settings)
}
