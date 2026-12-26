import * as T from 'three'
import {attachDisplay} from './display.js'
import {RoundedBoxGeometry} from './RoundedBoxGeometry.js'
import {clamp} from './hands.js'

// Profiled frame with concentric rails. Units are mm throughout the scene.
function loop(w,h,r,segments=24){
 const pts=[]
 for(let j=0;j<4;j++){
  const x=(j===0||j===3?1:-1)*(w/2-r),y=(j<2?1:-1)*(h/2-r)
  for(let i=0;i<=segments;i++){
   const a=Math.PI/2*(j+i/segments)
   pts.push([x+Math.cos(a)*r,y+Math.sin(a)*r])
  }
 }
 return pts
}
function body(w,h,r,levels){
 const g=new T.BufferGeometry(),p=[],f=[]
 let n
 for(const [z,b] of levels){
  const rim=loop(w-b*2,h-b*2,r-b);n=rim.length
  const start=p.length/3
  for(const [x,y] of rim)p.push(x,y,z)
  if(start)for(let i=0;i<n;i++){
   const a=start+i,c=start+(i+1)%n
   f.push(a-n,c-n,c,c,a,a-n)
  }
 }
 const end=p.length/3-n
 for(let i=1;i<n-1;i++)f.push(0,i+1,i,end,end+i,end+i+1)
 g.setIndex(f);g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.computeVertexNormals()
 return g
}
function plane(w,h,r){
 const pts=loop(w,h,r),g=new T.BufferGeometry(),p=[0,0,0],uv=[.5,.5],f=[]
 pts.forEach(([x,y],i)=>{p.push(x,y,0);uv.push(x/w+.5,y/h+.5);f.push(0,i+1,(i+1)%pts.length+1)})
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(f);g.computeVertexNormals()
 return g
}
export function makeWallpaper(){
 const cv=document.createElement('canvas'),w=cv.width=1080,h=cv.height=2340
 const ctx=cv.getContext('2d'),img=ctx.createImageData(w,h)
 let seed=95
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const x=i/w,y=j/h
  const lo=.47+.18*Math.cos(3.5*x+1.3)
  const hi=.65+.13*Math.sin(3*x+.1)
  let r=3+16*y,g=8+24*y,b=24+30*y
  for(let k=0;k<4;k++){
   const axis=[lo+.14*x,hi-.03*x,.42+.38*x+.11*Math.sin(x*3),.93-.32*x+.084*Math.cos(x*4)][k]
   const d=(y-axis)*(k%2===0?1:-1)
   const wide=Math.exp(-Math.abs(d)*9.)
   const edge=Math.exp(-Math.abs(d)*180.)
   const layer=(d>0?1:.23)
   const ripple=.8+.2*Math.sin(410*d)*Math.exp(-Math.abs(d)*38)
   const l=wide*layer*ripple
   const veil=clamp(d*150+1,0,1)
   r=r*(1-veil*.7)+l*(k===2?100:8)+edge*91
   g=g*(1-veil*.7)+l*(k===2?191:64)+edge*114
   b=b*(1-veil*.48)+l*199+edge*94
  }
  const a=(j*w+i)*4
  seed=(1664525*seed+1013904223)>>>0
  const grain=(seed/4294967296-.5)*6
  img.data[a]=r+grain;img.data[a+1]=g+grain;img.data[a+2]=b+grain;img.data[a+3]=255
 }
 ctx.putImageData(img,0,0)
 ctx.fillStyle='#e4ebff';ctx.textAlign='center'
 ctx.font='500 46px "Segoe UI",sans-serif'
 ctx.fillText('Saturday, December 12',540,310)
 ctx.font='500 252px "Segoe UI",sans-serif'
 ctx.letterSpacing='-12px'
 ctx.fillText('9:41',536,534)
 ctx.letterSpacing='0px'
 ctx.beginPath();ctx.roundRect(361,h-43,358,13,8);ctx.fill()
 for(const x of [149,931]){
  ctx.fillStyle='#ffffff21';ctx.beginPath();ctx.arc(x,h-195,75,0,Math.PI*2);ctx.fill()
  ctx.save();ctx.translate(x,h-195);ctx.fillStyle='white';ctx.lineWidth=6;ctx.strokeStyle='white'
  if(x<540){
   ctx.fillRect(-21,-30,42,8)
   ctx.fill(new Path2D('M-21 -16H21L12 0V29Q12 34 7 34H-7Q-12 34 -12 29V0Z'))
   ctx.fillStyle='#132045';ctx.beginPath();ctx.arc(0,9,5,0,Math.PI*2);ctx.fill()
  }else{
   ctx.beginPath();ctx.roundRect(-35,-19,70,46,8);ctx.roundRect(-17,-27,34,18,5);ctx.fill()
   ctx.fillStyle='#14234a';ctx.beginPath();ctx.arc(0,4,14,0,Math.PI*2);ctx.fill()
  }
  ctx.restore()
 }
 return cv
}
export function screenTexture(src){
 const texture=src instanceof HTMLVideoElement?new T.VideoTexture(src):new T.CanvasTexture(src)
 texture.colorSpace=T.SRGBColorSpace
 texture.anisotropy=8
 return texture
}
function standard(color,metalness,roughness){
 return new T.MeshStandardMaterial({color,metalness,roughness})
}
export function buildPhone(state,texture,after){
 const phone=new T.Group()
 phone.name='Device'
 const {w,h,t,r,color}=state.device
 const metal=standard(color,.89,.31)
 const polished=standard(0xc2c7cc,.95,.16),edge=standard(0x242425,.71,.34)
 const rubber=standard(0x0c0b0f,.14,.39),glass=standard(0x06070b,.34,.17)
 function piece(name,geo,mat,x=0,y=0,z=0){
  const mesh=new T.Mesh(geo,mat)
  mesh.position.set(x,y,z);mesh.name=name
  mesh.castShadow=mesh.receiveShadow=true
  phone.add(mesh);return mesh
 }
 const face=(name,w,h,r,mat,z,x=0,y=0)=>piece(name,plane(w,h,r),mat,x,y,z)
 const disc=(name,r,depth,mat,x,y,z)=>{
  const m=piece(name,new T.CylinderGeometry(r,r,depth,64),mat,x,y,z)
  m.rotation.x=Math.PI/2
  return m
 }
 piece('Satin rails',body(w,h,r,[[-t,.95],[-t+.09,.61],[-t+.26,.3],[-t+.53,.1],[-t+.89,0],[-1,0],[-.62,.1],[-.34,.3],[-.17,.57],[-.1,.95]]),metal)
 piece('Glass surround',body(w-1.48,h-1.48,r-.74,[[-.27,.16],[-.18,0],[-.11,.04],[-.03,.21],[-.013,.44]]),edge)
 face('Black mask',w-2.15,h-2.15,r-1.075,glass,-.009)
 const W=w-4.35,H=h-4.35
 const screen=new T.MeshBasicMaterial({map:texture,toneMapped:false})
 const display=face('Display',W,H,r-2.175,screen,0)
 display.receiveShadow=false;display.castShadow=false
 // Artwork retains its source ratio on every phone size.
 const image=texture.image
 const horizontal=state.grip==='landscape'
 if(horizontal){
  phone.rotation.z=Math.PI/2
  const uv=display.geometry.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,1-uv.getY(i),uv.getX(i))
 }
 const ratio=(image.videoWidth||image.width)/(image.videoHeight||image.height)/(horizontal?H/W:W/H)
 const fit=state.fit==='contain'
 const sx=fit?Math.max(1,1/ratio):Math.min(1,1/ratio)
 const sy=fit?Math.max(1,ratio):Math.min(1,ratio)
 texture.repeat.set(sx,sy);texture.offset.set((1-sx)*.5,(1-sy)*.5)
 phone.userData.transition=attachDisplay(screen,texture,after,horizontal?H/W:W/H,fit)
 // A thin optical overlay catches softboxes without washing out the display.
 const coat=standard(0x060709,.22,.2)
 coat.transparent=true;coat.opacity=.092;coat.depthWrite=false
 const pane=face('Cover glass',w-2.2,h-2.2,r-1.1,coat,.012)
 pane.castShadow=false
 if(state.island){
  const notch=face('Front sensors',20.2,5.72,2.859,new T.MeshBasicMaterial({color:0x040407}),.03,0,h/2-7.38)
  notch.castShadow=false
  disc('Front lens',1.76,.02,edge,6.7,h/2-7.38,.048)
  disc('Front optics',1.46,.02,standard(0x0b0e1e,.24,.15),6.7,h/2-7.38,.06)
  disc('Lens glint',.34,.02,standard(0x29345c,.52,.2),6.32,h/2-6.94,.075)
 }
 face('Speaker',12,.45,.22,rubber,-.003,0,h/2-1.54)
 const back=standard(color,.48,.44)
 // Brushed, softly graduated back glass. Keep the large studio highlight
 // in reflection space so it travels with the orbit.
 back.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 worldRear;\n'+s.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   worldRear=(modelMatrix*vec4(transformed,1.)).xyz;`)
  s.fragmentShader='varying vec3 worldRear;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
   vec3 viewRay=normalize(worldRear-cameraPosition);
   vec3 reflected=reflect(viewRay,normalize(inverseTransformDirection(normal,viewMatrix)));
   float u=reflected.x*.57+reflected.y;
   float roll=exp(-pow(abs((u-.083)*7.2),2.));
   float grain=fract(sin(dot(floor(worldRear.xy*9.), vec2(21.357,7.895)))*42172.);
   outgoingLight*=.78+.27*roll+.12*smoothstep(-.1,.11,u)+.049*grain;
   #include <opaque_fragment>`)
 }
 const backPlate=face('Frosted back',w-2.02,h-2.02,r-1.01,back,-t-.012)
 backPlate.rotation.y=Math.PI
 for(const [side,offset,length] of [[1,22,18],[-1,16,12],[-1,31,12],[-1,46,7]]){
  piece('Key inset',new RoundedBoxGeometry(1,length+.56,3.8,5,.46),rubber,side*(w/2-.39),offset,-t/2)
  piece('Button',new RoundedBoxGeometry(1.13,length,3.25,5,.54),metal,side*(w/2+.063),offset,-t/2)
 }
 for(const x of [-1,1])for(const y of [-1,1]){
  piece('Antenna break',new T.BoxGeometry(.045,1.14,t-1.95),edge,x*w/2,y*(h/2-17),-t/2)
 }
 const moduleX=w/2-22,moduleY=h/2-22
 const block=piece('Camera housing',body(37,37,9,[[-2,.85],[-1.84,.42],[-1.47,.09],[-1,0],[0,0]]),back,moduleX,moduleY,-t)
 for(const [dx,dy] of [[8,8.55],[8,-8.55],[-7.7,0]]){
  const x=moduleX+dx,y=moduleY+dy
  disc('Polished lens lip',7.96,1.82,polished,x,y,-t-2.8)
  disc('Lens mount',7.65,1.89,edge,x,y,-t-2.84)
  disc('Lens glass',7.24,.16,glass,x,y,-t-3.78)
  const optics=standard(0x11243a,.55,.13)
  optics.emissive.setHex(0x10152a)
  disc('Optics',4.74,.08,optics,x,y,-t-3.87)
  disc('Aperture',3.1,.06,glass,x,y,-t-3.95)
  const coat=standard(0x151933,.56,.12)
  coat.emissive.setHex(0x101e3d)
  disc('Coating',1.75,.04,coat,x,y,-t-4)
  const lip=piece('Lens chamfer',new T.TorusGeometry(7.75,.18,10,64),polished,x,y,-t-3.76)
  const optic=piece('Lens reflection',new T.SphereGeometry(.87,24,12),standard(0x6898dc,.25,.21),x+1.31,y+.85,-t-4.05)
  optic.scale.set(1,.53,.08);optic.rotation.z=-.48
  optic.material.emissive.setHex(0x354776)
  const gleam=piece('Light strip',new T.TorusGeometry(6.32,.105,8,48,.95),new T.MeshBasicMaterial({color:0x393b44}),x,y,-t-3.91)
  gleam.rotation.z=.62
 }
 disc('Flash',3.28,.28,standard(0xfff5d8,.12,.44),moduleX-7.7,moduleY+12,-t-2)
 disc('Sensor',3.27,.25,glass,moduleX-7.7,moduleY-12,-t-2)
 disc('Microphone',.56,.08,rubber,moduleX-.64,moduleY-14.2,-t-2)
 const port=piece('Charge port',new RoundedBoxGeometry(9.5,1,3.1,6,.45),rubber,0,-h/2+.42,-t/2)
 for(const side of [-1,1])for(let i=0;i<6;i++){
  piece('Speaker vent',new T.CylinderGeometry(.65,.65,.3,16),rubber,side*(11+2.5*i),-h/2+.1,-t/2)
 }
 phone.userData.display=display
 return phone
}
export function disposePhone(phone){
 phone.traverse(obj=>{if(obj.isMesh){obj.geometry.dispose();obj.material.dispose()}})
 phone.removeFromParent()
}

