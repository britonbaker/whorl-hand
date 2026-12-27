import {skinForAge} from '../public/skin-age.js'

// The short, rounded pad stretches the loop near the tip. Give the
// center a stronger pull, keeping the rest of the pad near .46 mm.
export const cartoonSpacing=1.10,cartoonCore=1.26
// Apply the same overrides to the initial fit, live edits and JSON exports.
export function finishSkin({age=0,skinEdits={},cartoon=false,adjusted=[]}={}){
 const skin=skinForAge(age,skinEdits,cartoon)
 // A manual vein setting leaves both the colour and the relief to the
 // SDF vessels. Whorl would otherwise add a second faint pattern.
 if(adjusted.includes('veins'))skin.veins=0
 return skin
}
export function finishOptions(settings={}){
 const {cartoon=false,spacing=cartoon?cartoonSpacing:1,coreDensity=cartoon?cartoonCore:1.15,color,print,rings=0,shape,age=0}=settings
 const skin=finishSkin(settings)
 const joints=(shape?.film??Number(cartoon))>=.6
 return cartoon?{
  print:print??'W-3141',color,style:'stylized',
  ridges:rings
   ?{rings,...(settings.ridgeShape?{shape:settings.ridgeShape}:{}),height:.25,thickness:.22,scatter:.93}
   :{ridgeSpacing:spacing,flow:{coreDensity},height:.42,thickness:.33,scatter:.90},
  skin,creases:{joints,carved:false,depth:.22+.08*age},roundTips:false
 }:{
  color,print:print??'W-0032',
  skin,creases:{joints,depth:.19+age*(age<0?.046:.078),carvedDepth:.68+.15*age},
  ridges:{ridgeSpacing:spacing,flow:{coreDensity},height:.81,scatter:.9,thickness:.64}
 }
}
