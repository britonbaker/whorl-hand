// These are slider positions. The hand and its skeleton are solved
// from a profile in field-rig.js. No reference mesh is loaded.
import {LENGTHS,anatomy} from './field-rig.js'

const baseControls={
 palmWidth:['Palm width',.85,1.15,1],
 wristWidth:['Wrist width',.77,1.15,1],
 depth:['Palm depth',.82,1.16,1],
 length:['Finger length',.9,1.09,1],
 girth:['Finger thickness',.84,1.16,1],
 tipTaper:['Tip width',.82,1.12,1],
 wrist:['Wrist size',.86,1.15,1],
 forearm:['Forearm fullness',.81,1.22,1],
 wristbone:['Wrist bone',0,1.5,.5],
 knuckles:['Knuckles',.87,1.14,1],
 foldDepth:['Fold depth',0,1.6,1],
 film:['Cartoon rounding',0,1,0],
 tendons:['Tendons',0,2.5,1],
 veins:['Veins',0,1.5,0],
}
const neutral=Object.fromEntries(Object.entries(baseControls).map(([k,range])=>[k,range[3]]))
// The original Lace shape used .92 for the palm and .77 for the wrist.
// The field has separate wrist girth, width and forearm fullness.
export const shapes={
 standard:{...neutral},
 slender:{...neutral,palmWidth:.92,wristWidth:.90,wrist:.89,forearm:.88,wristbone:.25,depth:.90,length:1.02,girth:.94,tipTaper:.90,knuckles:.95,tendons:.79,veins:.19,foldDepth:.7},
 cartoon:{...neutral,film:1}
}
// These optional controls also exist in Hand Studio. Older profiles may
// already specify them on the underlying hand. Keep those values when
// the caller supplies only the original set of shape controls.
const details={
 thenar:['Thumb pad',.78,1.22,1],
 joints:['Joint definition',0,1.5,0],
 plate:['Nail width',.83,1.13,1],
 trim:['Nail extension',-1.2,1.5,-.8],
 fat:['Soft tissue',.54,1.42,1],
 slack:['Skin slack',.65,1.4,1]
}
export const proportions={...baseControls,...details}

export const colors={porcelain:'#e0a184',warm:'#bd8363',umber:'#7a4a33',deep:'#5a3626'}
// Art direction for the two ends of a single continuous control.
// All numbers are editable SDF parameters, independent of skin and pose.
// The rounded hand already exaggerates the width of the palm and wrist.
const fem={palmWidth:.89,wristWidth:.88,depth:.91,length:1.07,girth:.92,tipTaper:.91,
 wrist:.90,forearm:.87,wristbone:.29,knuckles:.96,foldDepth:.81,tendons:.74,veins:.12,
 thenar:.94,joints:.08,plate:.97,trim:.5}
const masc={palmWidth:1.11,wristWidth:1.07,depth:1.07,length:.99,girth:1.08,tipTaper:1.02,
 wrist:1.05,forearm:1.13,wristbone:.72,knuckles:1.01,foldDepth:1.05,tendons:1.19,veins:.41,
 thenar:1.1,joints:.22,plate:1.01,trim:-.9}

function checked(settings){
 const p={...neutral,...settings}
 for(const [k,value] of Object.entries(p)){
  const range=proportions[k]
  if(!Object.hasOwn(proportions,k)||!Number.isFinite(value)||value<range[1]||value>range[2])throw new RangeError('Invalid proportion '+k)
 }
 return p
}

// Age is an independent art control. Keep bone length, finger spacing,
// nail cut and the print settings fixed. The same tissue participates in
// the SDF and in the soft cover over the extensor tendons.
function ageTissue(p,age){
 if(!Number.isFinite(age)||Math.abs(age)>1)throw RangeError('Age must be between -1 and 1')
 if(age===0)return p
 const t=Math.abs(age)
 const set=(key,younger,older)=>{
  const [,min,max]=proportions[key]
  const end=Math.min(max,Math.max(min,age<0?younger:older))
  p[key]+=t*(end-p[key])
 }
 set('fat',p.fat+.25,p.fat-.225)
 set('slack',p.slack-.15,p.slack+.22)
 // Reduced tissue already exposes the tendons. Keep their own rise mild.
 set('tendons',p.tendons*.56,p.tendons*.93+.14)
 set('veins',p.veins*.09,1.03+.36*p.veins)
 set('foldDepth',p.foldDepth*.68,p.foldDepth*1.14+.13)
 set('joints',p.joints*.26,p.joints*.84+.56)
 set('wristbone',p.wristbone*.52,p.wristbone+.34)
 set('knuckles',p.knuckles-.031,p.knuckles+.027)
 set('thenar',p.thenar+.061,p.thenar-.082)
 return p
}

// -1 = Fem, 0 = the starting hand, 1 = Masc. Age runs from -1 (younger)
// through the existing hand at 0 to 1 (older). Recompute from the same
// start each time so changing the order of the controls cannot cause drift.
export function blendShape(start=shapes.standard,amount=0,age=0){
 if(!Number.isFinite(amount)||Math.abs(amount)>1)throw RangeError('Shape blend must be between -1 and 1')
 const p=checked(start)
 for(const [key,range] of Object.entries(details))p[key]??=range[3]
 if(!amount)return ageTissue(p,age)
 const weight=Math.abs(amount)*(1-.25*p.film)
 for(const [key,end] of Object.entries(amount<0?fem:masc)){
  const t=key==='wristWidth'||key==='wrist'?weight*(1-.28*p.film):weight
  p[key]=t===1?end:p[key]+t*(end-p[key])
 }
 return ageTissue(p,age)
}

export function formProfile(settings={},base={}){
 const {length,girth,depth,foldDepth,wrist,trim,...controls}=checked(settings)
 return {...base,...(trim===undefined?{}:{trim}),size:base.size??185+5*controls.film,wrist:(base.wrist??1)*wrist,depth:(base.depth??1)*depth,foldDepth,
  digits:(base.digits??LENGTHS).map(x=>x*length),
  girth:(base.girth??[1,1,1,1,1]).map(x=>x*girth),
  anatomy:anatomy({...base.anatomy,...controls})}
}
