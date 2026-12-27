// The standalone editor embeds its matching development build.
import {addWhorl} from './vendor/whorl.js'
import {bakeForGame as bake} from '../src/game-bake.js'
export const bakeForGame=(data,options,renderer,settings)=>bake(data,options,renderer,{addWhorl,...settings})
