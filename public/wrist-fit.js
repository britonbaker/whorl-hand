// Automatic wrist placement ahead of the grasp solve. A small rigid correction
// of the whole hand shares the palmar load over the device instead of letting
// one digit jam. Contact proxies are the distal and middle pads; their signed
// distance is the device field minus the pad radius. Distances are millimetres
// in the device frame, the field is negative inside the phone and the roll is
// about the centroid of the five chain roots. The parent applies
//   p' = c + Rz(roll)*(p-c) + shift
// to the chains, palm, forearm, wrist, bones and nail frames, then solves the
// digits. Nothing in the input is modified.

const SHIFT_CAP = 3.5
const ROLL_CAP = .04
const HUBER = 1.15
const LAMBDA_BAL = 1.6
const LAMBDA_COL = 26
const LAMBDA_ROLL = 1200
const RIDGE = 1e-9

const clamp = (a, b, x) => Math.max(a, Math.min(b, x))
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
const norm = a => Math.sqrt(dot(a, a))
const finite = x => typeof x === 'number' && Number.isFinite(x)

function point(p) {
  if (Array.isArray(p)) {
    if (!finite(p[0]) || !finite(p[1]) || !finite(p[2])) throw Error('Invalid chain point')
    return [p[0], p[1], p[2]]
  }
  if (!p || !finite(p.x) || !finite(p.y) || !finite(p.z)) throw Error('Invalid chain point')
  return [p.x, p.y, p.z]
}

// Unit outward normal of a signed distance field. The central difference is
// stable on the housing corners where the analytic field has creases.
function normalAt(field, p, scale) {
  const h = .16*clamp(.8, 1.25, scale)
  const x = field(p[0] + h, p[1], p[2]) - field(p[0] - h, p[1], p[2])
  const y = field(p[0], p[1] + h, p[2]) - field(p[0], p[1] - h, p[2])
  const z = field(p[0], p[1], p[2] + h) - field(p[0], p[1], p[2] - h)
  const l = Math.hypot(x, y, z)
  return l > 1e-7 ? [x/l, y/l, z/l] : [0, 0, 1]
}

// The phone is held by friction. More mass or less friction calls for a
// slightly deeper normal seat; a released or lightly pressed grip does not.
// The result is the depth in millimetres that the pad may sink into the skin.
function compression(state, scale) {
  const pressure = clamp(0, 1, finite(state?.gripPressure) ? state.gripPressure : .65)
  const strength = clamp(0, 1, finite(state?.strength) ? state.strength : .97)
  const closing = state?.grip === 'classic' ? strength : 1
  const mass = clamp(90, 420, finite(state?.physics?.mass) ? state.physics.mass : 200)
  const friction = clamp(.12, 1.2, finite(state?.physics?.friction) ? state.physics.friction : .58)
  const demand = mass/200*Math.sqrt(.58/friction)
  const response = (.55 + .45*pressure)*(.72 + .28*closing)
  return clamp(.07, .55, .17*demand*response)*clamp(.84, 1.16, scale)
}

// Gaussian elimination with partial pivoting on a symmetric 4x4 system.
function solve4(H, g) {
  const A = H.map((row, i) => row.concat(-g[i]))
  for (let k = 0; k < 4; k++) {
    let p = k
    for (let i = k + 1; i < 4; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i
    if (p !== k) { const t = A[p]; A[p] = A[k]; A[k] = t }
    const d = A[k][k]
    if (Math.abs(d) < RIDGE) continue
    for (let i = k + 1; i < 4; i++) {
      const f = A[i][k]/d
      if (!f) continue
      for (let j = k; j < 5; j++) A[i][j] -= f*A[k][j]
    }
  }
  const x = [0, 0, 0, 0]
  for (let i = 3; i >= 0; i--) {
    let s = A[i][4]
    for (let j = i + 1; j < 4; j++) s -= A[i][j]*x[j]
    x[i] = Math.abs(A[i][i]) < RIDGE ? 0 : s/A[i][i]
  }
  return x
}

export function fitWrist(chains, obstacle, widths, state, scale = 1) {
  if (!Array.isArray(chains) || !chains.length) throw Error('Expected digit chains')
  if (typeof obstacle !== 'function') throw Error('Expected an obstacle field')
  if (!Array.isArray(widths) || widths.length !== chains.length) throw Error('Expected one width per chain')
  if (!finite(scale) || scale <= 0) throw RangeError('Invalid hand scale')

  const digits = chains.map((chain, d) => {
    if (!Array.isArray(chain?.nodes) || chain.nodes.length < 2) throw Error('Invalid chain')
    const w = widths[d]
    if (!finite(w) || w <= 0) throw RangeError('Invalid digit width')
    const radii = Array.isArray(chain.radii) ? chain.radii : null
    return {nodes: chain.nodes.map(point), radii, w, d}
  })
  const count = digits.length

  // The roll pivot is the centroid of the five roots. The parent recomputes
  // the same point with equal weights, so the transform composes exactly.
  const center = [0, 0, 0]
  for (const g of digits) for (let a = 0; a < 3; a++) center[a] += g.nodes[0][a]/count

  // A pad that sinks by this much is seated, neither hovering nor crushing.
  // The target is negative because the field is measured at the pad centre.
  const target = -compression(state, scale)
  const pads = [], cores = []

  // Contact proxies are the fingertips. The middle station only trims the
  // wrap; its pre-solve clearance is large and must not drag the wrist. The
  // proximal phalanx never votes here because the digit solve seats it.
  for (const g of digits) {
    const last = g.nodes.length - 1
    const a = g.nodes[last - 1], b = g.nodes[last]
    for (const t of [.25, .5, .75, 1]) {
      const p = [a[0] + (b[0] - a[0])*t, a[1] + (b[1] - a[1])*t, a[2] + (b[2] - a[2])*t]
      const radius = (7.12 - .46*t)*g.w
      pads.push({p, r: radius, w: t < .5 ? .7 : 1, d: g.d, n: normalAt(obstacle, p, scale)})
    }
    if (last > 1) {
      const m = g.nodes[last - 2]
      const t = .94
      const p = [m[0] + (a[0] - m[0])*t, m[1] + (a[1] - m[1])*t, m[2] + (a[2] - m[2])*t]
      const radius = (8.15 - .44*t)*g.w
      pads.push({p, r: radius, w: .12, d: g.d, n: normalAt(obstacle, p, scale)})
    }
    // Conservative core radii from the rig keep the skeleton, and therefore
    // bone and nail, out of the housing and the camera island.
    for (let i = 0; i < g.nodes.length; i++) {
      const r = g.radii && finite(g.radii[i]) ? Math.max(0, g.radii[i]) : 3.4*g.w
      cores.push({p: g.nodes[i], r, n: normalAt(obstacle, g.nodes[i], scale)})
    }
  }

  // Gate once from the incoming clearance. Pads that already hover are not
  // yet load bearing and must not dominate the wrist frame. A fixed gate
  // also stops the optimiser from abandoning a pad it has pushed away. The
  // total weight is restored so a hand far from the device still gets the
  // same absolute pull as a hand already near it.
  let gated = 0, plain = 0
  for (const q of pads) {
    const gap = obstacle(q.p[0], q.p[1], q.p[2]) - q.r
    const r = Math.max(0, gap)/(2.2*scale)
    q.gate = 1/(1 + r*r)
    gated += q.w*q.gate
    plain += q.w
  }
  if (gated > 0) for (const q of pads) q.gate *= plain/gated

  // A single outward reference for the anisotropic translation prior. The
  // wrap can cancel the mean normal; fall back to the thickness axis.
  const outward = [0, 0, 0]
  for (const q of pads) for (let a = 0; a < 3; a++) outward[a] += q.n[a]*q.w*q.gate
  const ol = norm(outward)
  if (ol < .12) { outward[0] = 0; outward[1] = 0; outward[2] = 1 }
  else for (let a = 0; a < 3; a++) outward[a] /= ol

  const mass = clamp(90, 420, finite(state?.physics?.mass) ? state.physics.mass : 200)
  const friction = clamp(.12, 1.2, finite(state?.physics?.friction) ? state.physics.friction : .58)
  // In-plane sliding changes the grip far more than seating the pads. Low
  // friction and a heavier device raise the price of tangential drift.
  const lambdaN = 3.2
  const lambdaT = 6.5*clamp(.8, 1.75, (.55 + .45*Math.sqrt(.58/friction))*(.9 + .1*mass/200))
  const lambdaR = LAMBDA_ROLL
  const margin = .45*clamp(.8, 1.2, scale)

  const acc = digits.map(() => ({w: 0, s: 0, j: [0, 0, 0, 0]}))
  const H = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]
  const g = [0, 0, 0, 0]
  let totalJ = null

  function assess(t, gradient) {
    const co = Math.cos(t[3]), si = Math.sin(t[3])
    for (const a of acc) { a.w = 0; a.s = 0; a.j[0] = a.j[1] = a.j[2] = a.j[3] = 0 }
    if (gradient) {
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) H[i][j] = 0
        g[i] = 0
      }
    }
    let cost = 0
    for (const q of pads) {
      const px = q.p[0] - center[0], py = q.p[1] - center[1], pz = q.p[2] - center[2]
      const rx = co*px - si*py, ry = si*px + co*py
      const x = center[0] + rx + t[0], y = center[1] + ry + t[1], z = center[2] + pz + t[2]
      const gap = obstacle(x, y, z) - q.r
      const res = gap - target
      const a = Math.abs(res)
      cost += q.w*q.gate*(a <= HUBER ? .5*a*a : HUBER*(a - .5*HUBER))
      const hw = a <= HUBER ? 1 : HUBER/a
      const w = q.w*q.gate*hw
      const A = acc[q.d]
      A.w += w
      A.s += w*res
      const j = [q.n[0], q.n[1], q.n[2], -q.n[0]*ry + q.n[1]*rx]
      if (gradient) {
        for (let a = 0; a < 4; a++) {
          A.j[a] += w*j[a]
          g[a] += w*j[a]*res
          for (let b = 0; b < 4; b++) H[a][b] += w*j[a]*j[b]
        }
      }
    }

    // Share the mean residual between digits. Distant digits are softly
    // gated so an unreachable pad cannot drag the rest of the hand.
    let W = 0, mean = 0
    for (const A of acc) if (A.w > 0) { W += A.w; mean += A.w*(A.s/A.w) }
    if (W > 0) {
      mean /= W
      totalJ = [0, 0, 0, 0]
      if (gradient) for (const A of acc) if (A.w > 0) for (let a = 0; a < 4; a++) totalJ[a] += A.j[a]
      for (const A of acc) {
        if (!A.w) continue
        const m = A.s/A.w
        const gate = 1/(1 + (m/(2.8*scale))**2)
        const diff = m - mean
        cost += .5*LAMBDA_BAL*gate*diff*diff
        if (!gradient) continue
        const j = [0, 0, 0, 0]
        for (let a = 0; a < 4; a++) j[a] = A.j[a]/A.w - totalJ[a]/W
        for (let a = 0; a < 4; a++) {
          g[a] += LAMBDA_BAL*gate*j[a]*diff
          for (let b = 0; b < 4; b++) H[a][b] += LAMBDA_BAL*gate*j[a]*j[b]
        }
      }
    }

    // Collision guard. The pads may compress by a fraction of a millimetre,
    // but a core radius crossing the field pushes the whole hand back out.
    for (const k of cores) {
      const px = k.p[0] - center[0], py = k.p[1] - center[1], pz = k.p[2] - center[2]
      const rx = co*px - si*py, ry = si*px + co*py
      const x = center[0] + rx + t[0], y = center[1] + ry + t[1], z = center[2] + pz + t[2]
      const deficit = margin - (obstacle(x, y, z) - k.r)
      if (deficit <= 0) continue
      cost += .5*LAMBDA_COL*deficit*deficit
      if (!gradient) continue
      const j = [-k.n[0], -k.n[1], -k.n[2], k.n[0]*ry - k.n[1]*rx]
      for (let a = 0; a < 4; a++) {
        g[a] += LAMBDA_COL*j[a]*deficit
        for (let b = 0; b < 4; b++) H[a][b] += LAMBDA_COL*j[a]*j[b]
      }
    }

    cost += .5*(lambdaN*dot(t, outward)**2 + lambdaT*Math.max(0, dot(t, t) - dot(t, outward)**2) + lambdaR*t[3]*t[3])
    if (gradient) {
      const along = dot(t, outward)
      for (let a = 0; a < 3; a++) {
        const row = outward[a]*(lambdaN - lambdaT)
        for (let b = 0; b < 3; b++) H[a][b] += lambdaT*(a === b ? 1 : 0) + row*outward[b]
        g[a] += lambdaT*t[a] + row*along
      }
      H[3][3] += lambdaR
      g[3] += lambdaR*t[3]
    }
    return cost
  }

  const project = t => {
    const s = [t[0], t[1], t[2]]
    const l = norm(s)
    if (l > SHIFT_CAP) for (let a = 0; a < 3; a++) t[a] = s[a]*SHIFT_CAP/l
    t[3] = clamp(-ROLL_CAP, ROLL_CAP, t[3])
    return t
  }

  const before = assess([0, 0, 0, 0], false)
  let t = [0, 0, 0, 0]
  let cost = before
  for (let iteration = 0; iteration < 14; iteration++) {
    assess(t, true)
    const step = solve4(H, g)
    const sl = Math.hypot(step[0], step[1], step[2])
    const limit = 1.5*clamp(.8, 1.25, scale)
    if (sl > limit) for (let a = 0; a < 3; a++) step[a] *= limit/sl
    step[3] = clamp(-.015, .015, step[3])
    if (norm(step) < 1e-5) break
    let accepted = false
    for (let alpha = 1; alpha >= 1/64; alpha /= 2) {
      const next = project([t[0] + alpha*step[0], t[1] + alpha*step[1], t[2] + alpha*step[2], t[3] + alpha*step[3]])
      const value = assess(next, false)
      if (value < cost - 1e-10) {
        t = next
        cost = value
        accepted = true
        break
      }
    }
    if (!accepted) break
    if (Math.hypot(step[0], step[1], step[2]) < 1e-3 && Math.abs(step[3]) < 1e-5) break
  }

  // The prior solution is always admissible. Never return a worse fit.
  if (!(cost < before) || !Number.isFinite(cost)) {
    t = [0, 0, 0, 0]
    cost = before
  }
  if (norm(t) < 1e-6) t[0] = t[1] = t[2] = 0
  if (Math.abs(t[3]) < 1e-8) t[3] = 0
  return {shift: [t[0], t[1], t[2]], roll: t[3], scoreBefore: before, scoreAfter: cost}
}
