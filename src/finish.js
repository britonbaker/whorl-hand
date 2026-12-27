import {BufferAttribute, BufferGeometry, MeshPhysicalMaterial, SkinnedMesh} from 'three'

// Hand Studio exports skin, nails and fading forearm as three primitives,
// all indexed into the SAME streams. Present the complete surface to Whorl
// so that it can find the actual nail plates, not paint a second set on
// the skin beneath. Share the skeleton and all corrective shapes.
const busy = new WeakSet()
export async function finishHand(hand, addWhorl, options = {}) {
  const {mesh, meshes, rig} = hand
  const {roundTips: refine, roundJoints: soften, profile, ...settings} = options
  if (busy.has(mesh)) throw Error('This hand already has a finish. Dispose it before adding another.')
  const source = mesh.geometry, P = source.attributes.position
  for (const part of meshes) {
    const g = part.geometry
    if (!g.index || g.attributes.position !== P || part.parent !== mesh.parent ||
        part.skeleton !== mesh.skeleton || !part.matrix.equals(mesh.matrix)) {
      throw Error('finishHand expects a Hand Studio export with shared vertices and one skeleton.')
    }
  }
  const geometry = new BufferGeometry()
  for (const [key, value] of Object.entries(source.attributes)) geometry.setAttribute(key, value)
  geometry.morphAttributes = source.morphAttributes
  geometry.morphTargetsRelative = source.morphTargetsRelative
  const indices = new Uint32Array(meshes.reduce((n, m) => n + m.geometry.index.count, 0))
  let start = 0
  for (const [i, m] of meshes.entries()) {
    const index = m.geometry.index
    indices.set(index.array, start)
    geometry.addGroup(start, index.count, i)
    start += index.count
  }
  geometry.setIndex(new BufferAttribute(indices, 1))
  const plain = meshes.map(m => m.material)
  const material = new MeshPhysicalMaterial({
    color: options.color ?? mesh.material.color, vertexColors: !!source.attributes.color,
    roughness: .53, ior: 1.4, transparent: plain.some(m => m.transparent)
  })
  const surface = new SkinnedMesh(geometry, material)
  surface.name = 'Whorl Hand'
  surface.matrix.copy(mesh.matrix)
  surface.matrix.decompose(surface.position, surface.quaternion, surface.scale)
  surface.bindMode = mesh.bindMode
  surface.bind(mesh.skeleton, mesh.bindMatrix)
  surface.morphTargetInfluences = mesh.morphTargetInfluences
  surface.morphTargetDictionary = mesh.morphTargetDictionary
  surface.frustumCulled = false
  surface.castShadow = mesh.castShadow
  surface.receiveShadow = mesh.receiveShadow
  const shown = meshes.map(m => m.visible)
  // The plain draw also uses the joined index. This avoids uploading the
  // same hundred morph targets to the GPU once per primitive while fitting.
  busy.add(mesh)
  mesh.geometry = geometry
  mesh.material = plain
  for (const m of meshes.slice(1)) m.visible = false
  let whorl, plates, tips, joints, baked, fitted
  let disposed = false, enabled = false, baking = false, nailFinish = true
  // Keep the fitted geometry and the skin draw intact during comparisons.
  // The bake temporarily owns the material slots. Restore the latest choice
  // when its original live materials are rebound, including after a failure.
  function applyNailFinish() {
    if (!plates || disposed || baking || baked) return
    fitted.mantle.value = nailFinish ? fitted.natural : 0
    plain.forEach((m, i) => {
      if (m.name === 'Nail') surface.material[i] = nailFinish ? plates : m
    })
  }
  // The optional close-up mesh replaces a range in the live skin draw.
  // Keep all original triangles in the atlas, even when the viewer
  // changes modes during an asynchronous bake.
  function detail() {
    tips?.show(enabled && !baking && !baked)
    joints?.update(enabled && !baking && !baked ? hand.bends : null)
  }
  const show = value => {
    enabled = !!value
    detail()
    surface.visible = enabled
    mesh.visible = !enabled
    if (enabled) whorl.update()
  }
  function dispose() {
    if (disposed) return
    disposed = true
    enabled = false
    baked?.undo()
    surface.material = material
    tips?.dispose()
    whorl?.dispose()
    plates?.dispose()
    surface.removeFromParent()
    mesh.geometry = source
    mesh.material = plain[0]
    meshes.forEach((m, i) => { m.visible = shown[i] })
    material.dispose()
    geometry.dispose()
    busy.delete(mesh)
  }
  try {
    // A matching studio plate has its own keratin shader. Do not also
    // compile the generic nail layer on the skin below it.
    if (settings.nails == null && plain.some(m => m.name === 'Nail')) {
      const {studioPlates} = await import('./plates.js')
      fitted = studioPlates(hand, geometry, material.color, profile)
      plates = fitted?.plate
      if (plates) settings.nails = false
    }
    whorl = await addWhorl(surface, {
      side: rig.side ?? 'right', ...settings,
      ridges: options.ridges === false ? false : {resolution: 2, ...options.ridges},
      // The SDF already shaped the joint folds.
      creases: options.creases === false ? false : {joints: false, ...options.creases}
    })
    fitted?.attach(material)
    if (plates) surface.material = plain.map(m => m.name === 'Nail' ? plates : material)
    if (refine && plates) {
      const {roundTips} = await import('./tips.js')
      tips = roundTips(surface, plain.findIndex(m => m.name === 'Skin'), material)
    }
    if (plates) {
      const layer = whorl.hands[0], bake = layer.bake.bind(layer)
      layer.bake = async (...args) => {
        if (disposed) throw Error('This finish has been disposed.')
        if (baking || baked) throw Error('A bake is active. Undo it before starting another.')
        baking = true
        detail()
        try {
          const result = await bake(...args)
          if (disposed) {
            result.undo()
            throw Error('The hand was disposed during the bake.')
          }
          baked = result
          const undo = result.undo.bind(result)
          result.undo = () => {
            if (baked !== result) return
            undo()
            baked = null
            applyNailFinish()
            detail()
          }
          return result
        } finally {
          baking = false
          applyNailFinish()
          if (!disposed) detail()
        }
      }
    }
    mesh.parent.add(surface)
    if (soften && plates && !rig.roundJoints) {
      const {roundJoints} = await import('./joints.js')
      joints = roundJoints(hand, surface, tips)
    }
    show(true)
    return {
      whorl, surface, dispose, plates, tips, joints,
      get nailFinishEnabled() { return !!plates && !disposed && nailFinish },
      set nailFinishEnabled(value) {
        if (!plates || disposed || nailFinish === !!value) return
        nailFinish = !!value
        applyNailFinish()
      },
      get enabled() { return enabled },
      set enabled(value) { if (!disposed) show(value) },
      update(dt) {
        if (!enabled || disposed) return
        if (!baking && !baked) joints?.update(hand.bends)
        whorl.update(dt)
      }
    }
  } catch (error) {
    dispose()
    throw error
  }
}
