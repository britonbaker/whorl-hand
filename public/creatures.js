// Three original starting shapes for hands that are not human. The studio
// page offers them as buttons and the bake reads the same numbers.
const four=v=>[v,v,v,v]
export const creatures={
 Green:{skin:'#7f9f4c',nail:'#e9dfc4',profile:{size:165,width:1,palm:1.05,depth:1,wrist:.85,foldDepth:0,digits:[1.05,...four(1.2)],girth:[1.05,...four(1.17)],trim:0,anatomy:{stylize:1,forearm:.81},
  creature:{fingers:3,spread:1,taper:.05,tip:'claw',claw:{length:1.35,width:.56,thickness:.37,curve:1.05,blunt:.7}}}},
 Furry:{skin:'#6b4a33',nail:'#8c755b',profile:{size:205,width:1.3,palm:1.15,depth:1.3,wrist:1.5,foldDepth:0,digits:[1.25,...four(1.08)],girth:[1.5,...four(1.72)],trim:0,anatomy:{stylize:1,forearm:1.22},
  creature:{fingers:3,spread:1,taper:.12,tip:'claw',claw:{length:1.6,width:.65,thickness:.45,curve:1.2,blunt:.45}}}},
 Scaly:{skin:'#4f8a86',nail:'natural',profile:{size:195,width:.76,palm:.9,depth:.85,wrist:.66,foldDepth:0,digits:[1.7,...four(2.1)],girth:[.62,...four(.6)],trim:0,anatomy:{stylize:1,forearm:.81},
  creature:{fingers:3,spread:1.2,splay:[.1,0,0,0,0],taper:.05,bulb:1,tip:'none'}}}
}
