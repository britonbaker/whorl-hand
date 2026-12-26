# Whorl Hand

A human hand for Three.js. Load it and pose it with five numbers, or change its shape and bake your own.

![Four 3D hands: open, relaxed, pointing and in a fist, in four skin tones](images/hand.jpg)

*One hand, four poses. The skin is [Whorl](https://github.com/britonbaker/whorl).*

## A ready hand

It isn't on npm yet. Pack it from a copy of this repo with `npm pack`, then in your project run `npm install three ./whorl-hand-0.1.0.tgz`.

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

The skin in the ready file is plain. [Whorl](https://github.com/britonbaker/whorl) (`npm install whorl-three`) adds the prints, creases and skin you see above:

```js
import {addWhorl} from 'whorl-three'

for (const m of hand.meshes) m.material.color.set('#8a5a3c')
await addWhorl(hand.scene, {side: 'right', creases: {joints: false}})
```

Keep both options. The bones in this file don't say which hand they belong to, and the hand already has folds at its joints, so Whorl shouldn't draw a second set.

## Try it here

With [Node](https://nodejs.org) 22 or newer, on a Mac, Windows or Linux:

```
node tools/serve.mjs
```

It needs no install and prints four links: the ready hand, **Hand Studio** (change the shape, save, bake), the **live hand** (pose it, press it, follow your own hand with the camera) and a skin study. Any static file server works too, started in this folder.

Photos and camera pictures stay on your device. The first time you use one, the page loads the hand tracker from jsDelivr and Google.

## What is an SDF, and what is baked?

An SDF is a formula that says how far any point is from the skin. This hand is a set of such formulas: a tube for each finger, muscle pads, webs, tendons, nails. Nobody sculpted a mesh. When you move a slider or bend a finger, the studio works the formulas out again and wraps a new skin around the result. That looks best and is slow.

So for a game or a page the hand is **baked**. The studio poses the formula hand many times and stores one ordinary skinned mesh, its bones and 100 small shape corrections. `setBends` mixes those, which takes a fraction of a millisecond. What you load is a normal GLB file, not an SDF.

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

Creatures have one to four fingers, with or without a thumb, and claws, nails or bare tips. `tissueControls` lists every body setting with its range.

## Bake your own

About ten minutes on a desktop computer:

```
npm install
node tools/rig.mjs my-hand.glb right my-shape.json
node tools/pack-glb.mjs my-hand.glb my-hand-small.glb
```

`my-shape.json` holds a profile like the one above, or a scene saved from Hand Studio. The second tool makes the file about four times smaller. Load either one with `loadHand('my-hand-small.glb')`.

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
