import * as T from 'three'

// One periodic, mip-filtered sample of surface microtopography. This is a
// material lookup shared by the hands. No photo pixels go into it.
let texture
export function dermis(){
 if(texture)return texture
 const width=512,n=32
 let seed=19417
 const rng=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
 const sites=Float32Array.from({length:n*n*4},rng)
 const out=new Uint8Array(width*width*4)
 for(let y=0;y<width;y++)for(let x=0;x<width;x++){
  const i=4*(y*width+x)
  const u=x/width*n,v=y/width*n
  const a=u+.052*Math.sin(v*3.92699+Math.sin(u*1.963495))+.019*(rng()-.5)
  const b=v+.063*Math.sin(u*3.14159+Math.cos(v*1.5708))+.022*(rng()-.5)
  const U=Math.floor(a),V=Math.floor(b)
  let nearest=9,next=9,site=0,x0=0,y0=0
  for(let j=V-1;j<=V+1;j++)for(let k=U-1;k<=U+1;k++){
   const id=4*((j&31)*n+(k&31))
   const dx=k+.09+sites[id]*.82-a,dy=j+.09+sites[id+1]*.82-b
   const d=dx*dx+dy*dy
   if(d<nearest){next=nearest;nearest=d;site=id;x0=dx;y0=dy}
   else if(d<next)next=d
  }
  const relief=sites[site+2],size=sites[site+3]
  const height=Math.min(1,(Math.sqrt(next)-Math.sqrt(nearest))*(4.6+2.6*relief))
  const rim=(1-height)**2
  const d2=((x0+.19*y0)**2+.76*y0*y0)/( .005+.018*size**3)
  const follicle=size>.74?Math.exp(-d2):0
  const lip=size>.74?Math.exp(-.37*d2)-follicle:0
  const speckle=rng()-.5
  out[i]=Math.max(0,Math.min(255,180-86*nearest-(49+41*relief)*rim-105*follicle+62*lip+19*speckle))
  out[i+1]=126+64*(relief-.5)+42*speckle-43*follicle+14*lip
  out[i+2]=Math.round(255*rim)
  out[i+3]=Math.round(255*follicle)
 }
 texture=new T.DataTexture(out,width,width)
 texture.wrapS=texture.wrapT=T.RepeatWrapping
 texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter
 texture.generateMipmaps=true;texture.needsUpdate=true
 return texture
}

