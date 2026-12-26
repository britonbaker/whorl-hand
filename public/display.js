import * as T from 'three'

// Original sample artwork behind the lock screen. Replace either frame locally.
export function secondScreen(){
 const cv=document.createElement('canvas')
 cv.width=1080;cv.height=2340
 const g=cv.getContext('2d')
 function text(str,x,y,px,weight=500,color='white'){
  g.font=weight+' '+px+'px "Segoe UI",sans-serif'
  g.fillStyle=color;g.fillText(str,x,y)
 }
 const bg=g.createLinearGradient(0,0,0,2340)
 bg.addColorStop(0,'#151e39');bg.addColorStop(.46,'#111b34');bg.addColorStop(1,'#070b19')
 g.fillStyle=bg;g.fillRect(0,0,1080,2340)
 text('9:41',100,116,41,600)
 g.textAlign='center'
 text('Breathe',540,407,90,550)
 text('5 minutes',540,493,44,400,'#abbcd7')
 g.save();g.translate(540,1110)
 const glow=g.createRadialGradient(0,0,10,0,0,560)
 glow.addColorStop(0,'#caf7ff');glow.addColorStop(.18,'#8ac6ff');glow.addColorStop(.48,'#2a67ef');glow.addColorStop(.82,'#111d6a66');glow.addColorStop(1,'#0f1a3300')
 g.fillStyle=glow;g.fillRect(-550,-580,1100,1160)
 g.globalCompositeOperation='lighter';g.lineWidth=2
 for(let i=0;i<162;i++){
  g.rotate(.06)
  g.strokeStyle='rgba(76,177,255,'+(.11+.06*Math.cos(i*.08))+')'
  g.beginPath();g.ellipse(32,12,338+76*Math.cos(i*.042),165+55*Math.sin(i*.17),i*.026,0,Math.PI*2);g.stroke()
 }
 g.restore()
 g.fillStyle='#eff6ff';g.beginPath();g.roundRect(245,1846,590,150,75);g.fill()
 text('Begin',540,1940,56,600,'#141f37')
 g.beginPath();g.roundRect(361,2297,358,13,8);g.fillStyle='#f1f5ff';g.fill()
 return cv
}
export function attachDisplay(material,texture,after,aspect,contain){
 const src=after?.image
 const ratio=src?src.width/src.height/aspect:1
 const scale=new T.Vector2(contain?Math.max(1,1/ratio):Math.min(1,1/ratio),contain?Math.max(1,ratio):Math.min(1,ratio))
 const u={transition:{value:0},swiping:{value:false},touchUV:{value:new T.Vector2(.5,.5)},
  reflectedHands:{value:null},hasReflection:{value:false},
  screenAspect:{value:aspect},secondTex:{value:after||texture},secondScale:{value:scale},
  primaryScale:{value:texture.repeat},hasNext:{value:!!after},pulse:{value:-1}}
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,u)
  shader.vertexShader='varying vec4 panelClip; varying vec3 panelPoint, panelNormal;\n'+shader.vertexShader
   .replace('#include <project_vertex>',`#include <project_vertex>
    panelClip=gl_Position;
    panelPoint=(modelMatrix*vec4(transformed,1.)).xyz;
    panelNormal=normalize(modelMatrix[2].xyz);`)
  shader.fragmentShader=`
   varying vec4 panelClip;
   varying vec3 panelPoint, panelNormal;
   uniform bool hasReflection;
   uniform sampler2D reflectedHands;
   uniform float transition,screenAspect,pulse;
   uniform vec2 touchUV,primaryScale,secondScale;
   uniform bool swiping,hasNext;
   uniform sampler2D secondTex;
   vec3 maskScreen(vec3 c,vec2 coord){
    if(any(lessThan(coord,vec2(0.)))||any(greaterThan(coord,vec2(1.))))return vec3(.001);
    return c;
   }
  `+shader.fragmentShader.replace('#include <map_fragment>',`
   vec2 st=(vMapUv-.5)/primaryScale+.5;
   vec2 uvA=vMapUv;
   vec2 uvB=(st-.5)*secondScale+.5;
   float radius=length((st-touchUV)*vec2(screenAspect,1.));
   float reveal=0.;
   if(hasNext&&transition>.0001){
    if(swiping){
     uvA.y-=transition*primaryScale.y;
     uvB.y+=(1.-transition)*secondScale.y;
     reveal=1.-smoothstep(transition-.0007,transition+.0007,st.y);
    }else{
     reveal=1.-smoothstep(transition*1.2-.05,transition*1.2,radius);
    }
   }
   vec4 colorA=texture2D(map,uvA);
   #ifdef DECODE_VIDEO_TEXTURE
    colorA=sRGBTransferEOTF(colorA);
   #endif
   diffuseColor.rgb=maskScreen(colorA.rgb*colorA.a,uvA);
   if(reveal>0.){
    vec4 colorB=texture2D(secondTex,uvB);
    diffuseColor.rgb=mix(diffuseColor.rgb,maskScreen(colorB.rgb*colorB.a,uvB),reveal);
   }
   if(pulse>=0.&&pulse<1.){
    float r=radius-pulse*.128;
    diffuseColor.rgb+=vec3(.12,.21,.34)*(1.-pulse)*exp(-r*r*16000.);
   }
   if(hasReflection){
    vec2 uv=vec2(-.5,.5)*panelClip.xy/panelClip.w+.5;
    float facing=clamp(dot(normalize(cameraPosition-panelPoint),panelNormal),0.,1.);
    float fresnel=.036+.4*pow(1.-facing,4.);
    vec3 reflection=textureLod(reflectedHands,uv,1.52).rgb;
    diffuseColor.rgb+=reflection*fresnel;
   }
  `)
 }
 material.userData.mirror=tex=>{u.reflectedHands.value=tex;u.hasReflection.value=!!tex}
 return (t=0,swipe=false,x=0,y=0,pulse=-1)=>{
  u.transition.value=t;u.swiping.value=swipe;u.touchUV.value.set(x+.5,y+.5);u.pulse.value=pulse
 }
}

