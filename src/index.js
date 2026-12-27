// The ready hand: load a baked file and bend it.
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {attachRig} from '../public/rigged-hand.js'
export {attachRig, evaluate} from '../public/rigged-hand.js'
export {finishHand} from './finish.js'

// Returns {scene, mesh, meshes, bones, rig, setBends, bends}. Units are meters.
// Without a url it loads the hand that comes with this package (a right hand).
export async function loadHand(url = new URL('../public/rigs/hand.glb', import.meta.url).href) {
  const {scene, animations} = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)
  const hand = attachRig(scene)
  hand.scene = scene; hand.animations = animations
  // The skin moves far from its resting box, so do not let three hide it by that box.
  for (const m of hand.meshes) m.frustumCulled = false
  return hand
}
