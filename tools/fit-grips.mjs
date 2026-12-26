// Work out how the hand holds a phone before the grasp solver takes over, and
// write the result into public/grips.js.   node tools/fit-grips.mjs [--dry]
// Each grip says where the pads of the fingers rest and which way the forearm
// comes in, and how bent the fingers like to be. The solver finds the wrist and the joints: pads in place, nothing
// inside the phone, joints within what a hand can do and close to a hand at ease.
import {readFile,writeFile} from 'node:fs/promises'
import {place} from '../public/grips.js'
import {deviceField} from '../public/volume.js'
import {Vector3} from 'three'
const W=72.7,H=150.2,T=8.25,PAD=6.5
// Pads on the long edge, on the back (behind the glass at -T) or on the glass.
const edge=(y,z)=>[W/2+PAD,y,z],back=(x,y)=>[x,y,-T-PAD],glass=(x,y)=>[x,y,PAD+.5]
const JOBS={
 // Upright in the palm: the thumb along one long edge, the fingers round the other.
 classic:{size:[W,H],pads:[[-W/2-PAD-.5,36,-1],edge(28,-3),[W/2+5.5,7,4.5],[W/2+3,-15,6.5],[W/2+2,-36,6.5]],from:[.7,.7,0],face:[0,0,1],clear:30,bent:[35,35,24]},
 // Resting on the fingers behind it, the thumb reaches over the glass.
 reach:{size:[W,H],pads:[glass(-15,-24),[-19,34,-T-PAD],back(6,12),back(9,-9),back(-5,-30)],from:[.74,.64,-.2],face:[.5,-.3,.8],clear:20,bent:[38,22,10]},
 // Sideways, held at the short end by both hands.
 landscape:{size:[H,W],pads:[glass(-47,-14),[-58,W/2+PAD,-T/2],back(-28,20),back(-26,0),back(-33,-22)],from:[.62,.76,-.2],face:[.55,-.35,.75],clear:20,bent:[38,25,12]}}
const LOW=[[0,0,0,-25],...Array(4).fill([-16,0,0,0])],HIGH=[[1.7,22,50,25],...Array(4).fill([16,85,105,65])],easy=job=>[[.6,15,15,0],...[-6,0,3,6].map(s=>[s,...job.bent])]
const RADII=[[9,8.6,7.2],...Array(4).fill([8.6,8,7.2])]
const settings=x=>({at:x.slice(0,3),turn:x.slice(3,6),thumb:x.slice(6,10),fingers:[10,14,18,22].map(i=>x.slice(i,i+4))})
// How far a point is from a bone.
const off=(q,a,b)=>{const d=b.clone().sub(a),t=Math.max(0,Math.min(1,q.clone().sub(a).dot(d)/d.lengthSq()));return q.distanceTo(d.multiplyScalar(t).add(a))}
function wrongs(x,job,field){
 const p=place(settings(x)),EASY=easy(job),out=[],soft=v=>v>0?v:0
 p.nodes.forEach((n,d)=>{
  const tip=n.at(-1),goal=job.pads[d];out.push(...[tip.x-goal[0],tip.y-goal[1],tip.z-goal[2]].map(v=>1.5*v))
  for(let k=0;k<n.length-1;k++)for(const t of [.25,.5,.75,1])if(!(k===n.length-2&&t===1)){const q=n[k].clone().lerp(n[k+1],t);out.push(soft(RADII[d][Math.min(2,k+(d?0:1))]-field(q.x,q.y,q.z)))}
  if(d){const g=field(n[0].x,n[0].y,n[0].z)-job.clear;out.push(g<0?.6*g:.15*g)}
  // The pad and not the nail faces the phone.
  const e=.3,g=new Vector3(field(tip.x+e,tip.y,tip.z)-field(tip.x-e,tip.y,tip.z),field(tip.x,tip.y+e,tip.z)-field(tip.x,tip.y-e,tip.z),field(tip.x,tip.y,tip.z+e)-field(tip.x,tip.y,tip.z-e)).normalize()
  out.push(4*soft(.45-g.dot(p.nails[d])))
  const s=x.slice(6+4*d,10+4*d)
  s.forEach((v,i)=>{const unit=!d&&!i?40:1;out.push(unit*(soft(LOW[d][i]-v)+soft(v-HIGH[d][i])),.06*unit*(v-EASY[d][i]))})
  if(d)out.push(.08*(s[3]-.667*s[2]))
 })
 // Neighbors stay side by side.
 for(let d=1;d<4;d++)for(const [n,m] of [[p.nodes[d],p.nodes[d+1]],[p.nodes[d+1],p.nodes[d]]])for(const k of [1,1.5,2,2.5,3]){
  const i=Math.min(2,Math.floor(k)),q=n[i].clone().lerp(n[i+1],k-i)
  out.push(3*soft(22.5-2*(k-1)-Math.min(...[0,1,2].map(j=>off(q,m[j],m[j+1])))))
 }
 for(const row of p.palm)for(const q of row)out.push(soft(15-field(q.x,q.y,q.z)))
 const along=p.arm[0].clone().sub(p.arm[1]).normalize(),lean=along.sub(new Vector3(...job.from).normalize()),up=new Vector3().crossVectors(p.palm[3][0].clone().sub(p.palm[0][0]),p.arm[0].clone().sub(p.arm[1])).normalize().sub(new Vector3(...job.face).normalize())
 out.push(...lean.toArray().map(v=>9*v),...up.toArray().map(v=>6*v))
 return out
}
const cost=r=>r.reduce((s,v)=>s+v*v,0)
function solve(A,b){const n=b.length;for(let i=0;i<n;i++){let m=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[m][i]))m=r;[A[i],A[m]]=[A[m],A[i]];[b[i],b[m]]=[b[m],b[i]];for(let r=i+1;r<n;r++){const f=A[r][i]/A[i][i];if(f){for(let c=i;c<n;c++)A[r][c]-=f*A[i][c];b[r]-=f*b[i]}}}for(let i=n-1;i>=0;i--){for(let c=i+1;c<n;c++)b[i]-=A[i][c]*b[c];b[i]/=A[i][i]}return b}
const STEP=[.05,.05,.05,.001,.001,.001,...[.002,.05,.05,.05],...Array(16).fill(.05)],SIZE=[1,1,1,.02,.02,.02,...[.05,2,2,2],...Array(16).fill(2)]
function fit(x,job,field){
 let r=wrongs(x,job,field),c=cost(r),damp=1
 for(let k=0;k<160&&damp<1e7;k++){
  const J=x.map((v,i)=>{const y=x.slice();y[i]+=STEP[i];return wrongs(y,job,field).map((w,j)=>(w-r[j])/STEP[i]*SIZE[i])})
  const A=J.map((a,i)=>J.map((b,j)=>{let s=0;for(let q=0;q<a.length;q++)s+=a[q]*b[q];return s+(i===j?damp:0)})),g=J.map(a=>-a.reduce((s,v,q)=>s+v*r[q],0))
  const s=solve(A,g),y=x.map((v,i)=>v+s[i]*SIZE[i]),ry=wrongs(y,job,field),cy=cost(ry)
  if(cy<c){const done=c-cy<1e-6*c;x=y;r=ry;c=cy;damp=Math.max(1e-3,damp*.4);if(done)break}else damp*=4
 }
 return [x,c]
}
// A small repeatable source of chance for the different starts.
let seed=7;const chance=()=>{seed=(seed*16807)%2147483647;return seed/2147483647-.5}
const out={},round=(v,n)=>+v.toFixed(n)
for(const [name,job] of Object.entries(JOBS)){
 const field=deviceField(...job.size,T,12.3,1),long=new Vector3(...job.from).normalize(),up=new Vector3(...job.face);up.addScaledVector(long,-up.dot(long)).normalize()
 const {Matrix4,Quaternion}=await import('three'),q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(long.clone().cross(up),long,up)),a=2*Math.acos(Math.min(1,q.w)),axis=new Vector3(q.x,q.y,q.z).normalize().multiplyScalar(a).toArray()
 const middle=job.pads.reduce((s,p)=>s.add(new Vector3(...p).multiplyScalar(.2)),new Vector3()),start=middle.addScaledVector(long,-105).addScaledVector(up,-30).toArray()
 let best=null
 for(let k=0;k<10;k++){const x=[...start.map(v=>v+30*chance()),...axis.map(v=>v+.4*chance()),...easy(job).flat().map((v,i)=>v+(i?14:.3)*chance())],f=fit(x,job,field);if(!best||f[1]<best[1])best=f}
 const s=settings(best[0]),p=place(s),miss=p.nodes.map((n,d)=>n.at(-1).distanceTo(new Vector3(...job.pads[d])).toFixed(1))
 out[name]={at:s.at.map(v=>round(v,1)),turn:s.turn.map(v=>round(v,3)),thumb:s.thumb.map((v,i)=>round(v,i?1:2)),fingers:s.fingers.map(f=>f.map(v=>round(v,1)))}
 console.log(name,'cost',best[1].toFixed(1),'pads off by',miss.join(' '),'mm',JSON.stringify(out[name]))
}
// The same hold with the fingers let go a little.
out.loose={...out.classic,thumb:out.classic.thumb.map((v,i)=>i===1?round(v-4,1):v),fingers:out.classic.fingers.map(([s,a,b,c])=>[s,a,round(b-5,1),round(c-6,1)])}
// Pointing: the index finger almost straight, the others folded, the thumb in front of them.
out.point={thumb:[1,18,45,0],fingers:[[-5,4,12,12],[0,46,46,28],[2,48,50,30],[4,50,52,32]]}
if(!process.argv.includes('--dry')){const f=new URL('../public/grips.js',import.meta.url),t=await readFile(f,'utf8');await writeFile(f,t.replace(/export const GRIPS=.*\n/,`export const GRIPS=${JSON.stringify(out)}\n`))}
