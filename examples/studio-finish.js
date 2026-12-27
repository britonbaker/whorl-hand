// whorl-three builds the Studio palm at fit time, before the first upload.
// The editor and movie share the actual generated field with game exports.
import {filmLook} from '../src/film-look.js'
export function applyStudio(model,opt=filmLook.material){
 const layer=model.finish.whorl.hands[0].creases
 if(!layer?.layer||layer.carved?.palmFolds)throw Error('Expected one generated palm')
 model.hand.mesh.material[0].roughness=opt.roughness+.025
 return layer.layer
}
