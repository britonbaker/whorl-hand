// forearm.js: a human forearm as a formula. Everything is in millimeters for a hand 180 mm long from the wrist joint to the tip of the
// middle finger. h runs along the forearm, 0 at the wrist joint, minus toward the elbow. The angle runs round it: 0 is the little finger's
// side, 90 degrees the palm's, 180 the thumb's, 270 the back's.
// The big shape is two short tables, a slim arm and a strong one, fitted to Blender Studio's CC0 bodies. How thick a wrist goes with a hand
// comes from the U.S. Army's body survey (ANSUR II, 6,068 people). Bones, tendons and muscle edges are drawn on top, softly.
// Each row: middle (across, out of the palm), mean reach, then waves 2, 3 and 4 round the arm. A row every 25 mm, from +25.
// table
const SLIM=[[.067,.186,1.268,.211,-.186,.043,.091,-.059,-.091],[.17,.007,1.054,.173,-.104,-.021,-.017,-.017,-.02],[.243,-.134,.975,.16,-.001,-.038,-.029,.008,.001],[.278,-.193,1.045,.132,.039,-.038,-.01,.001,-.004],[.306,-.25,1.091,.079,.041,-.028,-.013,.004,.004],[.31,-.247,1.205,.028,.045,-.019,-.009,.003,.002],[.288,-.221,1.339,-.002,.054,-.015,-.001,-.001,-.001],[.249,-.208,1.426,-.018,.074,.001,-.009,-.003,-.003],[.218,-.207,1.476,-.03,.109,-.004,-.027,-.005,0],[.177,-.185,1.492,-.038,.142,.011,-.053,-.022,.003],[.163,-.177,1.464,-.033,.115,.015,-.046,-.019,-.001],[.172,-.182,1.429,-.023,.083,.007,-.031,-.013,.001],[.177,-.185,1.396,-.014,.054,.002,-.018,-.007,.002]]
const STRONG=[[.158,.179,1.062,.197,-.051,.088,.091,-.042,-.021],[.165,-.025,.979,.131,-.081,-.023,.002,-.007,.016],[.169,-.188,.987,.108,-.038,-.055,-.018,-.006,.026],[.216,-.276,1.074,.063,.012,-.021,-.025,-.005,.014],[.28,-.324,1.199,.034,.044,-.013,-.03,.013,.007],[.317,-.331,1.361,.039,.075,.005,-.016,.012,.004],[.291,-.312,1.544,.002,.074,.005,-.006,.007,.002],[.234,-.272,1.68,-.02,.08,-.001,.004,.003,.004],[.171,-.28,1.734,-.031,.115,.006,-.017,-.011,.007],[.146,-.312,1.702,-.038,.161,.037,-.035,-.013,-.022],[.152,-.311,1.656,-.033,.131,.036,-.029,-.01,-.021],[.15,-.31,1.626,-.023,.094,.022,-.02,-.008,-.012],[.149,-.31,1.594,-.014,.06,.012,-.012,-.005,-.006]]
// end of table
const STEP=25,TOP=25,R2=Math.PI/180
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
export const ease=t=>{t=clamp(t);return t*t*t*(t*(6*t-15)+10)}
// A smooth curve through rows of numbers that lie STEP apart, evened out a little: it bends evenly everywhere.
const curve=(rows,h,k)=>{const x=clamp((TOP-h)/STEP,0,rows.length-1),i=Math.floor(x),f=x-i,at=j=>rows[clamp(j,0,rows.length-1)][k];return (1-f)**3/6*at(i-1)+(3*f**3-6*f*f+4)/6*at(i)+(-3*f**3+3*f*f+3*f+1)/6*at(i+1)+f**3/6*at(i+2)}
const off=(a,b)=>{const d=(a-b)%360;return d>180?d-360:d<-180?d+360:d}
/** The girth of a wrist, from the girth of the hand round the knuckles. Half of all people are within 3.5 mm of it. */
export const wristGirth=hand=>23.8+.706*hand
// What lies under the skin and shows. Rows as above: where it lies (degrees), how high (mm, minus is a furrow), how wide (mm).
const UNDER={
  // The two muscles that pull the thumb out cross the arm from the back to the thumb's side.
  thumb:['muscle',[[180,0,3.4],[183,.3,3.6],[189,1,4.4],[201,1.4,5.8],[219,1.3,7.5],[237,.8,9],[250,.2,10],[258,0,10]]],
  // The tendons that bend the wrist.
  flexor:['tendon',[[123,0,3],[118,.55,3],[114,.95,3.3],[110,.8,4],[105,.4,5.5],[101,0,7]]],
  middle:['tendon',[[99,0,2.6],[96,.5,2.6],[93,.9,2.9],[89,.6,3.6],[86,.2,5],[84,0,6]]],
  little:['tendon',[[42,0,3.4],[38,.4,3.4],[35,.8,3.8],[32,.7,4.6],[30,.35,6],[28,0,7]]],
  // Where the pulse is felt.
  pulse:['tendon',[[142,0,3.6],[141,-.4,3.8],[139,-.7,4.4],[137,-.5,5.2],[134,-.2,6],[131,0,7]]],
  // Those that lift the fingers lie together on the back, beside the head of the ulna.
  lift:['tendon',[[262,0,6],[262,.5,5.5],[261,.75,5.5],[259,.5,6],[256,.2,7],[254,0,8]]],
  // The edge of the ulna, all along the arm, and the furrow between the muscles that bend and those that lift the hand.
  ulna:['muscle',[[326,0,5],[326,0,5],[325,-.2,5],[322,-.6,5.5],[315,-.9,6],[308,-1.1,6.5],[299,-1.2,7],[288,-1.2,7.5],[278,-1.1,8],[272,-.8,8],[270,-.4,8],[270,0,8]]],
  fold:['muscle',[[132,0,7],[132,0,7],[131,0,7],[130,0,7],[129,-.1,7],[128,-.35,7.5],[127,-.7,8],[124,-1,8.5],[119,-1.2,9],[115,-1.1,9],[113,-.7,9],[112,0,9]]],
}
/** A forearm. wrist: its girth; most: the girth at its thickest; flat: how much wider than thick the wrist is (1.44 comes out at a depth of .71 of the width, as on 226 people measured at the crease); turn: degrees the elbow is
 *  turned against the hand; bone, tendon, muscle: how strongly each shows, 0 to 1 or a little more. */
export function forearm({wrist=160,most=1.6*wrist,flat=1.44,turn=0,bone=1,tendon=1,muscle=1}={}){
  const strong=clamp((most/wrist-1.482)/.237,-.3,1.4),show={bone,tendon,muscle}
  // What the tables say at one height is kept until another height is asked for.
  let kept=NaN,row=[],lines=null
  const on=h=>{if(h!==kept){kept=h;row=[];lines=null}},mix=(h,k)=>{on(h);return row[k]??=curve(SLIM,h,k)*(1-strong)+curve(STRONG,h,k)*strong},near=h=>1-ease((-h-20)/115),turned=h=>turn*ease((-h-60)/180)
  let unit=1,kx=1,ky=1
  const round=(h,a)=>{let s=1;const b=a-turned(h)*R2;for(let k=2;k<5;k++)s+=mix(h,2*k-1)*Math.cos(k*b)+mix(h,2*k)*Math.sin(k*b);return unit*mix(h,2)*s}
  // How far the skin is from the middle toward an angle.
  const plain=(h,a)=>{const n=near(h),x=1+(kx-1)*n,y=1+(ky-1)*n,b=Math.atan2(Math.sin(a)/y,Math.cos(a)/x);return round(h,b)*Math.hypot(Math.cos(b)*x,Math.sin(b)*y)}
  const outline=h=>Array.from({length:120},(_,i)=>{const a=i*3*R2,r=plain(h,a);return [r*Math.cos(a),r*Math.sin(a)]})
  const girth=h=>{const o=outline(h);return o.reduce((s,p,i)=>{const q=o[(i+1)%o.length];return s+Math.hypot(p[0]-q[0],p[1]-q[1])},0)},span=(h,k)=>{const v=outline(h).map(p=>p[k]);return Math.max(...v)-Math.min(...v)}
  const f=Math.sqrt(flat/(span(-25,0)/span(-25,1)));kx=f;ky=1/f;unit=wrist/girth(-25)
  const size=wrist/165
  const under=(h,a)=>{const d=a/R2,r=unit*mix(h,2);let s=0
    lines??=Object.values(UNDER).map(([kind,rows])=>[curve(rows,h,1)*show[kind],curve(rows,h,2),curve(rows,h,0)+turned(h)]).filter(l=>l[0])
    for(const [high,w,deg] of lines){const x=off(d,deg)*R2*r/size;if(Math.abs(x)<4*w)s+=high*Math.exp(-.5*(x/w)**2)}
    // The head of the ulna, and the end of the radius across from it.
    const knob=(deg,at,high,w,l)=>{const x=off(d,deg)*R2*r/size,y=h-at;return high*Math.exp(-.5*((x/w)**2+(y/l)**2))}
    return size*(s+show.bone*(knob(300,-17,1.5,6.5,10)+knob(184,-9,.6,8,7)))}
  return {strong,girth,span,plain,under,reach:(h,a)=>plain(h,a)+under(h,a),middle:h=>[unit*mix(h,0),unit*mix(h,1)]}
}

// The skin of the arm alone, laid out once on a net, 3 mm along and 120 points round, with the middle of each row. The last few are kept: a hand
// that only moves asks for the same arm again and again.
const NET={top:30,step:3,round:120},START=-14,KEPT=new Map()
let WAVE=null
function laid(shape,rows){
  const key=JSON.stringify([shape,rows]);let p=KEPT.get(key);if(p)return p
  const arm=forearm(shape),m0=arm.middle(START-4),mid=[.25,.2].map(v=>v*(shape.wrist??160)/160),{top,step,round}=NET
  // The middle of an open hand's own outline where the arm begins. It is the same for every pose, so the arm stays still when the fingers move.
  const middle=h=>{const m=arm.middle(h);return [mid[0]+m[0]-m0[0],mid[1]+m[1]-m0[1]]}
  const skin=new Float32Array(rows*round);for(let i=0;i<rows;i++)for(let j=0;j<round;j++)skin[i*round+j]=arm.reach(Math.min(top-(i-1)*step,20),2*Math.PI*j/round)
  const line=Array.from({length:rows},(_,i)=>middle(Math.min(top-(i-1)*step,20)))
  // The smallest and the largest reach near each row.
  const least=new Float32Array(rows).fill(1e9),most=new Float32Array(rows);for(let i=0;i<rows;i++)for(let k=Math.max(0,i-2);k<=Math.min(rows-1,i+2);k++)for(let j=0;j<round;j++){const r=skin[k*round+j];if(r<least[i])least[i]=r;if(r>most[i])most[i]=r}
  p={arm,middle,skin,line,axis:[0,1].map(k=>Float64Array.from(line,q=>q[k])),least,most}
  if(KEPT.size>7)KEPT.delete(KEPT.keys().next().value)
  KEPT.set(key,p);return p
}

/** The same arm as a distance field that takes over from a hand's own wrist. own(x,y,z) is the hand's field. The arm keeps the hand's middle at
 *  the wrist, and its difference there is led out into the hand, so the base of the thumb and the heel keep their form.
 *  from, to: wrist and elbow. cross, up: toward the little finger and out of the palm. unit: millimeters of the field for one of the formula. */
export function armField(own,{from,to,cross,up,unit,...shape}){
  const FADE=36,EVEN=10,OVER=8,LOW=START-EVEN,sub=(a,b)=>[a.x-b.x,a.y-b.y,a.z-b.z],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)}
  const line=sub(from,to),length=Math.hypot(...line)/unit,H=norm(line),flat=v=>{const w=[v.x,v.y,v.z],d=dot(w,H);return w.map((x,i)=>x-d*H[i])},U=norm(flat(cross)),W=(()=>{const w=flat(up),d=dot(w,U);return norm(w.map((x,i)=>x-d*U[i]))})()
  const at=(u,w,h)=>own(from.x+(U[0]*u+W[0]*w+H[0]*h)*unit,from.y+(U[1]*u+W[1]*w+H[1]*h)*unit,from.z+(U[2]*u+W[2]*w+H[2]*h)*unit)/unit
  // Everything is read from its net with a curve that bends evenly.
  const TOP=NET.top,STEP=NET.step,ROUND=NET.round,rows=Math.ceil((TOP+length+30)/STEP)+3,{arm,middle,skin,line:line2,axis,least,most}=laid(shape,rows),net=f=>{const v=new Float32Array(rows*ROUND);for(let i=0;i<rows;i++)for(let j=0;j<ROUND;j++)v[i*ROUND+j]=f(TOP-(i-1)*STEP,2*Math.PI*j/ROUND,j);return v}
  // What the hand's field says where the arm's skin will lie, and how fast it rises there: a flattened tube is not an even distance. Below
  // LOW it is told at the same height, so the skin is the arm's. Farther up the difference stays as it is at START and fades out.
  const same=h=>h<=LOW?h:h>=START+EVEN?START:START-(START+EVEN-h)**2/(4*EVEN),told=new Map(),ASK=24
  // Asked at 24 angles and drawn as waves in between.
  const wave=WAVE??=Array.from({length:ROUND},(_,j)=>Array.from({length:ASK},(_,i)=>{const d=2*Math.PI*(j/ROUND-i/ASK);let v=.5;for(let k=1;k<ASK/2;k++)v+=Math.cos(k*d);return v*2/ASK}))
  const tell=h=>{
    if(told.has(h))return told.get(h)
    const [m,n]=middle(h),ask=Array.from({length:ASK},(_,i)=>{const a=2*Math.PI*i/ASK,x=Math.cos(a),y=Math.sin(a),r=arm.plain(h,a),f=q=>at(m+x*q,n+y*q,h),d=f(r);return [d,f(r+1.5)/1.5-d/1.5]})
    const row=wave.map(w=>w.reduce((s,v,i)=>[s[0]+v*ask[i][0],s[1]+v*ask[i][1]],[0,0]))
    told.set(h,row);return row
  }
  // Only when the skin near the wrist is asked for: a phone grip is solved many times from its joints alone.
  let lead=null
  const extra=()=>lead??=net((h,a,j)=>{if(h>START+FADE||h<LOW-OVER-3*STEP)return 0;const [d,g]=tell(same(h))[j];return (1-ease((h-START)/FADE))*d+(h>16?0:arm.under(h,a)*g*(1-ease((h-2)/14)))})
  const read=(v,h,a)=>{
    let y=(TOP-h)/STEP+1;y=y<1?1:y>rows-3?rows-3:y;const i=Math.floor(y),s=y-i
    let x=a*ROUND/(2*Math.PI);x-=ROUND*Math.floor(x/ROUND);const j=Math.floor(x),t=x-j
    const s1=1-s,t1=1-t,a0=s1*s1*s1/6,a1=(3*s*s*s-6*s*s+4)/6,a3=s*s*s/6,a2=1-a0-a1-a3,b0=t1*t1*t1/6,b1=(3*t*t*t-6*t*t+4)/6,b3=t*t*t/6,b2=1-b0-b1-b3
    const j0=(j+ROUND-1)%ROUND,j1=j%ROUND,j2=(j+1)%ROUND,j3=(j+2)%ROUND;let q=0
    for(let k=0,o=(i-1)*ROUND;k<4;k++,o+=ROUND)q+=(k===0?a0:k===1?a1:k===2?a2:a3)*(b0*v[o+j0]+b1*v[o+j1]+b2*v[o+j2]+b3*v[o+j3])
    return q
  }
  const center=(h,k)=>{let y=(TOP-h)/STEP+1;y=y<1?1:y>rows-3?rows-3:y;const i=Math.floor(y),f=y-i,g=1-f,v=axis[k],a=g*g*g/6,b=(3*f*f*f-6*f*f+4)/6,d=f*f*f/6;return a*v[i-1]+b*v[i]+(1-a-b-d)*v[i+1]+d*v[i+2]}
  const X=from.x,Y=from.y,Z=from.z,end=length+6
  // How far a point is from the skin of the arm alone. More than 9 mm away from it a rough answer does.
  const alone=(h,u,w)=>{
    const x=u-center(h,0),y=w-center(h,1),r=Math.sqrt(x*x+y*y),c=-h-end,i=Math.min(rows-1,Math.max(0,Math.round((TOP-h)/STEP+1)))
    if(r>most[i]+9)return Math.max(.94*(r-most[i]),c)
    if(r<least[i]-9&&c<-9)return .94*(r-least[i])
    const d=.94*(r-read(skin,h,Math.atan2(y,x))),k=8-Math.abs(d-c)
    return Math.max(d,c)+(k>0?k*k/32:0)
  }
  return {arm,length,end:end*unit,
    // The two far corners of the box around it.
    box(){const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9],put=(h,u,w)=>{for(const [k,o] of [X,Y,Z].entries()){const v=o+(H[k]*h+U[k]*u+W[k]*w)*unit;if(v<lo[k])lo[k]=v;if(v>hi[k])hi[k]=v}}
      for(let i=0;i<rows;i++){const h=TOP-(i-1)*STEP;if(h>0||h<-end-STEP)continue;for(let j=0;j<ROUND;j+=3){const a=2*Math.PI*j/ROUND,r=skin[i*ROUND+j];put(h,line2[i][0]+r*Math.cos(a),line2[i][1]+r*Math.sin(a))}}
      return [lo,hi]},
    distance(x,y,z){
    const a=x-X,b=y-Y,c=z-Z,h=(a*H[0]+b*H[1]+c*H[2])/unit
    if(h>=START+FADE)return own(x,y,z)
    const u=(a*U[0]+b*U[1]+c*U[2])/unit,w=(a*W[0]+b*W[1]+c*W[2])/unit
    if(h<=LOW-OVER)return alone(h,u,w)*unit
    const e=same(h),p=u-center(e,0),q=w-center(e,1),r=Math.hypot(p,q),near=own(x,y,z)-unit*read(extra(),h,Math.atan2(q,p))*Math.min(1,r/10)
    if(h>=LOW)return near
    const t=ease((LOW-h)/OVER);return near+(alone(h,u,w)*unit-near)*t
  }}
}
