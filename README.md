# Whorl Hand

A human hand for Three.js. Load it and pose it with five numbers, or change its shape and bake your own.

![Four 3D hands: open, relaxed, pointing and in a fist, in four skin tones](https://raw.githubusercontent.com/britonbaker/whorl-hand/main/images/hand.jpg)

*One hand, four poses. The skin is [Whorl](https://github.com/britonbaker/whorl).*

## A ready hand

```sh
npm install three whorl-hand whorl-three
```

For the plain hand alone, use `npm install three whorl-hand`. The examples below use Three.js 0.188.0 and assume you have a Three.js scene.

```js
import {loadHand} from 'whorl-hand'

const hand = await loadHand()
scene.add(hand.scene)
hand.setBends([1, 1, 1, 1, 1, -.8])   // a fist
```

`setBends` takes one number per digit, thumb to little finger, from 0 (flat) to 1 (closed). The sixth is optional: how far the thumb opens, from -1 (across the fingers) to 1 (wide). Call it on every frame if you like. The hand is a right hand in meters, 18.5 cm from wrist to fingertip plus some forearm. It has 21 bones with plain names (`hand`, `index_proximal`, …).

The ready file is 14 MB. Some bundlers move packages around and lose it. In Vite, hand the file over yourself:

```js
import url from 'whorl-hand/hand.glb?url'
const hand = await loadHand(url)
```

### Add the skin

`loadHand()` gives you the small, plain rig. The [interactive example](https://github.com/britonbaker/whorl-hand/blob/main/examples/index.html) puts [Whorl](https://github.com/britonbaker/whorl) on that rig, keeps its nail plates and adds soft shadows. Choose **Plain** or **Whorl** to compare the materials without moving the camera. Choose **Fingerprint** and then **Nail** to travel around one index finger.

```js
import {finishHand} from 'whorl-hand'
import {addWhorl} from 'whorl-three'

const finish = await finishHand(hand, addWhorl, {
  color: '#bd8363',
  print: 'W-0032',
  roundTips: true,
  roundJoints: true
})

hand.setBends([.22, .26, .32, .38, .44, 0])
finish.update()             // call after posing
finish.enabled = false      // see the plain rig
finish.enabled = true       // same pose, finished skin
// finish.dispose()         // restore the original meshes when done
```

The helper reads the hand side from the rig and leaves the existing joint folds alone. It joins the skin, nail and forearm draws while fitting and keeps the bones and corrective shapes. For a hand baked from a custom profile, pass the same `profile` to `finishHand`. If the nail coordinates differ, the generic Whorl material takes over. `roundTips` adds geometry only at the fingertips of matching hands. `roundJoints` smooths the outer knuckles in deep bends. Call `finish.update()` after changing the pose. The bake uses the original triangles at rest.

Use `whorl-three` 0.7.4 for the Studio finish and for baking skin and nails together. For a plain glTF viewer, use a GLB containing textures. Custom Three.js shaders and studio lights stay in the application.

## The hand from the film

[Try the editor](https://whorl.britonbaker.com/studio/). To generate the same hand in your scene, install `three`, `whorl-hand` and `whorl-three`. The optional Studio entry runs the SDF solve once, fits the nail plates and grows the print on that shape. Add your own scene lights and environment.

```js
import { createStudioHand } from 'whorl-hand/studio'
import { addWhorl } from 'whorl-three'

const model = await createStudioHand(addWhorl)
scene.add(model.scene)
model.pose('relax')
model.finish.update(0)
// model.finish.nailFinishEnabled = false  // compare the plain plates
// model.dispose()                         // when the hand leaves the scene
```

For a different palm, pass `{ shape: { palmWidth: .94 } }` as the second argument. The film uses .89. You can also pass `side` (`'right'` or `'left'`), `color`, `print`, `blend` and `age` (both from −1 to 1). The palm lines come from the material once. The underlying shape keeps its own finger folds.

The initial solve is CPU intensive. For an interactive app, pass the result of `studioRecipe(options)` from `whorl-hand/studio` to `solveForm(recipe)` from `whorl-hand/game` in a worker and call `bindStudioHand(addWhorl, data, recipe.settings)` on the main thread. For a game, bake a GLB once and load that file at runtime.

## Source examples

The npm package includes the ready rig, baker and game export API. The editors run separately from a source checkout with [Node](https://nodejs.org) 22 or newer.

```
node tools/serve.mjs
```

The server prints links to the examples available in that checkout. The editor controls below refer to `examples/parametric.html` in the development version. You can also generate a hand directly with the npm API.

### Export for games

Use **Save** for editable settings. Use **Export GLB** for one portable asset in the current pose. Changing the starting look preserves the selected lighting. The lighting, camera, autofocus and backdrop stay in the editor.

| Detail | Target triangles | Texture size |
| --- | ---: | ---: |
| Distant | 2,600 | 512 × 512 |
| Game | 9,800 | 1,024 × 1,024 |
| Close-up | 26,500 | 2,048 × 2,048 |

Each file contains one skinned mesh in metres, 21 bones, three shape corrections and the clips **Grip**, **Open**, **Relaxed**, **Point**, **Fist** and **Reach**. The standard surface stores color, tangent-space normals and packed occlusion, roughness and metallic values in the file. **Plain** uses vertex colors. The GLB plays with standard glTF skinning. Use the higher level for fingers near the camera. Keep the full studio for macro shots where you need the live material.

Load exported files with a regular glTF loader. The original 14 MB **ready hand** still uses `loadHand` and `setBends`. Its extra pose data supports independent continuous bends. The smaller export uses standard clips, joints and morph weights.

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { AnimationMixer } from 'three'

const hand = await new GLTFLoader().loadAsync('./Whorl-Game.glb')
scene.add(hand.scene)
const mixer = new AnimationMixer(hand.scene)
mixer.clipAction(hand.animations.find(c => c.name === 'Grip')).play()
// Call mixer.update(deltaSeconds) in the game's frame loop.
```

To generate a hand in a browser, pass a Three.js `WebGLRenderer` as `renderer`. For a plain export, set `plain: true` in `settings` and omit `renderer` and `addWhorl`. The first solve can run in a worker.

```js
import { shapes, formProfile } from 'whorl-hand/baker'
import { solveForm, exportGame } from 'whorl-hand/game'
import { addWhorl } from 'whorl-three'

const shape = { ...shapes.standard, palmWidth: 0.94 }
const profile = formProfile(shape)
const settings = { shape, side: 'right', pose: 'open', color: '#bd8363' }
const solved = solveForm({ profile, side: settings.side })
const { bytes, metrics } = await exportGame(solved, settings, {
  level: 'game', renderer, addWhorl
})
const glb = new Blob([bytes], { type: 'model/gltf-binary' })
```

If you have a saved recipe, replace the three lines defining `shape`, `profile` and `settings` with `const { profile, settings } = JSON.parse(await settingsFile.text())`.

The mesh reduction keeps the UV seams and skin weights. It considers the fist and pointing poses as well as the open surface. The standard export has one material and needs no runtime mesh decoder. Make separate exports for each distance level and select them in your engine.

### Edit the SDF hand

The form studio starts from editable numbers. **Slender** brings the palm in to 92%. **Cartoon** rounds the same field and starts with a softer finish. All four skin tones work with any shape. **Palm width** changes the distance between the finger bases independently of **Finger thickness** and **Wrist width**. The worker shows a draft while it computes joint corrections and fits the skin. The preview uses the solved bones between shape changes. Settings are saved as JSON. Save image exports the view as a PNG.

**Fem** and **Masc** are art directions for one SDF. The slider changes the proportions of the selected look. Changing an individual dimension keeps that dimension fixed as you move the slider. Use **↺** beside it to follow the blend again. The middle button returns to the starting proportions and preserves individual edits. **Reset shape** clears the edits. The editor also accepts `#fem`, `#masc` or `#blend=-60` on `examples/parametric.html` for matched views of the Standard hand.

The baker accepts the same settings. Pass `blendShape` a starting shape and an amount from −1 (Fem) through 0 (original) to 1 (Masc). It returns editable proportions. Apply per-dimension overrides after blending. Skin, pose and lighting stay independent.

```js
import { shapes, blendShape, formProfile } from 'whorl-hand/baker'

const shape = blendShape(shapes.standard, -0.6)
const profile = formProfile({ ...shape, palmWidth: 0.94, trim: 0.3 })
```

`palmWidth` scales finger-base spacing. `trim` measures nail extension in millimeters. The other fine controls include `thenar` (thumb pad), `joints` (joint definition) and `plate` (nail width).

**Younger to Older** is independent of the proportions slider. Try **Knuckles** and open **Skin & age details**. Adjust wrinkles, veins, soft tissue, skin slack, age spots or dryness individually. The center button keeps manual edits. **Reset shape** clears the edits and centers both sliders. The editor reads earlier settings files and saves the new fields with the same format. The local URL fragment `#age=80&blend=-60&view=knuckles` combines 80% Older with 60% Fem.

The third argument to `blendShape` runs from −1 (younger) through the original 0 to 1 (older). This is a relative appearance control. The SDF and its surface solve change soft tissue, tendons, veins and joint definition without changing the lengths of the bones. Pass the same age to the skin material. `wrinkles`, `spots` and `dryness` override the defaults from 0 to 1. The last argument to `skinForAge` selects the cartoon material.

```js
import { shapes, blendShape, formProfile, skinForAge } from 'whorl-hand/baker'

const age = 0.8
const shape = blendShape(shapes.standard, -0.6, age)
const profile = formProfile({ ...shape, palmWidth: 0.94 })
const skin = skinForAge(age, { wrinkles: 0.77, spots: 0.1, dryness: 0.5 })
```

In the example viewer, `finishOptions({ age, shape, skinEdits, adjusted, cartoon })` also sets crease depths. The extra wrinkle relief follows the solved joint positions in the skin's rest coordinates. On devices with fewer than 24 varying vectors or 16 fragment texture units it falls back to Whorl's base skin detail. A geometry export carries the fitted shape. The live shader detail requires the material.

Hover over a pad or nail to focus on the visible surface. Tap on a touch screen. Drag to orbit. With the canvas selected, **F** focuses on the center and **Escape** returns to the starting plane. **AF** turns this off. The focus preview uses the current depth buffer. Once the focus settles, the renderer combines views from different positions across the lens.

**Ridge spacing** changes the pitch across the print. **Loop & whorl density** tightens the center, leaving arches alone. The value in millimeters under the controls describes the pattern before it bends around the finger. The final distance varies over the pad. **Use drawn rings** restores the simpler cartoon print.

In the skin study, **Fingerprint** lets you move the key light across a fingertip. **Pressure** compresses and releases the pad. You can open the print directly with `examples/study.html#print`.

Photos and camera pictures stay on your device. The first time you use one, the page loads the hand tracker from jsDelivr and Google.

## What is an SDF, and what is baked?

An SDF is a formula that says how far any point is from the skin. This hand is a set of such formulas: a tube for each finger, muscle pads, webs, tendons, nails. Nobody sculpted a mesh. When you move a slider or bend a finger, the studio works the formulas out again and wraps a new skin around the result. That looks best and is slow.

For the **ready rig**, the studio poses the formula hand many times and stores an ordinary skinned mesh, its bones and 100 small shape corrections. `setBends` mixes those in a fraction of a millisecond. The **game export** keeps three shape corrections and six animation clips for a smaller file. Both are ordinary GLBs. Keep the editable parameters to regenerate the SDF.

## Change the shape

In Hand Studio you do this with sliders. In code it is one object:

```js
import {createHand} from 'whorl-hand/baker'
import {creatures} from 'whorl-hand/creatures'

const profile = {
  size: 195,               // wrist to middle fingertip, mm
  width: 1.05,             // whole hand
  anatomy: {
    stylize: .6,           // 0 real, 1 cartoon
    forearm: 1.15,         // slim .81 to strong 1.22
    plate: 1.08,           // nail width
    tendons: 1.5, veins: .8
  }
}
const hand = await createHand({side: 'right', profile})     // a mesh in mm, straight from the formulas
scene.add(hand.root)

await createHand({profile: creatures.Green.profile})        // or Furry, or Scaly
```

### Reuse the form controls

```js
import {createHand, formProfile, shapes, colors} from 'whorl-hand/baker'

const profile = formProfile({...shapes.slender, palmWidth: .94}, {
  skin: colors.umber, print: 'W-0032'
})
const h = await createHand({profile})
h.setAnatomy({palmWidth: .92, wristWidth: .9, tipTaper: .95})
await h.printReady()
await h.setRidgeSpacing(.95)
await h.setCoreDensity(1.15)
```

The `proportions` export lists each control’s label, minimum, maximum and default. Palm width runs from .85 to 1.15. The original `profile.width` still scales the whole hand. The `film` control runs from 0 to 1 for a continuous transition to rounded fingers and palm.

Spacing accepts .7 through 2.5 and core density accepts 1 through 1.3. Pass `null` to restore each default. These setters refit the print without changing the mesh or contacts. A profile with a spacing or density setting and no ID uses W-0032.

### Keep a print while changing the shape

The editor, the live hand and the material study use the same fingertip solver as the ready example. The generator accepts a Whorl ID in the profile.

```js
const model = await createHand({side: 'right', profile: {...profile, print: 'W-0032'}})
model.setPose('relax')
model.setAnatomy({pads: 1.05})
await model.printReady()
console.log(model.ridges[1])    // index finger, including the measured pitch
```

A pose reuses the fitted print. A change in pad dimensions may move the ridges to fit the new surface. The same ID can produce different patterns on the left and right hands. The generator keeps its lightweight print path when you omit `profile.print`, `ridgeSpacing` and `coreDensity`. The pattern is synthetic and is never taken from a photograph.

Creatures have one to four fingers, with or without a thumb, and claws, nails or bare tips. `tissueControls` lists every body setting with its range.

## Bake your own

For a full rig with independent finger bends, allow about ten minutes on a desktop. Run these commands in a project where you installed `whorl-hand`. The optional compression step uses `meshoptimizer`.

```sh
node node_modules/whorl-hand/tools/rig.mjs my-hand.glb right my-shape.json
npm install --save-dev meshoptimizer@^0.25.0
node node_modules/whorl-hand/tools/pack-glb.mjs my-hand.glb my-hand-small.glb
```

`my-shape.json` holds a profile like the one above, or a scene saved from Hand Studio. The packing tool reduces the file size. Pass the URL of either file to `loadHand`, for example `loadHand('./my-hand-small.glb')`.

The studio can bake in the browser as well, and so can your own code:

```js
import {createHand, bakeRig, writeRigGLB} from 'whorl-hand/baker'

const hand = await createHand({side: 'right', profile})
const file = writeRigGLB(await bakeRig(hand, {progress: p => console.log(p)}))
```

## Where the measurements come from

The skeleton is worked out from published measurements and our own choices, in [`public/guides.js`](public/guides.js). It is not taken from a 3D model or a scan.

- **Finger and palm bone lengths** come from X-rays of 66 adults ([Buryanov and Kotiuk, 2010](https://www.scielo.cl/scielo.php?script=sci_arttext&pid=S0717-95022010000300015)).
- **How far each finger reaches, and how thick its joints are:** midway between the average man and the average woman in two US Air Force hand surveys, 359 people (Garrett, 1970, AMRL-TR-69-42 and 69-26).
- **The width of the palm:** a US Army hand survey of 2,307 people (Greiner, 1991, NATICK/TR-92/011).
- **Outlines** (fingertips, thumb, webs, the edge of the palm) follow sizes read off photographs, 17 to 52 hands for each part. The photographs are not in this repo.
- **The wrist** follows a US Army survey of 6,068 people. The forearm's outline was fitted to Blender Studio's free (CC0) human models.
- **The rest is our own choice:** how the fingers fan out and rest, how they close, where the fingertips sit on a phone, and that a nail takes about 70% of its finger's width. We tuned these by eye toward the look of an earlier hand of ours.

It is one average adult hand. It is not a medical model.

## Still wrong

- In a fist the thumb lies a little too steep. The hollow beside the index finger and the one at the base of the thumb are too deep.
- The middle finger joints bend about 90 degrees. Real ones reach 100 to 110.
- On the way to a fist the thumb swings out too far.
- Seen from the side, the knuckles turn too sharply.
- Skin does not really squash where fingers meet. The baked corrections only imitate it.
- The live page's soft skin needs WebGPU. Without it the hand still moves, but does not dent.

## License

MIT, see [LICENSE](LICENSE). Work by others keeps its own license, listed in [THIRD-PARTY.md](THIRD-PARTY.md).
