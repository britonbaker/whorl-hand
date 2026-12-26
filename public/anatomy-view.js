import {slice} from './section-volume.js'
import * as T from 'three'

// Diagnostic only. Use the solver buffers and leave export materials intact.
export function tissueView(){
 const m=new T.ShaderMaterial({
  uniforms:{mode:{value:0},end:{value:102}},transparent:true,
  vertexShader:`
  attribute vec2 region;
  attribute vec4 finish;
  varying vec2 values;
  varying vec3 viewN;
  varying vec2 mask;
  void main(){
   values=region;
   mask=finish.zw;
   viewN=normalMatrix*normal;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`,
  fragmentShader:`
  uniform float mode,end;
  varying vec2 values,mask;
  varying vec3 viewN;
  void main(){
   float v=clamp(mode<1.5?(values.x-.8)/1.4:values.y,0.,1.);
   vec3 a=vec3(.035,.113,.315),b=vec3(.075,.621,.51),c=vec3(1.,.635,.21);
   vec3 color=mix(mix(a,b,smoothstep(0.,.56,v)),c,smoothstep(.47,1.,v));
   color=mix(color,vec3(.2,.21,.25),mask.y);
   if(mode>2.5)color=vec3(.031,.054,.083);
   float shade=.62+.38*max(0.,dot(normalize(viewN),normalize(vec3(-.5,.55,1.))));
   gl_FragColor=vec4(color*shade,1.-smoothstep(.2*end,end,mask.x));
   #include <colorspace_fragment>
  }`
 })
 return (renderer,scene,camera,hands,mode,end)=>{
  const hidden=[],previous=[],cuts=[]
  for(const h of hands)if(h.visible){
   const g=h.geometry
   if(!g.attributes.region){
    const {rest,ease}=g.userData.tissue
    const a=new Float32Array(2*g.attributes.position.count)
    for(let i=0;i<ease.length;i++){a[2*i]=rest[4*i]+rest[4*i+1];a[2*i+1]=ease[i]}
    g.setAttribute('region',new T.BufferAttribute(a,2))
   }
   for(const o of h.children)if(o.visible){o.visible=false;hidden.push(o)}
   previous.push([h,h.material])
   h.material=m
   if(mode===3){const cut=slice(h,Number(document.getElementById("volumeCut").value),end);h.add(cut);cuts.push(cut)}
  }
  m.uniforms.mode.value=mode;m.uniforms.end.value=end
  try{renderer.render(scene,camera)}
  finally{
   for(const cut of cuts)cut.removeFromParent()
   for(const [h,material] of previous)h.material=material
   for(const o of hidden)o.visible=true
  }
 }
}

