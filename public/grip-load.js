// Quasi-static phone gravity and Coulomb friction solver.
//
// Contacts are points in phone-local millimetres with an outward normal
// (from the phone toward the skin) and a normal-load capacity in newtons.
// A contact can only push the phone along -normal. Tangential load is
// limited by the friction coefficient. The solver balances the weight of
// the phone, which acts at the centre of mass, with a minimal-norm set of
// contact forces inside the (capacity-limited) friction cones.
//
// Units: lengths mm, forces N, moments N*mm.
// The centre of mass is the moment reference, so forceError is in N and
// torqueError is in N*mm about the centre.

const GRAVITY = 9.80665
const ITERATIONS = 800
const CORRECTION_LIMIT = 1e4
const MAX_UTILIZATION = 1e6
const EPS = 1e-12

const clamp = (lo, hi, v) => (v < lo ? lo : v > hi ? hi : v)
const finite = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

function readOptions(options) {
 const source = options && typeof options === 'object' ? options : {}
 const mass = Math.max(0, finite(source.mass, 0))
 const friction = clamp(0, 10, Math.max(0, finite(source.friction, 0.7)))
 const center = [
  finite(source.center && source.center[0], 0),
  finite(source.center && source.center[1], 0),
  finite(source.center && source.center[2], 0)
 ]
 const g = source.gravity
 let gx = finite(g && g[0], 0), gy = finite(g && g[1], 0), gz = finite(g && g[2], 0)
 const gl = Math.hypot(gx, gy, gz)
 if (!(gl > 1e-9)) { gx = 0; gy = -1; gz = 0 }
 else { gx /= gl; gy /= gl; gz /= gl }
 return { mass, friction, center, gravity: [gx, gy, gz], weight: mass * 0.001 * GRAVITY }
}

function readContacts(contacts) {
 const input = Array.isArray(contacts) ? contacts : []
 const active = []
 for (let i = 0; i < input.length; i++) {
  const source = input[i] && typeof input[i] === 'object' ? input[i] : {}
  const p = source.point || []
  const n = source.normal || []
  const px = finite(p[0], NaN), py = finite(p[1], NaN), pz = finite(p[2], NaN)
  const nx = finite(n[0], NaN), ny = finite(n[1], NaN), nz = finite(n[2], NaN)
  const nl = Math.hypot(nx, ny, nz)
  if (!(Number.isFinite(px + py + pz) && Number.isFinite(nl) && nl > 1e-9)) continue
  const raw = source.capacity
  let capacity = 0
  if (raw === undefined || raw === null || raw === Infinity) capacity = Infinity
  else if (Number.isFinite(raw) && raw > 0) capacity = raw
  active.push({ index: i, point: [px, py, pz], normal: [nx / nl, ny / nl, nz / nl], capacity })
 }
 return { active, count: input.length }
}

// Set of balanced wrenches: sum(f) = -weight*gravity and
// sum((p-centre) x f) = 0. Torques use positions scaled by the largest
// contact radius so the 6x6 normal equations stay well conditioned.
function buildSystem(rows, center, length, weight, gravity) {
 const n = rows.length, cols = 3 * n
 const A = new Float64Array(6 * cols)
 const b = new Float64Array(6)
 for (let i = 0; i < n; i++) {
  const p = rows[i].point, c = 3 * i
  const qx = (p[0] - center[0]) / length
  const qy = (p[1] - center[1]) / length
  const qz = (p[2] - center[2]) / length
  A[c] = 1
  A[cols + c + 1] = 1
  A[2 * cols + c + 2] = 1
  A[3 * cols + c + 1] = -qz
  A[3 * cols + c + 2] = qy
  A[4 * cols + c] = qz
  A[4 * cols + c + 2] = -qx
  A[5 * cols + c] = -qy
  A[5 * cols + c + 1] = qx
 }
 b[0] = -weight * gravity[0]
 b[1] = -weight * gravity[1]
 b[2] = -weight * gravity[2]
 for (let k = 0; k < 6; k++) {
  let s = 0
  for (let j = 0; j < cols; j++) s += A[k * cols + j] * A[k * cols + j]
  const norm = Math.sqrt(s)
  if (!(norm > EPS)) continue
  for (let j = 0; j < cols; j++) A[k * cols + j] /= norm
  b[k] /= norm
 }
 return { A, b, cols }
}

function gram(A, cols) {
 const M = new Float64Array(36)
 for (let i = 0; i < 6; i++) for (let j = i; j < 6; j++) {
  let s = 0
  for (let k = 0; k < cols; k++) s += A[i * cols + k] * A[j * cols + k]
  M[i * 6 + j] = M[j * 6 + i] = s
 }
 return M
}

// Pseudo-inverse of a symmetric 6x6 matrix via cyclic Jacobi rotations.
// Rank deficiency is normal here: fewer than three well-spread contacts
// cannot span the full six-dimensional wrench space.
function pseudoInverse(M) {
 const n = 6
 const a = Float64Array.from(M)
 const v = new Float64Array(36)
 for (let i = 0; i < n; i++) v[i * n + i] = 1
 for (let sweep = 0; sweep < 40; sweep++) {
  let off = 0
  for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += a[p * n + q] * a[p * n + q]
  if (off < 1e-30) break
  for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
   const apq = a[p * n + q]
   if (Math.abs(apq) < 1e-20) continue
   const theta = (a[q * n + q] - a[p * n + p]) / (2 * apq)
   const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.hypot(1, theta))
   const c = 1 / Math.hypot(1, t), s = t * c
   for (let k = 0; k < n; k++) if (k !== p && k !== q) {
    const akp = a[k * n + p], akq = a[k * n + q]
    a[k * n + p] = c * akp - s * akq
    a[p * n + k] = a[k * n + p]
    a[k * n + q] = s * akp + c * akq
    a[q * n + k] = a[k * n + q]
   }
   const app = a[p * n + p], aqq = a[q * n + q]
   a[p * n + p] = c * c * app - 2 * s * c * apq + s * s * aqq
   a[q * n + q] = s * s * app + 2 * s * c * apq + c * c * aqq
   a[p * n + q] = a[q * n + p] = 0
   for (let k = 0; k < n; k++) {
    const vkp = v[k * n + p], vkq = v[k * n + q]
    v[k * n + p] = c * vkp - s * vkq
    v[k * n + q] = s * vkp + c * vkq
   }
  }
 }
 let largest = 0
 for (let i = 0; i < n; i++) largest = Math.max(largest, Math.abs(a[i * n + i]))
 const tol = Math.max(largest * 1e-9, 1e-15)
 const pinv = new Float64Array(36)
 for (let e = 0; e < n; e++) {
  const value = a[e * n + e]
  if (!(Math.abs(value) > tol)) continue
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
   pinv[i * n + j] += v[i * n + e] * v[j * n + e] / value
  }
 }
 return pinv
}

function affineProject(src, dst, system, pinv) {
 const { A, b, cols } = system
 const r = new Float64Array(6)
 for (let k = 0; k < 6; k++) {
  let s = 0
  for (let j = 0; j < cols; j++) s += A[k * cols + j] * src[j]
  r[k] = s - b[k]
 }
 const u = new Float64Array(6)
 for (let i = 0; i < 6; i++) {
  let s = 0
  for (let j = 0; j < 6; j++) s += pinv[i * 6 + j] * r[j]
  u[i] = s
 }
 for (let j = 0; j < cols; j++) {
  let s = 0
  for (let k = 0; k < 6; k++) s += A[k * cols + j] * u[k]
  dst[j] = src[j] - s
 }
}

// Exact projection of one contact force onto its truncated friction cone
// {f = -s*n + t : 0 <= s <= capacity, |t| <= friction*s}. The point is
// pushed to the nearest point of the cone in the (s, |t|) half-plane,
// including the cap and its rim.
function writeCone(src, dst, at, row, friction, useCapacity) {
 const f0 = src[at], f1 = src[at + 1], f2 = src[at + 2]
 const n = row.normal
 const a = f0 * n[0] + f1 * n[1] + f2 * n[2]
 const s = -a
 const tx = f0 - a * n[0], ty = f1 - a * n[1], tz = f2 - a * n[2]
 const tm = Math.hypot(tx, ty, tz)
 const cap = useCapacity ? row.capacity : Infinity
 let sn = 0, scale = 0
 if (cap > 0) {
  if (!(friction > 0)) sn = clamp(0, cap, s)
  else if (tm <= friction * s && s <= cap) { sn = s; scale = 1 }
  else {
   // Nearest point of the (s, |t|) triangle. Candidates are the
   // lateral edge, the cap face and the base ray; the apex is the
   // lateral candidate clipped to zero.
   const square = 1 + friction * friction
   let lateral = (s + friction * tm) / square
   lateral = clamp(0, cap, lateral)
   let best = (lateral - s) * (lateral - s) + (friction * lateral - tm) * (friction * lateral - tm)
   sn = lateral; scale = tm > 0 ? friction * lateral / tm : 0
   if (cap !== Infinity) {
    const onCap = Math.min(tm, friction * cap)
    const d = (cap - s) * (cap - s) + (onCap - tm) * (onCap - tm)
    if (d < best) { best = d; sn = cap; scale = tm > 0 ? onCap / tm : 0 }
   }
   const base = clamp(0, cap, s)
   const db = (base - s) * (base - s) + tm * tm
   if (db < best) { sn = base; scale = 0 }
  }
 }
 dst[at] = -sn * n[0] + (scale ? tx * scale : 0)
 dst[at + 1] = -sn * n[1] + (scale ? ty * scale : 0)
 dst[at + 2] = -sn * n[2] + (scale ? tz * scale : 0)
}

function projectCones(src, dst, rows, friction, useCapacity) {
 for (let i = 0; i < rows.length; i++) writeCone(src, dst, 3 * i, rows[i], friction, useCapacity)
}

// Dykstra's alternating projections between the balanced-wrench affine
// space and the contact cones. It converges to the least-effort (minimum
// squared force) solution when the grip can support the phone, and leaves
// the smallest reachable residual when it cannot.
function solveOnce(rows, center, length, weight, gravity, friction, useCapacity, iterations) {
 const n = rows.length
 const result = new Float64Array(3 * n)
 if (!n) return result
 const system = buildSystem(rows, center, length, weight, gravity)
 const pinv = pseudoInverse(gram(system.A, system.cols))
 const size = 3 * n
 const x = new Float64Array(size), p = new Float64Array(size), q = new Float64Array(size)
 const y = new Float64Array(size), projected = new Float64Array(size), z = new Float64Array(size)
 const tolerance = 1e-11 * (1 + weight)
 for (let step = 0; step < iterations; step++) {
  for (let k = 0; k < size; k++) y[k] = x[k] + p[k]
  projectCones(y, projected, rows, friction, useCapacity)
  for (let k = 0; k < size; k++) p[k] = clamp(-CORRECTION_LIMIT, CORRECTION_LIMIT, y[k] - projected[k])
  for (let k = 0; k < size; k++) z[k] = projected[k] + q[k]
  affineProject(z, x, system, pinv)
  for (let k = 0; k < size; k++) q[k] = clamp(-CORRECTION_LIMIT, CORRECTION_LIMIT, z[k] - x[k])
  // x is balanced. Project it into the cones to measure how far the
  // balanced point is from being admissible; when that gap closes both
  // constraints hold and the wrench is resolved.
  projectCones(x, result, rows, friction, useCapacity)
  let gap = 0
  for (let k = 0; k < size; k++) {
   const d = Math.abs(x[k] - result[k])
   if (d > gap) gap = d
  }
  if (gap < tolerance) break
 }
 return result
}

function measure(forces, rows, center, weight, gravity, length) {
 let fx = 0, fy = 0, fz = 0, tx = 0, ty = 0, tz = 0, utilization = 0
 const normals = new Float64Array(rows.length)
 for (let i = 0; i < rows.length; i++) {
  const f = forces, c = 3 * i
  const f0 = f[c], f1 = f[c + 1], f2 = f[c + 2]
  const p = rows[i].point, n = rows[i].normal
  fx += f0; fy += f1; fz += f2
  const rx = p[0] - center[0], ry = p[1] - center[1], rz = p[2] - center[2]
  tx += ry * f2 - rz * f1
  ty += rz * f0 - rx * f2
  tz += rx * f1 - ry * f0
  const load = Math.max(0, -(f0 * n[0] + f1 * n[1] + f2 * n[2]))
  normals[i] = load
  const cap = rows[i].capacity
  if (cap === Infinity) continue
  if (cap > 0) utilization = Math.max(utilization, load / cap)
  else if (load > EPS) utilization = MAX_UTILIZATION
 }
 utilization = Math.min(MAX_UTILIZATION, utilization)
 const forceError = Math.hypot(fx + weight * gravity[0], fy + weight * gravity[1], fz + weight * gravity[2])
 const torqueError = Math.hypot(tx, ty, tz)
 let slip = 0
 if (weight > EPS) {
  const ratio = Math.max(forceError / weight, torqueError / (weight * length))
  slip = ratio <= 1e-9 ? 0 : Math.min(1, ratio)
 } else if (forceError > 1e-9 || torqueError > 1e-9) slip = 1
 return { forceError, torqueError, utilization, slip, normals }
}

export function solveLoad(contacts, options) {
 const { active, count } = readContacts(contacts)
 const { friction, center, gravity, weight } = readOptions(options)
 const forces = Array.from({ length: count }, () => [0, 0, 0])
 if (!active.length) {
  return { forces, slip: weight > EPS ? 1 : 0, utilization: 0, forceError: weight, torqueError: 0 }
 }
 let length = 1
 for (const row of active) {
  length = Math.max(length, Math.hypot(row.point[0] - center[0], row.point[1] - center[1], row.point[2] - center[2]))
 }
 const free = solveOnce(active, center, length, weight, gravity, friction, false, ITERATIONS)
 const required = measure(free, active, center, weight, gravity, length)
 let within = true
 for (let i = 0; i < active.length; i++) {
  const cap = active[i].capacity
  if (cap !== Infinity && required.normals[i] > cap * (1 + 1e-9)) { within = false; break }
 }
 const solved = within ? free : solveOnce(active, center, length, weight, gravity, friction, true, ITERATIONS)
 const result = measure(solved, active, center, weight, gravity, length)
 for (let i = 0; i < active.length; i++) {
  const at = 3 * i
  forces[active[i].index] = [solved[at], solved[at + 1], solved[at + 2]]
 }
 return {
  forces,
  slip: result.slip,
  utilization: required.utilization,
  forceError: result.forceError,
  torqueError: result.torqueError
 }
}
