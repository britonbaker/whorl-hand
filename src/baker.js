// Build a hand from numbers and bake it into a file you can load anywhere.
// Works in a page and in Node 22 or newer. Baking takes about ten minutes.
export {createHand, tissueControls, anatomy, proportions, shapes, colors, blendShape, formProfile} from '../public/hand-kit.js'
export {skinControls,skinDetails,skinForAge} from '../public/skin-age.js'
export {bakeRig} from '../public/rig-bake.js'
export {writeRigGLB} from '../public/rig-glb.js'
export {tuneExact} from '../public/volume.js'
