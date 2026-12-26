// Union of rounded, tapered rigid links. Distance to one link minimizes
// |point - (a + t * axis)| - radius(t) on [0,length]. Evaluate the
// stationary point analytically and clamp it to the endpoint spheres.
export function boneDistance(chain,v,out){
 const {nodes,radii,lengths}=chain
 let best=Infinity
 for(let k=0;k<lengths.length;k++){
  const a=nodes[k],b=nodes[k+1],len=lengths[k]
  const x=v.x-a.x,y=v.y-a.y,z=v.z-a.z
  const u=(b.x-a.x)/len,w=(b.y-a.y)/len,h=(b.z-a.z)/len
  const t=x*u+y*w+z*h
  const slope=(radii[k+1]-radii[k])/len
  const rho=Math.sqrt(Math.max(0,x*x+y*y+z*z-t*t))
  const s=Math.min(len,Math.max(0,t+rho*slope/Math.sqrt(1-slope*slope)))
  const dx=x-u*s,dy=y-w*s,dz=z-h*s
  const r=Math.sqrt(dx*dx+dy*dy+dz*dz)
  const distance=r-radii[k]-s*slope
  if(distance<best){
   best=distance
   if(out)out.set(dx,dy,dz).divideScalar(r||1)
  }
 }
 return best
}

