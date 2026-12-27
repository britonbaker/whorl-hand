// The fitted rig shares Hand Studio's nail chart, noise, cuticle and paint
// masks. Apply the bare surface after its roughness pass and before bump
// mapping so the normal, studio lights and environment all see one finish.
const surface=`
float bare=naturalWeight*(1.-painted);
// The bed shows through the plate. Approximate the path in the refracted
// direction using the fitted thickness in mm, including the thinner bevel.
float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
float pathMM=jointFitV.z*inversesqrt(1.-(1.-facing*facing)/(ior*ior));
float visible=1.-smoothstep(.005,.025,fwidth(plate.x));
float fleck=visible*(field(track*vec2(31.,46.)+seed+vec2(.61*capillary,.49*grain))-.5);
float cloud=1.-exp(-pathMM*(.144+.048*tissue+.082*grain+.039*fleck));

// Broad variation below the surface, independent of the growth ridges.
// The moon recedes into the nail fold from thumb to little finger.
float moonSize=2.02-.41*chartV.w+.24*cos(seed);
// The fold is usually asymmetric even with an otherwise even trim.
float arc=root+u*u*(moonSize+1.68)+.32*u*sin(seed+1.1)+.24*tissue+.115*grain+.044*fleck;
float lunula=1.-smoothstep(moonSize-.47-pixel,moonSize+.46+pixel,arc);
float flush=.70*band+.54*lateral+.63*capillary+.84*tissue+.31*grain+.19*fleck+.21*groove(root-1.78,1.73);
vec3 living=mix(base,under*vec3(1.03,.87,1.),.10+.19*deep)*vec3(1.,.965,1.043);
living*=mix(.93,1.04,smoothstep(.03,.88,s/bedLength))*exp(-vec3(.071,.329,.264)*flush);
living=hemoglobin(living,bio_perfusion,0.,0.);
vec3 pearl=vec3(.79,.68,.585);
living=mix(living,pearl,lunula*(.223-.083*deep)*(1.-.142*chartV.w));

// Air under the overhang scatters more light than the attached bed.
// Fade across the real quick. Keep pigment visible through a short trim.
float gap=quick+.119*capillary+.11*grain+.072*fleck;
float blur=.146+.52*fwidth(gap)+.068*tissue;
float lifted=smoothstep(-blur,blur,gap);
float haze=(.154+.196*smoothstep(-.05,.84,gap)+.153*grain+.092*tissue+.044*fleck)*(1.-.53*lateral-.23*bottom);
vec3 plateColor=mix(living,pearl,cloud+(1.-cloud)*haze*lifted);
// A thin, uneven cuticle lets the skin show through. Dry patches should
// catch light locally without tracing a white line around the whole nail.
float nailFold=min(root,wing*.68);
float flankFade=mix(1.,1.-smoothstep(-1.32,-.02,quick),smoothstep(-.6,.6,root-wing*.68));
float filmEdge=nailFold-bio_seal*(.45+.097*grain+.085*channels+.064*specks+.06*fleck+.05*tissue);
float edgeFilter=min(.58,.72*fwidth(nailFold));
float translucent=(1.-smoothstep(-.32-edgeFilter,.22+edgeFilter,filmEdge))*flankFade;
float skinEdge=groove(filmEdge+.19,.27+edgeFilter)*flankFade;
float cuticle=clamp(max(overlap*.85,translucent*(.68+.24*fleck+.22*specks+.16*grain))+.11*lateral*(1.-lifted),0.,1.);
float veil=groove(filmEdge,.091+edgeFilter)*visible*flankFade;
float wick=groove(filmEdge-.065,.075+edgeFilter)*visible*flankFade;
float scales=bio_dry*seal*visible*(flakes-.5+.51*fleck);
plateColor=mix(plateColor,softFold*(1.+.23*scales),cuticle);
plateColor*=1.-.063*wetline-.079*bottom-.093*translucent-.081*wick;
plateColor+=vec3(.069,.061,.055)*veil*(.81+.46*fleck+.26*scales);
plateColor*=1.+.032*stripe+.022*specks*visible;
plateColor+=vec3(.086,.071,.059)*dryFlakes*(1.+.72*fleck);
diffuseColor.rgb=mix(diffuseColor.rgb,plateColor,bare);

// Break up the reflection along the growth paths. Suppress subpixel
// structure as the hand moves away from the lens.
float fibers=field(growth*vec2(78.,36.)+seed+vec2(.51*grain,.64*tissue))-.5;
float textureHeight=(.0078*channels+.0064*stripe)*(.88+.52*grain)+.0024*fibers+.00135*specks;
float heightMM=.009*tissue+visible*textureHeight+.0026*fleck+.004*rim+.007*scales-.004*wetline
  +.019*skinEdge+.004*veil-.003*wick+.005*translucent*specks;
relief=mix(relief,heightMM,bare);
float satin=.438-.214*bio_gloss+.046*tissue+.032*grain+.018*fleck+.036*visible*(channels+.67*fibers)
  +.105*translucent+.078*seal+.12*dryFlakes+.025*lateral+.05*lifted+.076*bottom;
roughnessFactor=mix(roughnessFactor,clamp(satin,.24,.65),bare);
`

export function naturalPlate(shader,weight){
  shader.uniforms.naturalWeight={value:weight}
  shader.fragmentShader='uniform float naturalWeight;\n'+shader.fragmentShader
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n'+surface)
    // Reserve the separate clearcoat lobe for polish and the cartoon look.
    .replace('#include <lights_fragment_begin>', `
      material.clearcoat*=1.-bare;
      #include <lights_fragment_begin>`)
}
