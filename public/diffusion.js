import * as T from 'three'

// Direct incident light only. The final skin pass samples this field in
// projected millimetres. Reflection, pigment and nail gloss remain local.
export function skinUniforms(){
 return {
  lightField:{value:null},lightDepth:{value:null},exitLight:{value:null},exitDepth:{value:null},
  cameraData:{value:new T.Vector4()},lensScale:{value:0},handID:{value:0}
 }
}
export const diffusionCode=`
uniform sampler2D lightField,lightDepth,exitLight,exitDepth;
uniform vec4 cameraData;
uniform float handID;
// Reconstruct nearby surfaces from the same depth buffer. A tangent
// plane contributes zero, even when viewed edge-on. A phone edge or
// enclosing finger above the tangent plane occludes the hemisphere.
float enclosure=0.;
float occlusionAt(vec2 at,float depth,float support){
 vec2 offset=(at-gl_FragCoord.xy*cameraData.xy)*vec2(cameraData.y/cameraData.x,1.);
 vec3 v=vViewPosition*(1.-depth/vViewPosition.z)+vec3(offset*depth/lensScale,0.);
 float d2=max(.001,dot(v,v));
 float cosine=max(0.,(dot(normalize(vNormal),v)-.046)*inversesqrt(d2)-.042);
 return cosine*(1.-smoothstep(.18,1.,d2/(support*support)));
}
float linearZ(float depth){
 return cameraData.z*cameraData.w/(cameraData.w-depth*(cameraData.w-cameraData.z));
}
// These render targets have a single level. Sampling level zero also
// avoids undefined implicit derivatives inside the gated diffusion loop.
float depthMM(vec2 uv){return linearZ(textureLod(lightDepth,uv,0.).r);}
float sameSkin(float tag){
 return 1.-smoothstep(.014,.048,abs(tag-handID));
}
// The kernel lives on the tangent plane in millimetres. Project each
// sample individually rather than spreading a screen-space circle over
// a curved fingertip. Reject rays that land across the crease or a gap.
void collectLight(vec2 uv,vec3 stepMM,vec3 N,float radius,vec3 weight,inout vec3 energy,inout vec3 norm){
 float z=vViewPosition.z;
 vec2 stepXY=stepMM.xy-vViewPosition.xy*(stepMM.z/z);
 vec2 at=uv+vec2(cameraData.x/cameraData.y,1.)*stepXY*lensScale/max(.01,z-stepMM.z);
 vec4 ray=textureLod(lightField,at,0.);
 float depth=depthMM(at);
 float dist=depth-z+stepMM.z;
 float tilt=abs(dot(normalize(vViewPosition),N));
 float tolerance=.19+.15*radius+.14*radius*radius;
 float discrepancy=abs(dist)*max(.26,tilt);
 float support=1.-smoothstep(.50*tolerance,1.45*tolerance,discrepancy);
 float gate=sameSkin(ray.a)*support;
 if(any(lessThan(at,vec2(0.)))||any(greaterThan(at,vec2(1.))))gate=0.;
 enclosure+=occlusionAt(at,depth,1.5+radius*3.25);
 energy+=weight*gate*ray.rgb*2.;
 norm+=weight*gate;
}
// An exit surface has to be behind this point, lit from the far side,
// and belong to this very hand. A device rejects the ray. A far-side
// nail admits a slightly filtered contribution from the light field.
vec3 throughTissue(vec2 uv,vec3 albedo,float dark,float frontCos){
 vec4 back=textureLod(exitLight,uv,0.);
 float rayDepth=linearZ(textureLod(exitDepth,uv,0.).r)-vViewPosition.z;
 float mm=max(0.,rayDepth)*length(vViewPosition)/vViewPosition.z;
 float gate=sameSkin(back.a)*smoothstep(.27,1.4,mm)*(1.-smoothstep(14.,23.,mm));
 float blood=clamp(bio_perfusion*(1.-.71*flowV.x)+.32*flowV.y,0.,1.7);
 vec3 density=vec3(.129,.292,.435)+vec3(.038,.177,.24)*blood;
 vec3 optical=mm*density+max(.08,strataV.x)*vec3(.56,.92,1.32);
 // Diffuse incoming energy on the far side before attenuating it.
 // A sharp nail shadow should not print its outline through the pad.
 vec3 incoming=back.rgb;
 float total=1.;
 vec2 radius=vec2(cameraData.x/cameraData.y,1.)*lensScale*clamp(.23*mm,.37,1.87)/vViewPosition.z;
 vec2 dir=vec2(.95106,.30902);
 for(int k=0;k<7;k++){
  vec2 at=uv+radius*dir*(.55+.135*float(k));
  vec4 tap=textureLod(exitLight,at,0.);
  float separation=abs(rayDepth+vViewPosition.z-linearZ(textureLod(exitDepth,at,0.).r));
  float weight=sameSkin(tap.a)*(1.-smoothstep(1.,4.,separation));
  incoming+=weight*tap.rgb;
  total+=weight;
  dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
 }
 incoming/=total;
 vec3 transmittance=exp(-optical*(1.+.24*dark)/max(.5,.54+.46*bio_scatter));
 float facing=mix(.79,.64,frontCos);
 return incoming*2.*albedo*transmittance*vec3(.85,.49,.32)*gate*facing*bio_scatter;
}
vec3 diffuseSkin(vec3 original,vec3 albedo,float roughDetail,float dark){
 if(lensScale<=0.)return original;
 vec2 uv=gl_FragCoord.xy*cameraData.xy;
 vec4 middle=textureLod(lightField,uv,0.);
 if(sameSkin(middle.a)<.5)return original;
 vec3 N=normalize(vNormal);
 float incidence=clamp(dot(normalize(vViewPosition),N),0.,1.);
 // Rotate the sample axes smoothly onto the front normal. The view
 // facing case is the identity, including at the centre of a pad.
 float inv=1./max(.1,1.+N.z);
 vec3 A=vec3(1.-N.x*N.x*inv,-N.x*N.y*inv,-N.x);
 vec3 B=vec3(A.y,1.-N.y*N.y*inv,-N.y);
 float epidermal=clamp(1.27*strataV.x+.68,.63,1.48);
 float dermal=clamp(strataV.y*.603+strataV.z*.094,.52,1.6);
 float spread=(.48+.52*bio_scatter)*(1.-.13*clamp(strataV.w,0.,1.));
 float r1=.397*epidermal*spread,r2=1.19*dermal*spread,r3=2.94*dermal*spread;
 vec3 weights=vec3(.134,.312,.49);
 vec3 energy=middle.rgb*2.*weights;
 vec2 dir=vec2(.984808,.173648);
 const mat2 spin=mat2(.5,.8660254,-.8660254,.5);
 for(int k=0;k<6;k++){
  vec3 axis=A*dir.x+B*dir.y,tangent=B*dir.x-A*dir.y;
  collectLight(uv,axis*r1,N,r1,vec3(.032,.066,.064),energy,weights);
  collectLight(uv,(.939693*axis+.34202*tangent)*r2,N,r2,vec3(.06,.042,.017),energy,weights);
  collectLight(uv,(.76604*axis+.64279*tangent)*r3,N,r3,vec3(.052,.0067,.002),energy,weights);
  vec2 farTap=uv+dir*vec2(cameraData.x/cameraData.y,1.)*6.1*lensScale/vViewPosition.z;
  enclosure+=occlusionAt(farTap,depthMM(farTap),17.);
  dir=spin*dir;
 }
 enclosure=clamp(.079*enclosure,0.,.68)*smoothstep(.04,.39,incidence);
 float footprint=lensScale/(vViewPosition.z*cameraData.y);
 float visible=smoothstep(.07,.52,incidence)*smoothstep(.34,1.8,footprint);
 vec3 absorption=exp(-vec3(.036,.19,.26)*max(0.,strataV.x-.16)-vec3(.027,.15,.16)*(1.-flowV.x)*.47);
 vec3 amount=clamp(vec3(.944,.735,.47)*visible*bio_scatter*absorption*(1.-.21*dark)*(1.-.23*roughDetail),0.,.972);
 vec3 broad=albedo*energy/weights;
 vec3 transmitted=throughTissue(uv,albedo,dark,incidence);
 return mix(original,broad,amount)+transmitted*(1.-.61*enclosure);
}
`

function whiteSkin(id,back=false){
 const mat=new T.MeshLambertMaterial({color:0xffffff,toneMapped:false})
 mat.side=back?T.BackSide:T.FrontSide
 mat.customProgramCacheKey=()=>'incident'+id+back
 mat.onBeforeCompile=s=>{
  s.vertexShader='attribute vec4 finish; varying float distanceFromWrist,bedCover;\n'+s.vertexShader
   .replace('#include <begin_vertex>','#include <begin_vertex>\ndistanceFromWrist=finish.z;bedCover=finish.x;')
  s.fragmentShader='varying float distanceFromWrist,bedCover; uniform float sleeveEnd;\n'+s.fragmentShader
   .replace('#include <opaque_fragment>',
    'if(distanceFromWrist>=sleeveEnd)discard; gl_FragColor=vec4(.5*reflectedLight.directDiffuse,'+id+');')
  // Three reverses normals for culled front faces. We need the outer
  // normal of the far surface when evaluating the light that enters it.
  if(back)s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\nnormal=-normal;')
  if(back)s.fragmentShader=s.fragmentShader.replace('.5*reflectedLight.directDiffuse',
   '.5*reflectedLight.directDiffuse*mix(vec3(1.),vec3(.88,.815,.765),clamp(bedCover,0.,1.))')
  s.uniforms.sleeveEnd=mat.userData.end
 }
 mat.userData.end={value:102}
 return mat
}

export function createDiffusion(renderer,scene,camera,hands){
 const size=new T.Vector2()
 const target=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),
  magFilter:T.LinearFilter,minFilter:T.LinearFilter,generateMipmaps:false})
 const exit=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),
  magFilter:T.LinearFilter,minFilter:T.LinearFilter,generateMipmaps:false})
 const matte=new T.MeshBasicMaterial({color:0,toneMapped:false})
 // The nail overlaps the bed. It cannot serve as the exit of a skin ray
 // that crosses the sidewall. Filter by bed coverage on the skin itself.
 const hiddenPlate=new T.MeshBasicMaterial({visible:false})
 const passes=hands.map((m,i)=>{
  const tag=i?.72:.31,skin=whiteSkin(tag),back=whiteSkin(tag,true)
  const u=m.material[0].userData.scatter
  u.handID.value=tag;u.lightField.value=target.texture;u.lightDepth.value=target.depthTexture
  u.exitLight.value=exit.texture;u.exitDepth.value=exit.depthTexture
  back.userData.end=skin.userData.end
  return {m,u,skin,back,materials:[skin,matte,skin],reverse:[back,hiddenPlate,back]}
 })
 // Build the shadow maps once, with the real phone occluding the hand.
 // A matte occluder contributes no light to a skin sample.
 function draw(phone,dot,enabled=true){
  if(!enabled){renderer.render(scene,camera);return}
  const previous=renderer.getRenderTarget(),shadow=renderer.shadowMap.autoUpdate
  const wasDot=dot.visible,original=[],hidden=[]
  renderer.getDrawingBufferSize(size)
  const ratio=Math.min(1,1440/Math.max(size.x,size.y))
  target.setSize(Math.max(1,Math.round(size.x*ratio)),Math.max(1,Math.round(size.y*ratio)))
  exit.setSize(target.width,target.height)
  try{
   for(const {m,materials,skin} of passes){
    for(const c of m.children)if(c.userData.fibers&&c.visible){
     c.visible=false;hidden.push(c)
    }
    original.push([m,m.material]);m.material=materials
    skin.userData.end.value=m.userData.forearm.value
   }
   if(phone.visible)phone.traverse(o=>{
    if(!o.isMesh)return
    original.push([o,o.material]);o.material=matte
   })
   dot.visible=false
   renderer.setRenderTarget(target);renderer.render(scene,camera)
   renderer.shadowMap.autoUpdate=false
   for(const {m,reverse} of passes)m.material=reverse
   renderer.setRenderTarget(exit);renderer.render(scene,camera)
  }finally{
   renderer.shadowMap.autoUpdate=shadow
   renderer.setRenderTarget(previous);dot.visible=wasDot
   for(const [m,mat] of original)m.material=mat
   for(const c of hidden)c.visible=true
  }
  try{
   for(const {u} of passes){
    u.cameraData.value.set(1/size.x,1/size.y,camera.near,camera.far)
    u.lensScale.value=.5*camera.projectionMatrix.elements[5]
   }
   renderer.shadowMap.autoUpdate=false
   renderer.render(scene,camera)
  }finally{
   renderer.shadowMap.autoUpdate=shadow
   for(const {u} of passes)u.lensScale.value=0
  }
 }
 draw.dispose=()=>{
  target.dispose();exit.dispose();matte.dispose();hiddenPlate.dispose()
  for(const {skin,back,u} of passes){
   skin.dispose();back.dispose()
   for(const key of ['lightField','lightDepth','exitLight','exitDepth'])u[key].value=null
   u.lensScale.value=0
  }
 }
 return draw
}
