// A short photographic exposure once the camera and hand have stopped.
// During a gesture the caller draws normally. Each extra frame moves the
// pupil and the area-light sample, never the geometry or the print.
import * as T from 'three'
import {focusPull} from './camera-focus.js'

function sequence(n, base) {
  let value=0, scale=1/base
  while(n) { value+=(n%base)*scale; n=Math.floor(n/base); scale/=base }
  return value-.5
}
const vertexShader = 'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}'
export function still(renderer,scene,camera,orbit,lights){
  if(!renderer.extensions.has('EXT_color_buffer_float')) return null
  const frame=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
  frame.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
  frame.depthTexture.magFilter=frame.depthTexture.minFilter=T.NearestFilter
  const sum=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
  const flat=new T.Camera(), plane=new T.PlaneGeometry(2,2)
  const add=new T.Mesh(plane,new T.ShaderMaterial({
    uniforms:{sampleFrame:{value:frame.texture},depthField:{value:frame.depthTexture},
      invLens:{value:new T.Matrix4()},reach:{value:0},spin:{value:0}},vertexShader,
    // Estimate how much of the sky a finger or a fold hides, in metres.
    // Rotate the samples between exposures so no stipple follows the camera.
    fragmentShader:`
      uniform sampler2D sampleFrame, depthField;
      uniform mat4 invLens;
      uniform float reach, spin;
      varying vec2 coord;
      vec3 surface(vec2 uv){
        vec4 p=invLens*vec4(uv*2.-1.,texture2D(depthField,uv).r*2.-1.,1.);
        return p.xyz/p.w;
      }
      void main(){
        gl_FragColor=texture2D(sampleFrame,coord);
        vec3 p=surface(coord),nx=dFdx(p),ny=dFdy(p);
        if(gl_FragColor.a<.01||reach<=0.)return;
        vec3 n=normalize(cross(nx,ny));
        vec2 span=-reach*.5/(p.z*vec2(invLens[0].x,invLens[1].y));
        float blocked=0.;
        float angle=spin+6.2831853*fract(dot(gl_FragCoord.xy,vec2(.75487767,.5698403)));
        for(int i=0;i<12;i++){
          float r=(float(i)+.6)/12.;
          vec2 uv=coord+span*vec2(cos(angle),sin(angle))*(.055+.89*r*r);
          angle+=2.39996323;
          if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))continue;
          vec3 v=surface(uv)-p;
          float d=length(v);
          float horizon=max(0.,(dot(n,v)-.000095)/max(.0001,d)-.075);
          blocked+=horizon*(1.-smoothstep(reach*.42,reach*1.6,d));
        }
        gl_FragColor.rgb*=exp(-vec3(.108,.138,.156)*blocked);
      }`,
    depthTest:false,depthWrite:false,toneMapped:false,transparent:true,
    blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor
  }))
  const present=new T.Mesh(plane,new T.ShaderMaterial({
    uniforms:{total:{value:sum.texture},scale:{value:1},grain:{value:0}},vertexShader,
    depthWrite:false,depthTest:false,fragmentShader:`
      uniform sampler2D total;
      uniform float scale,grain;
      varying vec2 coord;
      void main(){
        vec4 s=texture2D(total,coord)*scale;
        gl_FragColor=vec4(max(s.rgb,vec3(0.))/max(.0001,s.a),min(s.a,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        if(grain>0.){
          // Very fine, stationary photographic grain. Apply after the
          // exposure, leaving the material, alpha and print untouched.
          vec2 p=gl_FragCoord.xy;
          float a=fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
          float b=fract(44.45391*fract(dot(p.yx,vec2(.0913611,.0137429))));
          float l=dot(gl_FragColor.rgb,vec3(.213,.715,.072));
          gl_FragColor.rgb=clamp(gl_FragColor.rgb+grain*(a+b-1.)*(.56+1.4*l*(1.-l)),0.,1.);
        }
        gl_FragColor.rgb*=gl_FragColor.a;
      }`
  }))
  add.frustumCulled=present.frustumCulled=false
  const eye=new T.Vector3(), right=eye.clone(), up=eye.clone(), light=eye.clone(), projection=new T.Matrix4()
  let count=0,pull
  return {
    reset(){count=0;pull?.invalidate()},
    autofocus(request,options){
      pull??=focusPull(renderer,camera,orbit,plane,flat,()=>{count=0;request()},options)
    },
    compile(object) {
      const old=renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(frame)
        return renderer.compileAsync(object,camera,scene)
      } finally {
        renderer.setRenderTarget(old)
      }
    },
    // Use the same HDR target and shader programs while moving as at rest.
    // This also avoids a second full compile at the end of the first pose.
    single(){
      present.material.uniforms.grain.value=0
      frame.setSize(renderer.domElement.width,renderer.domElement.height)
      renderer.setRenderTarget(frame);renderer.render(scene,camera)
      present.material.uniforms.total.value=frame.texture
      present.material.uniforms.scale.value=1
      renderer.setRenderTarget(null);renderer.render(present,flat)
    },
    step(view,optics={}){
      present.material.uniforms.grain.value=optics.grain??0
      const macro=view!=='hand'
      const samples=optics.samples??(macro?32:16)
      if(pull?.moving())return false
      if(count>=samples)return true
      if(!count){
        const w=renderer.domElement.width,h=renderer.domElement.height
        frame.setSize(w,h);sum.setSize(w,h)
        present.material.uniforms.total.value=sum.texture
        renderer.setRenderTarget(sum);renderer.clear()
      }
      const k=++count
      eye.copy(camera.position);projection.copy(camera.projectionMatrix)
      right.setFromMatrixColumn(camera.matrixWorld,0)
      up.setFromMatrixColumn(camera.matrixWorld,1)
      light.copy(lights.key.position)
      const focal=pull?.plane||orbit.target.distanceTo(eye)
      const pin=k===1&&pull?.take(frame.width,frame.height)
      const target=pin||frame
      // Distribute rays across the disk from the first few samples.
      const theta=k*2.39996322973,rad=Math.sqrt(sequence(k,2)+.5)
      const aperture=pin?0:(pull?.radius||(optics.aperture??(view==='print'?.0014:.00115)))*rad
      const x=Math.cos(theta)*aperture,y=Math.sin(theta)*aperture
      const spread=pin?0:optics.spread??(macro?.115:.19)
      const auto=renderer.autoClear
      try{
        camera.position.addScaledVector(right,x).addScaledVector(up,y)
        const M=camera.projectionMatrix.elements
        if(!pin){
          M[8]+=2*sequence(k,3)/frame.width-M[0]*x/focal
          M[9]+=2*sequence(k,5)/frame.height-M[5]*y/focal
        }
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
        camera.updateMatrixWorld()
        lights.key.position.x+=spread*sequence(k,7)
        lights.key.position.y+=spread*sequence(k,11)
        lights.key.position.z+=spread*sequence(k,13)
        renderer.shadowMap.needsUpdate=true
        renderer.setRenderTarget(target);renderer.render(scene,camera)
        if(pin)pull.captured()
        add.material.uniforms.sampleFrame.value=target.texture
        add.material.uniforms.depthField.value=target.depthTexture
        add.material.uniforms.invLens.value.copy(camera.projectionMatrixInverse)
        add.material.uniforms.spin.value=k*2.39996323
        add.material.uniforms.reach.value=optics.reach??(view==='print'?0:view==='nail'?.0023:view==='palm'?.005:.014)
        renderer.autoClear=false
        renderer.setRenderTarget(sum);renderer.render(add,flat)
        present.material.uniforms.scale.value=1/k
        // Keep the focus preview until several rays cover the aperture.
        if(!pull?.plane||k>=Math.min(7,samples)){
          renderer.setRenderTarget(null);renderer.render(present,flat)
        }
      }finally{
        renderer.setRenderTarget(null);renderer.autoClear=auto
        camera.position.copy(eye);camera.projectionMatrix.copy(projection)
        camera.projectionMatrixInverse.copy(projection).invert();camera.updateMatrixWorld()
        lights.key.position.copy(light);renderer.shadowMap.needsUpdate=true
      }
      return k===samples
    }
  }
}
