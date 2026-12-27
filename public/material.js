import {optics} from './biology.js'
import {skinUniforms,diffusionCode} from './diffusion.js'
import {dermis} from './dermis.js'
import {reliefMap} from './creases.js'
import * as T from 'three'

// Skin coordinates follow the joint frames and the fitted palm.
// The procedural microdetail is stable in bind coordinates as the model is adjusted.
const library=`
varying vec4 digitV, palmV, finishV;
varying vec4 restV,masksV;
varying vec4 chartV;
varying vec3 jointFitV;
varying float shadeV,flexV,pressureV,webV;
uniform vec3 polish;
uniform float painted;
varying vec3 pigmentation;
uniform float variation,flesh;
uniform float bio_vein,bio_perfusion,bio_covering,bio_seal,bio_dry,bio_gloss;
varying vec4 flowV,strataV;
uniform float bio_scatter,bio_grain,lensScale;
// Convert changes in superficial blood content to optical density.
// Positive displacement clears short wavelengths more than red.
vec3 hemoglobin(vec3 color,float volume,float empty,float rim){
 float melanin=1.-smoothstep(.021,.50,color.r);
 float shift=(volume-1.)*.50+rim*.36-empty*(.85-.18*melanin);
 return color*exp(-vec3(.081,.594,.506)*shift);
}
uniform float trim,handOffset;
uniform sampler2D microSurface;
uniform sampler2D creases, ductMap;
uniform float intensityFold;
float sq(float v){return v*v;}
float groove(float delta,float w){return exp(-min(32.,sq(delta/w)));}
float hash12(vec2 p){
 vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
 v+=dot(v,v.yzx+33.33);
 return fract((v.x+v.y)*v.z);
}
float field(vec2 p){
 vec2 q=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash12(q),hash12(q+vec2(1.,0.)),f.x),mix(hash12(q+vec2(0.,1.)),hash12(q+1.),f.x),f.y);
}
`
const skinCode=`
// The native charts were premultiplied by their blend weights. Recover
// the local distances before sampling to avoid duplicating the palm at webs.
vec3 D=digitV.xyz/max(.05,digitV.w);
vec3 P=palmV.xyz/max(.05,1.-digitV.w);
float id=chartV.w;
float finger=smoothstep(.5,.94,digitV.w);
float palm=smoothstep(.09,.84,palmV.w);
float inside=smoothstep(-4.,6.,-D.z);
float tip=smoothstep(100.,153.,-D.y)*finger;
float ao=clamp(shadeV,0.,1.);
float periungual=finger*smoothstep(119.,129.,-D.y)*smoothstep(6.,10.,D.z);
ao=mix(ao,sqrt(ao*.61+.39),periungual);
// Avoid a world-space texture swimming over the pad as joints move.
// Blend sampled grain, never unrelated coordinates. Interpolating UVs
// across a moving web stretches the pores into visible bands.
// Canonical tissue coordinates survive remeshing, taps and grip changes.
vec3 bindPos=restV.xyz+vec3(18.36,7.1,13.32)*handOffset;
vec3 digitRest=vec3(D.x,-D.y,D.z)*vec3(.641,.546,.641)+vec3(23.3*id,89.,0.);
float localMix=smoothstep(.81,.995,digitV.w)*smoothstep(10.,37.,-D.y);
vec2 coords=bindPos.xy+bindPos.z*vec2(.53,.38);
vec3 layers=max(strataV.xyz,vec3(.07,.33,.05));
float noise=field(coords*.19)*.55+field(coords*.68)*.3+field(coords*2.6)*.15-.5;
float fwidthMM=max(length(dFdx(vViewPosition)),length(dFdy(vViewPosition)));
float detailAmt=1.-smoothstep(.14,.65,fwidthMM);
// Use bind-space derivatives to project microstructure across sidewalls.
vec3 w=abs(cross(dFdx(bindPos),dFdy(bindPos)));
w=w*w;w=w/max(1.e-14,w.x+w.y+w.z);
float contact=clamp(strataV.w,0.,1.);
float pads=clamp(inside*finger+palm,0.,1.);
float dryness=field(coords*.12+13.7);
vec3 q=bindPos*vec3(.055,.08,.065)+noise*.018;
q+=vec3(field(coords*.62+5.),field(coords*.43-8.),field(coords*.67))*.007;
vec4 skinCells=texture2D(microSurface,q.yz)*w.x+texture2D(microSurface,q.xz)*w.y+texture2D(microSurface,q.xy)*w.z;
// Stretch the smaller network along the grain. A second orientation
// breaks the cell edges up into dry patches and branching furrows.
vec2 tissueUV=vec2(dot(bindPos,vec3(.78,-.31,.59)),dot(bindPos,vec3(.26,.88,.4)));
vec2 warp=vec2(field(tissueUV*.43),field(tissueUV*.32+7.))-.5;
vec4 fine=texture2D(microSurface,tissueUV*vec2(.094,.101)+warp*.009);
vec3 dq=digitRest*vec3(.061,.08,.065);
vec3 face=abs(cross(dFdx(digitRest),dFdy(digitRest)));
face=face*face;
face=face/max(1.e-14,face.x+face.y+face.z);
vec4 localCells=texture2D(microSurface,dq.yz)*face.x+texture2D(microSurface,dq.xz)*face.y+texture2D(microSurface,dq.xy)*face.z;
skinCells=mix(skinCells,localCells,localMix);
fine=mix(fine,texture2D(microSurface,(dq.xy+dq.z*vec2(.61,.33))*1.52),localMix);

float hydration=field(tissueUV*.163+warp*.33);
float pores=(skinCells.w*(1.10+.66*hydration)+fine.w*.47)*(1.-.83*pads)*bio_grain;
float grain=(skinCells.g-.49+.36*(fine.g-.49))*bio_grain;
float marbling=field(coords*.056+noise*.69)-.5;
float bow=-D.y-.007*D.x*D.x-(id-2.)*.055*D.x;
float offset=bow+noise*.39+.12*marbling;
float distal=offset-113.3;
float inner=smoothstep(-1.,9.,-D.z)*(1.-smoothstep(9.,15.5,abs(D.x)));
float patchiness=field(vec2(D.x*.36+id,offset*.47)+.37*noise);
// The mesh solver provides material distance and concavity for both faces.
// Vary the finish within a compressed trough, without stamping in line art.
float sheetY=jointFitV.x+.17*noise+.046*sin(.71*D.x+id);
float hollow=clamp(jointFitV.y,0.,1.);
float lining=field(vec2(D.x*.33+id,sheetY*1.56)+.51*marbling);
float mid=inner*finger*hollow*(.47+(1.18+.56*lining)*groove(sheetY,.22)+.22*noise);
float roll=0.;
// A curved fold crosses the thumb web, then splits. It can compress
// but cannot wrap around the entire digit. Its support follows the
// geodesic skin field used by the opposition solver.
float uWeb=webV-1.62+.29*D.x+.022*sq(D.x)+.51*noise+.33*marbling;
float webMask=smoothstep(-5.,7.,-D.z)*(1.-smoothstep(8.,15.,abs(D.x)));
float webFold=groove(uWeb,.44)+.34*groove(uWeb+.15,1.17);
webFold+=.56*groove(uWeb+1.8+.115*D.x,.26)*smoothstep(-9.,4.,D.x);
webFold+=.38*groove(uWeb-1.06+.165*D.x,.25)*smoothstep(-6.,6.,-D.x);
mid+=webMask*webFold*(.58+.33*lining+.24*flexV);
roll+=webMask*.6*groove(uWeb+2.06,1.13);
float joint=masksV.x,knuckle=masksV.y;
float margin=.5-masksV.z;
float fold=smoothstep(.012,.436,masksV.z)*finishV.x;
float stretch=clamp(jointFitV.z,0.,1.);
float run=field(vec2(.29*D.x+id,sheetY*1.12)+marbling*.62);
float etched=field(vec2(D.x*.33+.32*sheetY,sheetY*1.63)+.24*marbling);
float poresInFold=groove(etched-.46,.092)*detailAmt;
float strand=groove(sheetY,.11+.05*patchiness);
float sheetShade=hollow*(.14+strand*(1.11+.87*run)+.17*noise+.56*poresInFold);
float crinkle=field(vec2(.32*D.x+.12*offset,1.15*offset)+warp*.39);
sheetShade+=(.38+.47*hollow)*groove(crinkle-.39,.075)*(.27+.73*patchiness)*detailAmt;
float grainFold=field(vec2(.23*D.x+.14*offset,.65*offset+.21*D.x)+warp*.4);
sheetShade+=.43*groove(grainFold-.44,.071)*(.13+.8*run)*detailAmt;
float jointFine=knuckle*(1.27-.36*stretch)*sheetShade;
float mcpFine=joint*(.96-.29*stretch)*sheetShade;
// Palm coordinate field is shared by the posed, open and simulated takes.
vec2 mapXY=vec2(P.x,-P.y)*.57;
float jitter=(noise*.15+.082*marbling)*smoothstep(-2.,6.,mapXY.y);
float mapped=texture2D(creases,(mapXY+vec2(50.,10.)+vec2(-jitter,jitter))*.01).r;
float wristLine=finishV.z-6.+noise*.88+.62*cos(P.x*.12);
float band=.42*groove(wristLine,.51)+.32*groove(wristLine-5.+.058*P.x,.49)+.23*groove(wristLine+2.-.025*P.x,.43);
float creaseFace=smoothstep(1.,13.,-P.z);
float pad=band*groove(P.x,33.)+1.15*mapped*(.96+.45*flexV+.23*noise);
float folds=(mid*(.8+.42*flexV)+1.31*palm*creaseFace*pad+jointFine*1.23+mcpFine*1.09)*intensityFold;
// Pigment and blood supply vary on separate scales. The palm and finger
// pads transition independently from the dorsal surface, even on dark tones.
float palmar=clamp(digitV.w*inside+(1.-digitV.w)*creaseFace,0.,1.);
float phalanx=groove(bow-62.,10.)+.81*groove(bow-113.,8.);
float redness=clamp(.33*finishV.x+.5*tip+.25*finger*phalanx+.27*joint+.27*knuckle+.2*fold,0.,1.);
float perfusion=field(tissueUV*.115+warp*.73)-.5;
float vessels=field(tissueUV*.637+warp*.81)-.5;
float flush=clamp(.095+.45*redness+variation*(.51*marbling+.27*noise+.41*perfusion+.12*vessels),0.,1.);
float dark=1.-smoothstep(.05,.54,diffuseColor.r);
vec3 skin=diffuseColor.rgb*exp(pigmentation*variation);
skin*=vec3(.864,.92,.927);
skin=mix(skin,skin*vec3(1.055,1.025,1.11)+vec3(.073,.045,.035),palmar*(.66+.77*dark));
skin*=mix(vec3(1.),vec3(1.134,.756,.799),flush*flesh);
float freckles=smoothstep(.90,.996,field(coords*1.47+noise*.51))*smoothstep(.49,.73,field(coords*.178));
float capillaries=field(coords*.29+vec2(noise,marbling*.39))-.5;
float flecks=(field(coords*2.1+noise*.34)-.5)*(1.-smoothstep(.29,.87,fwidthMM));
float small=detailAmt*(fine.g-.5);
float nailWall=finishV.x*bio_dry;
float drying=(.39+.56*dryness+.22*knuckle+.22*joint+.84*nailWall)*bio_grain;
// Shallow, interrupted lines that fan away from the nail. Keep them
// in the distal frame so changing pose does not move the fine grain.
vec2 fibres=vec2(D.x*.64,-D.y*.54);
float fan=field(vec2(fibres.x*3.5+id,1.36*fibres.y)+.59*warp)-.5;
float filaments=field(vec2(fibres.x*6.3+fan*.43+.35*noise,
                           fibres.y*2.32+.069*D.x*D.x)+.63*warp);
float microLine=groove(filaments-.49,.116)*smoothstep(.12,.76,fan+.44);
float closeUp=1.-smoothstep(.052,.195,fwidthMM);
float lipGrain=(.44+.56*hydration)*microLine*nailWall*closeUp;
float scaleEdge=lipGrain+.58*nailWall*fine.b+.25*fold*grain;
float underLip=groove(margin-.027+.023*grain,.052+.47*fwidth(margin))*finishV.x*detailAmt;
float valleys=(skinCells.b+.46*fine.b)*drying;
float keratin=grain*.155+.116*small*bio_grain-.135*pores-.117*valleys;
float grainLines=(1.-smoothstep(.018,.088,abs(field(tissueUV*vec2(.76,1.74)+warp*.36)-.52)))*detailAmt;
keratin-=.024*grainLines*drying;
skin*=exp(vec3(-.073,-.12,-.172)*(layers.x-.21));
skin*=1.+.116*noise+keratin+.08*flecks-.28*variation*freckles*(1.-.95*palmar);
skin*=vec3(1.+.048*perfusion,1.-.069*perfusion,1.-.114*perfusion);
skin+=vec3(.022,.015,.01)*drying*valleys*(.77+.32*grain);
skin*=vec3(1.+.12*capillaries,1.-.087*capillaries,1.-.093*capillaries);
skin*=1.+.067*marbling+.074*(field(coords*.092)-.5);
// HS68 calibrated vein contrast. Approximate the original vessel
// profile from the exported prominence at the surface.
float veinProfile=max(0.,restV.w);
float lumen=.83;
float zc=lumen+bio_covering;
float d2=zc*zc-2.5*log(max(.0001,veinProfile));
vec3 path=vec3(3.67,1.37,.68);
vec3 vesselLoss=.59831*pow(lumen*zc/d2,.419106)*
 exp(-(1.708+3.962*skin)*(sqrt(d2)-lumen)/path);
skin*=1.-min(vec3(.61),vesselLoss*(1.56*bio_vein*variation)*smoothstep(.01,.17,veinProfile));
skin*=mix(vec3(1.),vec3(.96,.827,.803),min(1.,knuckle*.79+joint*.67)*(.73+.64*dark)*flesh);
skin*=1.-vec3(.064,.105,.106)*underLip-vec3(.011,.036,.034)*fold;
skin+=vec3(.043,.034,.025)*scaleEdge*bio_grain;
float blush=field(bindPos.xy*.38+warp*.71+bindPos.z*.15)-.5;
float punctate=field(bindPos.xy*1.53+bindPos.z*.55+.37*blush)-.5;
float vascular=finger*tip*(blush*.78+.37*punctate+.64*perfusion)*variation*flesh;
skin*=exp(-vec3(-.061,.165,.21)*vascular*(1.-.7*flowV.x));
skin+=vec3(.037,.018,.009)*roll;
float creaseInk=clamp(.294*folds+.083*finishV.y*intensityFold,0.,.81);
skin*=mix(vec3(1.),vec3(.557,.407,.345),creaseInk);
skin*=mix(vec3(.38,.204,.15),vec3(1.),pow(ao,1.47));
// Blood content is integrated in time independently from load.
// Pigment and cellular detail remain visible through the pale patch.
float clearBlood=clamp(flowV.x,0.,1.);
float returnBlood=clamp(flowV.y,0.,1.);
float pump=clamp(.76+.52*flush+.14*palmar+.08*perfusion,.54,1.18);
skin=hemoglobin(skin,1.+(bio_perfusion-1.)*pump,clearBlood*pump,returnBlood);
skin*=1.+.032*clearBlood;
// Knuckle tension stretches the grain. Contact flattens it faster
// than the color changes and recovers immediately on release.
float taut=clamp(.83*flowV.z+.31*pressureV+.44*contact,0.,1.);
float ridged=smoothstep(.17,.94,chartV.z);
float roots=mix(1.,smoothstep(.3,17.,webV),1.-step(.3,id));
float ridgeResponse=mix(.54,1.03,smoothstep(108.,133.,-D.y))*roots*ridged;
ridgeResponse*=1.-.41*groove(distal,.8);
ridgeResponse*=clamp(.82+.31*hydration+.22*noise-.19*creaseInk,.48,1.);
float relief=(.056*(skinCells.r-.57)*bio_grain+.017*grain-.017*pores+.004*flecks*bio_grain)*mix(1.,.42,ridgeResponse);
relief+=detailAmt*(.019*(fine.r-.54)*bio_grain-.009*valleys-.006*grainLines*drying)+.005*(hydration-.5);
relief-=.022*scaleEdge*bio_grain;
relief*=1.-.33*finishV.x;
relief-=.006*underLip+.007*lipGrain;
relief*=1.-.38*taut;
// Finger pads have a fine grain of their own. Keep the coarser
// network of dorsal skin out of the ridges. Warmth comes from the
// existing scattering model. A pore stays centred on the moving crest.
float padSkin=clamp(roots*ridged*closeUp,0.,1.);
float crest=texture2D(bumpMap,vBumpMapUv).r;
float capLight=smoothstep(.39,.83,crest);
float duct=texture2D(ductMap,vBumpMapUv).r*padSkin;
float sheen=smoothstep(.36,.81,hydration+.98*grain+.48*flecks)*capLight*padSkin;
float dust=smoothstep(.28,.56,fine.g-.48+.38*grain)*drying*capLight*padSkin;
float ridgeFacet=padSkin*(.46*grain+.29*(fine.g-.49));
// Ridges catch the key in patches. Tiny interrupted lines go across
// the sides of two or three crowns in the same moving pad chart.
vec2 arcs=chartV.xy*vec2(34.,41.);
float rollOff=field(arcs*.76+id+warp*.37);
float glints=padSkin*capLight*smoothstep(.35,.86,rollOff+1.35*grain+.7*flecks);
float twig=field(mat2(.61,.58,-.43,1.14)*arcs+.21*warp+.16*noise)-.5;
float track=groove(twig,.057+.35*fwidth(twig))*smoothstep(.31,.77,rollOff)*padSkin;
relief=mix(relief,.0047*grain+.0024*(fine.r-.52)+.0015*flecks-.0011*valleys,padSkin);
relief+=padSkin*(.0013*grain+.0023*flecks+.0011*(fine.b-.5))-.007*track;
skin*=1.+.29*ridgeFacet+.036*sheen+.028*glints+.068*track-.38*duct;
skin+=vec3(.029,.024,.018)*dust;
relief+=.023*noise-(.098-.04*taut)*folds-.011*fold+.043*roll;
diffuseColor.rgb=skin;
`
const nailCode=`
// The quick follows the end of the bed in the same distal frame as the
// plate. finishV.x selects its underside, .y the local detachment point.
vec2 plate=chartV.xy;
float u=plate.x*2.-1.,edge=abs(u),y=plate.y,seed=17.34*chartV.w+3.13*handOffset;
float bottom=finishV.x,span=chartV.z,s=y*span,bedLength=finishV.y*span;
// Follow each lengthwise growth path in scale-adjusted millimetres.
// Lose the finest lamellae first as the nail recedes from the camera.
vec2 track=vec2(plate.x,s/14.);
float fine=1.-smoothstep(.002,.011,fwidth(track.x));
float grain=field(track*vec2(6.3,8.2)+seed)-.5;
vec2 growth=vec2(track.x+.0015*sin(s*.23+seed+u*7.)+.003*grain,track.y);
float filament=field(growth*vec2(45.,1.6)+seed)-.5;
float stripe=.54*filament+.31*(field(growth*vec2(101.,4.1)+seed)-.5)+fine*.15*(field(growth*vec2(224.,9.)+seed)-.5);
float tissue=field(track*vec2(4.2,5.3)+seed)-.5;
float channels=field(growth*vec2(19.,3.8)+seed+filament*.13)-.5;
float specks=fine*(field(track*vec2(89.,119.)+seed)-.5);
float deep=1.-smoothstep(.03,.53,diffuseColor.r);
float lateral=smoothstep(.748,.973,edge);
float quick=s-bedLength+.111*grain+.065*channels+.036*stripe+.045*sin(9.4*u+seed);
float transition=.116+.036*tissue+.44*fwidth(quick);
float freeEdge=smoothstep(-transition,transition,quick);
float band=groove(quick+.169,.135)+.61*groove(quick+.46,.349);
// The proximal arc and the faint moon have independent widths. The
// moon can recede almost completely beneath the fold on small digits.
// Distances from the two intersections solved on this finger. The
// transparent film tapers along the sides and disappears at the tip.
float root=s-jointFitV.x-.046*grain+.017*stripe-.019*cos(seed);
float wing=jointFitV.y+.017*grain+.009*stripe;
float edgeMask=1.-smoothstep(-.68,.05,quick);
float moon=mix(1.79-.158*chartV.w,1.95,1.-step(.5,chartV.w))+.193*cos(seed);
float crescent=1.-smoothstep(moon-.62,moon+.5,root+u*u*(moon+.68)+.18*tissue+.062*channels);
float flakes=field(track*vec2(85.,74.)+seed);
float sealWidth=bio_seal*(.324+.089*channels+.055*specks+.061*stripe+.099*grain);
float lip=root-sealWidth;
float flankLip=wing-.48*sealWidth;
float pixel=min(.54,fwidth(root)*.59);
float sidePixel=min(.28,fwidth(wing)*.59);
float sideSeal=(1.-smoothstep(-.067-sidePixel,.071+sidePixel,flankLip))*edgeMask;
float seal=max(1.-smoothstep(-.114-pixel,.128+pixel,lip),sideSeal);
float film=max(groove(lip,.078+pixel),edgeMask*groove(flankLip,.046+sidePixel));
film*=(.64+.28*flakes+.17*stripe)*(1.-smoothstep(.06,.37,pixel));
float wetline=max(groove(root-.064,.121),edgeMask*groove(wing-.066,.094));
float rim=groove(root-.117,.146)+.38*groove(wing,.17)*edgeMask;
float dryFlakes=film*bio_dry*smoothstep(.17,.82,flakes+.21*channels);
vec3 under=diffuseColor.rgb;
vec3 base=mix(under*vec3(1.006,.924,1.013),vec3(.575,.217,.188),.555-.104*deep);
float capillary=field(track*vec2(11.,16.)+seed+.32*tissue)-.5;
float blood=.82*band+.61*lateral+.31*groove(root-1.73,1.9)+.51*capillary+.29*channels+.43*tissue;
vec3 bed=base*mix(vec3(.92,.87,.91),vec3(1.05,1.034,1.028),smoothstep(.21,.91,s/bedLength));
bed*=exp(-vec3(.075,.32,.291)*blood);
float bedMask=(1.-freeEdge)*(1.-.68*crescent);
float fillBed=clamp(flowV.x*(1.+.14*tissue+.084*channels),0.,1.);
bed=hemoglobin(bed,bio_perfusion,fillBed*bedMask*1.18,flowV.y*1.12);
bed+=vec3(.078,.043,.038)*flowV.x*bedMask;
bed=mix(bed,vec3(.782,.617,.56),crescent*(.4-.12*deep));
vec3 ivory=vec3(.771,.654,.492)*(1.+.072*channels+.029*specks);
vec3 tip=mix(base,ivory,.385+.114*tissue+.056*stripe-.152*bottom-.145*lateral+.103*smoothstep(.18,.98,quick));
vec3 keratin=mix(bed,tip,freeEdge);
float milky=.068+.033*stripe+.027*channels+.018*specks+.017*tissue+.077*groove(span-s-.046,.077);
keratin=mix(keratin,vec3(.94,.786,.72),milky*(1.-.41*deep));
vec3 softFold=hemoglobin(under*vec3(1.064,.971,.976),bio_perfusion,flowV.x,.57*flowV.y);
float coverage=mix(.201,.728,1.-smoothstep(-.03,sealWidth,root));
float overlap=max(coverage*seal,.73*sideSeal);
keratin=mix(keratin,softFold*(1.+.091*tissue+.047*specks),overlap);
keratin*=1.-.061*wetline-.031*lateral*(1.-freeEdge)-.094*bottom;
keratin+=vec3(.044,.031,.018)*dryFlakes+vec3(.067,.053,.04)*film*(1.-.59*deep);
float coating=painted*smoothstep(.024,.155+pixel,lip)*smoothstep(.004,.102+sidePixel,flankLip)*(1.-bottom);
diffuseColor.rgb=mix(keratin,polish,coating);
float relief=(.011*stripe+.016*tissue+.012*channels+.0026*specks)*(1.-coating*.72)+.009*rim+.005*dryFlakes-.008*wetline-.002*film+.003*freeEdge;

`
export function makeMaterial(height,isNail=false,shared=null){
 const m=new T.MeshPhysicalMaterial({color:0xd39876,roughness:isNail?.32:.53,bumpMap:height,bumpScale:.041,
   ior:isNail?1.48:1.39,clearcoat:isNail?.17:0,clearcoatRoughness:.29})
 if(!isNail)m.userData.scatter=shared?.userData.scatter||skinUniforms()
 const tint=new T.Color()
 m.userData.tint=tint
 const amount={value:0}
 m.userData.biology=shared?.userData.biology||optics()
 m.userData.variation=shared?.userData.variation||{value:1}
 // 1 for human skin, 0 for skin without red blood under it.
 m.userData.flesh=shared?.userData.flesh||{value:1}
 m.userData.trim={value:0}
 m.userData.amount=amount
 m.userData.foldDepth={value:1}
 m.userData.handOffset=shared?.userData.handOffset||{value:0}
 m.userData.creases={value:null}
 if(shared){
  m.userData.creases=shared.userData.creases
  m.userData.foldDepth=shared.userData.foldDepth
 }else if(!isNail){
  const map=new T.DataTexture(new Uint8Array(512*512),512,512,T.RedFormat)
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  m.userData.creases.value=map
  m.addEventListener('dispose',()=>map.dispose())
 }
 m.customProgramCacheKey=()=>isNail?'plate136b':'skin108'
 m.onBeforeCompile=s=>{
  if(!isNail){s.uniforms.microSurface={value:dermis()};s.uniforms.ductMap={value:height.openings};Object.assign(s.uniforms,m.userData.scatter)}
  Object.assign(s.uniforms,m.userData.biology)
  s.uniforms.handOffset=m.userData.handOffset
  s.uniforms.creases=m.userData.creases
  s.uniforms.intensityFold=m.userData.foldDepth
  s.uniforms.polish={value:tint}
  s.uniforms.painted=amount
  s.uniforms.trim=m.userData.trim
  s.uniforms.variation=m.userData.variation
  s.uniforms.flesh=m.userData.flesh
  s.vertexShader=`varying vec3 pigmentation; attribute vec3 pigment; attribute vec4 flow,strata; varying vec4 flowV,strataV; attribute vec4 digit, palm, finish, skinRestUV, skinMasks;
   varying vec4 restV,masksV;
   uniform float handOffset;
   attribute vec4 chart; attribute vec3 jointFit;
   attribute float flexion,load,web;
   varying vec4 digitV,palmV,finishV;
   varying vec4 chartV;
varying vec3 jointFitV;
   varying float shadeV,flexV,pressureV,webV;
  `+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   float tile=clamp(chart.w,0.,4.);
   vBumpMapUv=(vec2(mod(tile,3.),floor(tile/3.))+uv)*vec2(1./3.,.5);
   digitV=digit;palmV=palm;chartV=chart;jointFitV=jointFit;finishV=finish;shadeV=.972;strataV=strata;flexV=flexion;
   flowV=flow;pigmentation=pigment;restV=skinRestUV;masksV=skinMasks;pressureV=load;webV=web;
  `)
  const bump=T.ShaderChunk.bumpmap_pars_fragment.replace('normalize( dFdx( surf_pos.xyz ) )','dFdx( surf_pos.xyz )')
   .replace('normalize( dFdy( surf_pos.xyz ) )','dFdy( surf_pos.xyz )')
  let lights=T.ShaderChunk.lights_physical_pars_fragment
  if(!isNail)lights=lights.replace('vec3 irradiance = dotNL * directLight.color;',`
    // Broad red diffusion across the terminator, finer specular detail
    // from the surface height field, plus a warm transmitted lobe at thin edges.
    float raw=dot(normalize(vNormal),directLight.direction);
    float lit=max(0.,mix(raw,dot(geometryNormal,directLight.direction),.67));
    vec3 scattered=clamp((raw+vec3(.49,.216,.121))/vec3(1.49,1.216,1.121),0.,1.);
    float column=dot(strataV.xyz,vec3(1.5,1.,.54));
    float thin=exp(-.34*column)*(.56+1.18*smoothstep(65.,147.,-digitV.y));
    float trans=lensScale>0.?0.:pow(max(dot(-directLight.direction,geometryViewDir),0.),3.)*thin;
    float grazing=pow(1.-max(0.,dot(normalize(vNormal),geometryViewDir)),2.);
    vec3 irradiance=(mix(vec3(lit),scattered,bio_scatter*vec3(.48,.27,.175))
      +bio_scatter*trans*vec3(.67,.133,.043)*(.26+grazing))*directLight.color;
  `)
  s.fragmentShader=library+s.fragmentShader
   .replace('#include <lights_physical_pars_fragment>',isNail?lights:lights+diffusionCode)
   .replace('#include <aomap_fragment>',isNail?'#include <aomap_fragment>':`#include <aomap_fragment>
     reflectedLight.directDiffuse=diffuseSkin(reflectedLight.directDiffuse,diffuseColor.rgb,creaseInk,dark);
     vec3 absorb=enclosure*vec3(.64,.86,.93);
     reflectedLight.indirectDiffuse*=1.-absorb;
     reflectedLight.directDiffuse*=1.-.44*absorb;
     reflectedLight.indirectSpecular*=1.-enclosure;
     reflectedLight.directSpecular*=1.-.61*enclosure;
   `)
   .replace('#include <color_fragment>',isNail?nailCode:skinCode)
   .replace('#include <roughnessmap_fragment>',isNail?`#include <roughnessmap_fragment>
      roughnessFactor=clamp(.439-.281*bio_gloss+.076*tissue+.187*dryFlakes+.088*stripe+.025*specks+.186*seal+.051*lateral+.057*freeEdge-.146*coating+.098*bottom,.143,.61);
   `:`#include <roughnessmap_fragment>
      roughnessFactor=clamp(.553+.094*noise+.111*grain+.032*palmar-.031*joint-.019*knuckle-.028*tip+.075*creaseInk+.072*(.5-hydration)-.047*taut+.08*valleys-.043*hydration+.094*scaleEdge+.062*nailWall+.066*ridgeResponse*(.5-crest)+.058*pores-.071*padSkin-.077*sheen-.093*glints+.12*duct-.24*ridgeFacet+.052*track,.245,.71);
   `)
   .replace('#include <clearcoat_normal_fragment_maps>',isNail?`
     #include <clearcoat_normal_fragment_maps>
     clearcoatNormal=normalize(mix(clearcoatNormal,normal,.69-.45*coating));
   `:'#include <clearcoat_normal_fragment_maps>')
   .replace('#include <lights_physical_fragment>',isNail?`#include <lights_physical_fragment>
     material.clearcoat=(.11+.289*bio_gloss+.51*coating)*(1.-.97*seal)*(1.-.82*bottom);
     material.clearcoatRoughness=max(.109,roughnessFactor-.074);
   `:'#include <lights_physical_fragment>')
   .replace('#include <bumpmap_pars_fragment>',bump)
   // A bent shading normal can point away from the eye at the
   // silhouette. Keep the direct highlight finite, also in HDR views.
   .replace('#include <lights_fragment_begin>',`
     vec3 skinEye=normalize(vViewPosition);
     float skinFacing=dot(skinEye,normal);
     if(skinFacing<.08)normal=normalize(normal+(.08-skinFacing)*skinEye);
     #include <lights_fragment_begin>
   `)
   .replace('#include <aomap_fragment>',`
     reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(.85+6.*smoothstep(.08,.28,skinFacing)));
     #include <aomap_fragment>
   `)
   .replace('#include <normal_fragment_maps>',`
      vec2 h=vec2(dFdx(relief),dFdy(relief));
      ${isNail?'':`
      // Differentiate across a full texel near the lens so the
      // highlight does not repeat the bilinear grid. At a distance
      // follow the filtered footprint of the pixel.
      vec2 dim=vec2(textureSize(bumpMap,0));
      vec2 dx=dFdx(vBumpMapUv),dy=dFdy(vBumpMapUv);
      vec2 span=max(vec2(1.),.5*dim*(abs(dx)+abs(dy)));
      vec2 U=vec2(span.x/dim.x,0.),V=vec2(0.,span.y/dim.y);
      vec2 slope=vec2(texture2D(bumpMap,vBumpMapUv+U).r-texture2D(bumpMap,vBumpMapUv-U).r,
                      texture2D(bumpMap,vBumpMapUv+V).r-texture2D(bumpMap,vBumpMapUv-V).r)*.5*dim/span;
      float strength=bumpScale*ridgeResponse*(1.10-.54*pressureV)*(1.+.24*noise-.12*capLight-.28*track+.19*(rollOff-.5)*padSkin);
      h+=strength*vec2(dot(slope,dx),dot(slope,dy));`}
      // Bound the apparent normal tilt at chart and UV discontinuities.
      vec2 maxSlope=.69*vec2(length(dFdx(vViewPosition)),length(dFdy(vViewPosition)));
      h=clamp(h,-maxSlope,maxSlope);
      vec3 nFine=perturbNormalArb(-vViewPosition,normal,h,faceDirection);
      float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      normal=normalize(mix(normal,nFine,smoothstep(.03,.32,nv)*smoothstep(.34,.88,dot(normal,nFine))));
   `)
 }
 return m
}
export function setCreases(skin,profile){
 const params=skin.userData
 params.foldDepth.value=profile.foldDepth??1
 const key=JSON.stringify([params.handOffset.value,profile.scanShape,profile.width,profile.palm,profile.digits[0],profile.size,profile.wrist,profile.depth,profile.lines,profile.traceMix])
 if(params.mapKey===key)return
 const map=params.creases.value
 map.image.data=reliefMap(profile,512,params.handOffset.value)
 map.needsUpdate=true;params.mapKey=key
}
