import {solid,ramp} from './volume.js'

// The metacarpals and their pads form a single sliding mass. Evaluating
// overlapping end spheres directly leaves a transverse bead at every
// control station. Use the bones as controls of a cubic implicit surface.
// Keep the digits, nail beds and the device field outside this filter.
export function palmField(parts,scale,passes=3,relief=null,wait=false){
 const source=solid(parts.slice()),bounds=source.box.clone().expandByScalar(5*scale)
 const h=5.1*scale,min=bounds.min
 const x0=min.x-4*h,y0=min.y-4*h,z0=min.z-4*h
 const nx=6+Math.ceil((bounds.max.x-x0)/h),ny=6+Math.ceil((bounds.max.y-y0)/h),nz=6+Math.ceil((bounds.max.z-z0)/h)
 const slice=nx*ny,N=nz*slice
 let grid=null
 // A caller that only wants the joints, such as the photo fit, never samples
 // the palm. With wait, the grid is filled the first time someone does.
 function fill(){
 grid=new Float32Array(N)
 for(let k=0,p=0;k<nz;k++)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++,p++)
  grid[p]=source.distance(x0+i*h,y0+j*h,z0+k*h)
 let scratch=grid.slice()
 // Each pass moves a curved wall inward by about .45 mm. The offset at the
 // end puts it back, so more smoothing removes ripples and not volume.
 for(let pass=0;pass<passes;pass++)for(const step of [1,nx,slice]){
  for(let i=step;i<N-step;i++)scratch[i]=.22*(grid[i-step]+grid[i+step])+.56*grid[i]
  const a=scratch;scratch=grid;grid=a
 }
 }
 if(!wait)fill()
 // Neighbouring sample windows use identical cubic B-spline weights.
 const w=new Float64Array(12)
 function weights(at,t){
  const a=1-t
  w[at]=a*a*a/6;w[at+1]=(4-6*t*t+3*t*t*t)/6
  w[at+2]=(4-6*a*a+3*a*a*a)/6;w[at+3]=t*t*t/6
 }
 function distance(x,y,z){
  const u=(x-x0)/h,v=(y-y0)/h,r=(z-z0)/h
  if(u<1||v<1||r<1||u>=nx-2||v>=ny-2||r>=nz-2)return Math.max(12*scale,
    min.x-x,min.y-y,min.z-z,x-bounds.max.x,y-bounds.max.y,z-bounds.max.z)
  if(!grid)fill()
  const a=u|0,b=v|0,c=r|0
  weights(0,u-a);weights(4,v-b);weights(8,r-c)
  let f=0
  for(let k=0;k<4;k++){
   let t=0,p=(c+k-1)*slice+(b-1)*nx+a-1
   for(let j=0;j<4;j++,p+=nx)t+=w[4+j]*(grid[p]*w[0]+grid[p+1]*w[1]+grid[p+2]*w[2]+grid[p+3]*w[3])
   f+=t*w[8+k]
  }
  f-=(.01+.45*passes)*scale
  // The relief fades out above the palm. Cut off there, it left a step in the
  // field that showed as soon as something raised the palm to it.
  return relief&&f<12*scale&&f>-9*scale?f-relief(x,y,z)*(1-ramp(6,12,f/scale)):f
 }
 // The live hand samples the grid elsewhere and only needs its layout.
 const spec=()=>({x0,y0,z0,h,nx,ny,nz,scale,passes,bounds,parts:source.parts})
 return {bounds,distance,join:7.3*scale,spec}
}

