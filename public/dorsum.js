import {solveSheet,sheetAt} from './membrane.js'
import {ramp,unit} from './volume.js'

const bell=(x,w)=>Math.exp(-(x*x)/(w*w))

// One material chart per interphalangeal joint. Arc lengths are measured
// in local mm (divide by digit scale R), not normalized slider positions.
// Bending towards the palm lengthens the extensor side. A little reverse
// extension can occur at rest and must not count as tensile loading.
export function extensor(prev,next,d,distal,R,tissue){
 const angle=Math.max(0,Math.atan2(-prev.back.dot(next.dir),prev.dir.dot(next.dir)))
 const half=angle*.5,cos=Math.cos(half),sin=Math.sin(half)
 const depth=.74*tissue.dermis+.26*tissue.epidermis
 const radius=distal?7.7*Math.sqrt(tissue.knuckles):9*tissue.knuckles
 // Approximate how much skin can be drawn from the two adjacent shafts.
 // The fractions below are lookdev parameters, not measured elastic moduli.
 const reach=Math.min(4.8*radius,(prev.length+next.length)*.46/R)
 const reserve=(.32*radius+.295*reach)*Math.pow(depth,.27)/Math.sqrt(tissue.tension)
 const phase=d*2.31+(distal?1.73:.18)
 const size=(distal?.755:1)*Math.sqrt(tissue.knuckles)*Math.pow(depth,.19)
 return {angle,cos,sin,radius,reserve,phase,size,distal,tissue}
}

// Unroll the circular section about the hinge, continuing along each
// tangent where the surface leaves the joint. The value and derivative
// match at the tangent. No nearest-link change at the crown.
export function arcLength(b,t,h){
 const a=Math.abs(t),straight=a*b.cos-h*b.sin
 const arc=straight<0?Math.hypot(t,h)*Math.atan2(a,h)
  :straight+.5*b.angle*(h*b.cos+a*b.sin)
 return Math.sign(t)*arc
}

// Solve only once per hinge. Both sides use identical link geometry.
export function bindSheets(b,base=false){
 b.outer=solveSheet(b,false,base)
 b.inner=solveSheet(b,true,base)
 return b
}

export function dorsalSheet(b,t,h,x,weight,depth,fit,i){
 const {phase,size,distal}=b
 const path=arcLength(b,t,h)
 const {height:lift,lag,material,cavity,dist,tension,strain}=sheetAt(b.outer,x/1.56,path)
 const y=material/size
 const release=1-Math.exp(-b.radius*b.angle/b.reserve)
 fit[3*i]=dist;fit[3*i+1]=cavity;fit[3*i+2]=tension
 // Dorsal wrinkles gather in an oval over the joint and fade before
 // the mid-lateral line, instead of encircling the digit.
 // The joint zone that carries tension and colour keeps its full width.
 const oval=Math.hypot(x/(distal?6.9:8.6),y/(distal?5.6:6.6))
 const zone=weight*(1-ramp(7.6,distal?12.2:14,Math.abs(x)))*(1-ramp(4.3,7.9,Math.abs(y)))
 const mask=weight*(1-ramp(.55,1.12,oval))
 const pad=bell(y,4.9)
 const tendon=bell(x-.38*Math.sin(.54*y+phase),3.21)*bell(y,5.2)
 const heads=bell(Math.abs(x)-4.9,3.46)*bell(y+.49,3.8)
 const bridge=(.205+.134*release)*pad+(.088+.112*tension)*tendon+(.126+.159*tension)*heads
 // Bending pulls the folds flat. On a closed fist the skin there is nearly smooth.
 const taut=1-.3*ramp(.26,1.4,b.angle)
 const height=mask*(size*bridge+lift*depth*taut)
 return {height,lag:mask*lag*depth,strain:mask*strain,shade:unit(.79*mask*depth*cavity*taut),area:zone*bell(y,5.95)*(distal?.76:1)}
}


// The four metacarpal heads sit at different heights and depths. Use
// the actual palm plane and first shaft of each ray, including phone grips.
export function knuckles(field,palmY,palmZ){
 const {digits,profile,scale,palm,wrist,cross}=field
 return digits.slice(1).map(({d,frames,R})=>{
  const next=frames[0],p=next.a
  const prev={dir:palmY,back:palmZ.clone().negate(),length:p.distanceTo(palm[d-1][0])}
  const sheet=bindSheets(extensor(prev,next,d,false,R,profile.anatomy),true)
  const along=palmY.clone().add(next.dir).normalize()
  const side=prev.back.clone().add(next.back).cross(along).normalize()
  const back=along.clone().cross(side).normalize()
  const width=R*.57+scale*profile.width*.43
  const size=width/scale
  const ray=p.clone().sub(wrist)
  const u=ray.dot(cross)/(scale*profile.width),v=ray.dot(palmY)/(scale*profile.palm)
  const pull=1-Math.exp(-sheet.angle*sheet.radius/sheet.reserve)
  const prominence=[1,.96,1.16,.91,.76][d]*profile.anatomy.knuckles*(1-(profile.anatomy.stylize??0))
  const pad=profile.anatomy.fat*profile.anatomy.dermis,cover=1/Math.sqrt(pad)
  // Tendons vanish under a plump back and stand out on a lean one.
  const veil=Math.min(2.4,pad**-1.6)*(1-(profile.anatomy.stylize??0))
  return {d,p,along,side,back,width,size,sheet,u,v,pull,prominence,cover,veil}
 })
}

// Project the extensor paths onto the material plane from the carpal
// attachments to the four distinct moving heads. The tendon broadens
// into a hood and draws up the skin on either side when flexed.
// How much of a tendon shows on its way from the wrist (0) to its knuckle (1), after photos of open hands: it lies deep at the wrist,
// comes up past the middle of the hand, stands highest just short of the knuckle and is gone a little way down the finger.
const SHOWS=[[.05,0],[.3,.35],[.5,.75],[.7,1.5],[.86,2.3],[.98,1.9],[1.1,.8],[1.22,0]]
const shows=t=>{let i=1;while(i<SHOWS.length-1&&SHOWS[i][0]<t)i++;const [a,p]=SHOWS[i-1],[b,q]=SHOWS[i];return p+(q-p)*ramp(a,b,t)}
export function extensorTracks(heads,x,y,tendons=1){
 let rise=0
 for(const {u,v,d,pull,veil} of heads){
  const t=unit(y/Math.max(12,v))
  const dx=x-(u*(.32+.68*t)+.88*Math.sin(Math.PI*t)*(d-2.15))
  if(Math.abs(dx)>15)continue
  const w=1.95+.86*t+.94*ramp(.78,1,t)
  rise+=shows(y/v)*veil*tendons*((.315+.194*pull)*bell(dx,w)-(.085+.058*pull)*bell(Math.abs(dx)-7.5,3.9))
 }
 return rise
}

// Raised veins on the back of the hand, in the same material plane: one from
// each web, joined by an arch, leaving over the thumb and little finger
// sides of the wrist. Each point: across, along, strength.
const VEINS=[
 [[-11,88,.15],[-12,78,.55],[-15,68,.85],[-13,57,.9],[-17,46,1],[-20,34,1],[-19,23,1],[-23,11,.95],[-26,-3,.85],[-24,-18,.8],[-26,-34,.7],[-23,-54,.55]],
 [[6,88,.15],[8,77,.6],[5,67,.8],[8,57,.95],[13,46,1],[14,35,1],[19,23,1],[17,11,.95],[12,-1,.85],[14,-15,.75],[9,-31,.65],[11,-54,.5]],
 [[25,82,.15],[23,72,.65],[26,62,.8],[22,51,.85],[23,41,.85],[19,31,.9],[19,23,.95]],
 [[5,67,.45],[0,58,.65],[-2,48,.7],[-8,38,.75],[-13,29,.75],[-19,20,.85]],
 [[14,35,.4],[8,25,.5],[6,13,.5],[1,1,.45],[2,-14,.4],[-3,-30,.25]]]
let lanes=null
function traceVeins(){
 const out=[]
 for(const l of VEINS)out.push([])&&l.slice(1).forEach((_,i)=>{
  const p=[l[Math.max(0,i-1)],l[i],l[i+1],l[Math.min(l.length-1,i+2)]]
  for(let k=0;k<12;k++){const t=k/12;out.at(-1).push([0,1,2].map(c=>.5*(2*p[1][c]+(p[2][c]-p[0][c])*t+(2*p[0][c]-5*p[1][c]+4*p[2][c]-p[3][c])*t*t+(3*p[1][c]-p[0][c]-3*p[2][c]+p[3][c])*t*t*t)))}
 })
 return out
}
export function veinRelief(x,y){
 if(y>90||y<-55||Math.abs(x)>34)return 0
 lanes??=traceVeins()
 // Each vein is a soft cord. Where two meet they join without a corner.
 let sum=0
 for(const lane of lanes){
  let near=1e9,power=0
  for(const [u,v,s] of lane){const d=(x-u)*(x-u)+(y-v)*(y-v);if(d<near){near=d;power=s}}
  if(near<64)sum+=(power*bell(Math.sqrt(near),2.35))**4
 }
 return 1.05*sum**.25
}
// The end of the ulna stands up on the little finger side of the wrist.
export const wristBone=(x,y)=>3.4*bell(x-17,8.5)*bell(y+15,9.5)

// Broad, shallow oblique folds break up the transition into each tendon.
// Keep the contact side and the interphalangeal charts independent.
export function handBack(heads,X,Y,Z,gate,depth,fit,n,masks,k,finish,j,stretch,i,lag){
 let best=0,result=0
 for(const {p,along,side,back,width,size,sheet,pull,cover,prominence,d} of heads){
  const dx=(X-p.x)/width,dy=(Y-p.y)/width,dz=(Z-p.z)/width
  if(dx*dx+dy*dy+dz*dz>460)continue
  const h=dx*back.x+dy*back.y+dz*back.z
  if(h<3.5)continue
  const x=dx*side.x+dy*side.y+dz*side.z
  const t=dx*along.x+dy*along.y+dz*along.z
  const area=gate*ramp(3.5,8,h)*(1-ramp(6,10.1,Math.abs(x)))*(1-ramp(10,15,Math.abs(t)))
  if(area<=0)continue
  const m=sheetAt(sheet.outer,x,arcLength(sheet,t,h))
  const w=area*bell(x,8.2)*bell(m.material,8.4)
  // Paired shoulders flank the moving tendon. The apex is a little
  // proximal to the pivot and shifts over the head as the finger closes.
  const lateral=x+.095*t-.39*(d-2.5)
  const joint=t+1.65-1.14*pull
  const hood=bell(lateral,2.37)*bell(joint+1.7,7.4)
  const shoulders=bell(Math.abs(lateral)-3.38,3.25)*bell(joint,4.66)
  const crown=bell(lateral,7.35)*bell(joint,6.25)
  const hollow=bell(Math.abs(lateral)-7.6,2.45)*bell(joint+1.52,6.4)
  const fullness=prominence*cover*((.34+.55*pull)*crown+(.115+.15*pull)*hood+
   (.132+.27*pull)*shoulders-(.13+.28*pull)*hollow)
  if(lag)lag[i]+=size*w*.77*m.lag*depth
  result+=size*(area*fullness+w*.88*m.height*depth)
  if(w>best){
   best=w
   stretch[i]=m.strain*w
   masks[k+4]=w
   fit[n]=m.dist;fit[n+1]=m.cavity;fit[n+2]=m.tension
   finish[j+13]=unit(.56*m.cavity*w*depth)
  }
 }
 return result
}
