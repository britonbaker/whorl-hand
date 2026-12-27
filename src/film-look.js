// One source of truth for the Studio package and launch cut. No meshes or photos.
// All geometric controls still belong to the hand's SDF profile.
export const filmLook={
  "id": "studio-v1",
  "color": "#a2694c",
  "print": "W-0032",
  "pitch": 1.04,
  "base": "standard",
  "blend": -1,
  "age": 0,
  "side": "right",
  "view": "hand",
  "pose": "open",
  "lighting": "ink",
  "spacing": 1,
  "coreDensity": 1.15,
  "shape": {
    "palmWidth": 0.89,
    "foldDepth": 0.81
  },
  "shine": 0.272,
  "glow": 0.539,
  "redness": 0.587,
  "ridges": {
    "ridgeSpacing": 1,
    "flow": {
      "coreDensity": 1.15
    },
    "height": 0.81,
    "scatter": 0.9,
    "thickness": 0.64
  },
  "creases": {
    "joints": false,
    "depth": 0.22,
    "carvedDepth": 0.68
  },
  "tone": {
    "blood": 1.5,
    "creases": 0.92
  },
  "material": {
    "map": {
      "depth": 0.251,
      "fine": 1.29,
      "seed": 32
    },
    "height": 0.74,
    "k": [
      -0.51,
      0.36,
      0.225
    ],
    "power": 2.42,
    "fill": 0.47,
    "rim": 1.5,
    "room": 0.32,
    "keyTone": "#fff7ee",
    "v": 0.94,
    "major": 1.31,
    "micro": 3.97,
    "cleft": 1.11,
    "swell": 3.16,
    "hair": 1.45,
    "knee": 0.079,
    "variation": 0.074,
    "occlusion": [0.29, 0.24, 0.149],
    "tissue": 0.86,
    "span": 84,
    "roughness": 0.57,
    "specular": 0.806
  }
}

export const filming=o=>!!o?.studio&&!o.cartoon

export function studioSkin(base){
 const {shine,redness,glow}=filmLook
 return {...base,shine:Math.max(0,base.shine+shine-.5),glow:base.glow+glow-.51,redness:base.redness+redness-.56}
}
export function studioOptions(base,foldDepth=filmLook.shape.foldDepth){
 const palmDepth=filmLook.material.map.depth*Math.min(1.9,Math.max(0,foldDepth/filmLook.shape.foldDepth))
 return {...base,style:'studio',print:base.print??filmLook.print,tone:{...filmLook.tone},skin:studioSkin(base.skin),
  // The SDF explicitly omits its palm lines for this finish. Do not let
  // automatic detection mistake a pronounced joint or tendon for a carved palm.
  ridges:{...filmLook.ridges,...base.ridges},creases:{...base.creases,palmDepth,carved:false,depth:base.creases.depth+filmLook.creases.depth-.19}}
}

export function filmSettings(blendShape,shapes){
 const f=filmLook
 return {
  look:f.base,blend:f.blend,age:f.age,skinEdits:{},adjusted:[],
  shape:blendShape(shapes[f.base],f.blend,f.age),side:f.side,tone:'copper',
  studio:true,cartoon:false,plain:false,drawn:false,coreDensity:f.coreDensity,spacing:f.spacing,rings:12,
  view:f.view,pose:f.pose,lighting:f.lighting
 }
}
