import * as T from 'three'

// The centre ray through the lens is the pinhole image. Keep its actual
// z-buffer for picking. It includes nails, the posed mesh, occlusion and
// every width setting. Pointer motion doesn't cast against a rest mesh.
const vertexShader='varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}'
export function focusPull(renderer,camera,orbit,plane,eye,request,{button,enabled=()=>true}={}){
 const canvas=renderer.domElement,reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const pin=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
 const depth=pin.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
 depth.magFilter=depth.minFilter=T.NearestFilter
 const sample=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
 const point=new T.Vector2(),limits=new T.Vector2(),draw=(fragmentShader,uniforms={},toneMapped=false)=>{
  const quad=new T.Mesh(plane,new T.ShaderMaterial({depthTest:false,depthWrite:false,vertexShader,
   uniforms:{depth:{value:depth},...uniforms},fragmentShader,toneMapped}))
  quad.frustumCulled=false
  return quad
 }
 // Encode one depth value, for devices without floating-point readback.
 const meter=draw(`
  uniform sampler2D depth;
  uniform vec2 where;
  void main(){
   float d=texture2D(depth,where).r;
   if(d>=1.){gl_FragColor=vec4(0.);return;}
   uint bits=uint(d*16777215.);
   gl_FragColor=vec4(float(bits>>16),float((bits>>8)&255u),float(bits&255u),255.)/255.;
  }`,{where:{value:point}})
 // Only during the short lens movement. The final frame is integrated
 // from the real aperture, with perspective, cast shadows and disocclusion.
 const preview=draw(`
  varying vec2 at;
  uniform sampler2D depth,picture;
  uniform vec2 limits;
  uniform float strength,planeZ;
  float spread(vec2 uv){
   float d=texture2D(depth,uv).r;
   float invZ=mix(1./limits.x,1./limits.y,d);
   return min(.017,abs(invZ-1./planeZ)*strength);
  }
  void main(){
   vec2 px=1./vec2(textureSize(depth,0));
   float radius=spread(at);
   vec4 sum=texture2D(picture,at);
   float weight=1.;
   if(radius>px.y*.65){
    float phase=6.2831853*fract(dot(gl_FragCoord.xy,vec2(.75487767,.5698403)));
    for(int j=0;j<18;j++){
     float dist=radius*sqrt((float(j)+.5)/18.);
     vec2 p=at+dist*vec2(cos(phase)*px.x/px.y,sin(phase));
     phase+=2.399963;
     float w=smoothstep(dist-1.5*px.y,dist+1.5*px.y,spread(p));
     sum+=texture2D(picture,p)*w;
     weight+=w;
    }
   }
   gl_FragColor=vec4(sum.rgb/max(.0001,sum.a),min(1.,sum.a/weight));
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
   gl_FragColor.rgb*=gl_FragColor.a;
  }`,{picture:{value:pin.texture},limits:{value:limits},strength:{value:0},planeZ:{value:1}},true)
 let on=true,ready=false,started=0,from=0,to=0,last=0,version=0,scheduled=0,waiting=null,tap
 const neutral=()=>camera.position.distanceTo(orbit.target)
 const marker=document.createElement('span')
 marker.setAttribute('aria-hidden','true')
 marker.style.cssText='display:none;position:fixed;z-index:3;pointer-events:none;width:32px;height:32px;transform:translate(-50%,-50%);color:white;filter:drop-shadow(0 1px 3px #0008)'
 marker.innerHTML='<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M9 2H4Q2 2 2 4V9 M23 2H28Q30 2 30 4V9 M2 23V28Q2 30 4 30H9 M30 23V28Q30 30 28 30H23"/></svg>'
 document.body.append(marker)
 function feedback(x,y){
  marker.style.display='block';marker.style.left=x+'px';marker.style.top=y+'px'
  marker.getAnimations().forEach(a=>a.cancel())
  marker.animate([{opacity:.85,scale:reduced.matches?1:1.3},{opacity:.96,scale:1,offset:.28},{opacity:.88,offset:.55},{opacity:0}],
   {duration:590,easing:'ease-out',fill:'forwards'})
 }
 function invalidate(){
  ++version;clearTimeout(scheduled);ready=false;from=last=to=started=0;waiting=null
  marker.style.display='none';delete canvas.dataset.focusDepth
 }
 function home(){
  ++version;clearTimeout(scheduled);waiting=null;from=last=to=started=0
  marker.style.display='none';delete canvas.dataset.focusDepth;request()
 }
 async function pick(x,y,id){
  if(id!==version||!on||!enabled())return
  if(!ready){waiting={x,y,id,time:performance.now()};return}
  const rect=canvas.getBoundingClientRect()
  point.set((x-rect.left)/rect.width,1-(y-rect.top)/rect.height)
  if(point.x<0||point.x>1||point.y<0||point.y>1)return
  const data=new Uint8Array(4),old=renderer.getRenderTarget()
  try{
   renderer.setRenderTarget(sample)
   renderer.render(meter,eye)
  }finally{renderer.setRenderTarget(old)}
  if(renderer.readRenderTargetPixelsAsync)await renderer.readRenderTargetPixelsAsync(sample,0,0,1,1,data)
  else renderer.readRenderTargetPixels(sample,0,0,1,1,data)
  if(id!==version||!data[3]||!on||!enabled())return
  const z=(data[0]*65536+data[1]*256+data[2])/16777215
  const d=camera.near*camera.far/(camera.far-(camera.far-camera.near)*z)
  if(!(d>camera.near&&d<camera.far))return
  if(to&&Math.abs(1/d-1/to)*pin.height*aperture(to)*camera.projectionMatrix.elements[5]*.5<.46)return
  from=last||to||neutral();to=d
  started=reduced.matches?0:performance.now()
  canvas.dataset.focusDepth=String(d)
  feedback(x,y);request()
 }
 function aim(x,y,delay){
  clearTimeout(scheduled)
  const id=++version
  scheduled=setTimeout(()=>pick(x,y,id).catch(e=>{if(id===version)console.warn('Focus sample unavailable',e)}),delay)
 }
 function cancel(){++version;clearTimeout(scheduled);waiting=null;tap=null}
 canvas.addEventListener('pointermove',e=>{
  if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>5)tap=null
  if(e.buttons||e.pointerType==='touch'||!on||!e.isPrimary)return
  aim(e.clientX,e.clientY,58)
 })
 canvas.addEventListener('pointerdown',e=>{
  cancel()
  if(e.isPrimary&&e.button===0)tap={x:e.clientX,y:e.clientY}
 })
 canvas.addEventListener('pointerup',e=>{
  // OrbitControls finishes its pointer-up handler later in this same
  // event. Let it invalidate the old view before queuing a tap.
  if(tap&&e.isPrimary&&on)setTimeout(()=>aim(e.clientX,e.clientY,12),0)
  tap=null
 })
 canvas.addEventListener('pointercancel',cancel)
 canvas.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')cancel()})
 canvas.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&to){e.preventDefault();home()}
  if(e.key.toLowerCase()==='f'&&on&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   const b=canvas.getBoundingClientRect()
   e.preventDefault();aim(b.left+b.width/2,b.top+b.height/2,0)
  }
 })
 if(button){
  button.hidden=false
  button.onclick=()=>{on=!on;button.setAttribute('aria-pressed',String(on));if(!on)home();else if(!ready)request()}
 }
 // Units follow the camera. The two studios use metres and millimetres.
 function aperture(d){
  const mm=camera.far>100?1:.001
  return Math.min(11*mm,Math.max(1.25*mm,.014*d+1.32*mm),.056*d)
 }
 return {
  invalidate,
  // Retain just one full-resolution exposure when the view changes.
  take(w,h){
   if(ready||!on||!enabled())return null
   pin.setSize(w,h)
   return pin
  },
  captured(){
   ready=true
   const q=waiting;waiting=null
   if(q&&performance.now()-q.time<1600)queueMicrotask(()=>pick(q.x,q.y,q.id).catch(()=>{}))
  },
  get plane(){return to},
  get radius(){return to?aperture(to):0},
  moving(){
   if(!to||!started||!ready)return false
   const t=Math.min(1,(performance.now()-started)/205),a=t*t*(3-2*t)
   last=1/((1-a)/from+a/to)
   if(t>=1){started=0;return false}
   limits.set(camera.near,camera.far)
   const u=preview.material.uniforms
   u.planeZ.value=last
   u.strength.value=aperture(last)*camera.projectionMatrix.elements[5]*.5
   renderer.setRenderTarget(null);renderer.render(preview,eye)
   return true
  }
 }
}
