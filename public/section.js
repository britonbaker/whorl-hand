import {depths,compress} from './strata.js'
import {Vector3} from 'three'
import {boneDistance} from './bone-field.js'
import {nailField} from './plate.js'

// Read the generating field directly, including the plate, before surface
// crease relief. The panel has its own grid and never draws from triangles.
let scheduled
export function section(hand){
 const panel=document.getElementById('fieldControls')
 if(!hand||!panel?.open||!hand.visible)return
 cancelAnimationFrame(scheduled)
 scheduled=requestAnimationFrame(()=>{
  const field=hand.userData.handField
  if(!field||!panel.open)return
  const {model,chains,digits,cross,up,wrist,scale}=field
  const cut=document.querySelector('#cuts [aria-pressed=true]').value
  const digit=document.getElementById('padDigit').selectedIndex
  const middle=digits[cut==='tip'?digit:2],canvas=document.getElementById('fieldCut')
  const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  let center,H,V,width
  if(cut==='tip'){
   center=middle.base.clone().lerp(middle.end,.83)
   H=middle.lateral;V=middle.top;width=41
  }else{
   center=middle.nodes[0].clone()
   if(cut==='palm')center.lerp(wrist,.55)
   H=cross;V=up.clone().negate();width=128
  }
  const step=scale*width/w,p=new Vector3(),pixels=g.createImageData(w,h)
  const tip=cut==='tip',pressure=tip?Number(document.getElementById('testLoad').value):0
  const a=field.profile.anatomy,pressed=new Float32Array(4)
  const limits=new Float32Array(w)
  let plane=h
  const scan=(x,y)=>p.copy(center).addScaledVector(H,(x-w/2)*step*field.flip).addScaledVector(V,(h/2-y)*step)
  if(tip){
   let edge=0
   for(let x=0;x<w;x++){
    if(Math.abs(x-w/2)*step>10*middle.R)continue
    for(let y=h;y>=h/2;y--){
     scan(x,y)
     if(model.distance(p.x,p.y,p.z)<0){limits[x]=y;edge=Math.max(y,edge);break}
    }
   }
   plane=edge-pressure/step
   const at=limits[w/2]
   scan(w/2,at)
   const rest=depths(a,1,boneDistance(chains[digit],p),1,scale)
   compress(rest,0,Math.max(0,(at-plane)*step),a.tension,pressed)
   document.getElementById('testDepth').textContent=pressure.toFixed(2)+' mm'
   document.getElementById('layerDepth').textContent='At centre · Epidermis '+pressed[0].toFixed(2)+' mm · Dermis '+pressed[1].toFixed(2)+' mm · Fat '+pressed[2].toFixed(2)+' mm'
  }
  const colors=[[24,27,32],[186,112,84],[250,205,160],[179,241,234],[255,235,207],[215,137,107],[225,174,103]]
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   scan(x,y)
   const d=model.distanceWithNails(p.x,p.y,p.z)
   let c=0
   if(d<=0){
    const inside=Math.max(0,Math.min(1,(y/h-.38)*5))
    let gap=Infinity
    for(const chain of chains)gap=Math.min(gap,boneDistance(chain,p))
    const rest=depths(a,inside,Math.min((5+4*inside)*scale,gap-d),tip?inside:0,scale)
    const press=pressure&&y>h/2?Math.max(0,(limits[x]-plane)*step):0
    compress(rest,0,press,a.tension,pressed)
    const t=-d-press
    c=gap<0?3:y>plane?0:t<pressed[0]?2:t<pressed[0]+pressed[1]?5:t<pressed[0]+pressed[1]+pressed[2]?6:1
    if(cut==='tip'&&nailField(middle,p.x,p.y,p.z)<=0)c=4
   }
   const k=4*(w*y+x)
   pixels.data.set(colors[c],k);pixels.data[k+3]=255
  }
  g.putImageData(pixels,0,0)
  document.getElementById('padStudy').hidden=!tip
  if(tip){
   if(pressure){g.fillStyle='#a8d1dd';g.fillRect(60,plane+1,w-120,2)}
   const print=hand.userData.ridges?.[digit],atlas=hand.material[0].bumpMap.image
   if(print){
    document.getElementById('printInfo').textContent='Synthetic '+print.family+' · '+print.median.toFixed(3)+' mm median pitch'
    const img=document.getElementById('printChart'),ctx=img.getContext('2d'),tile=ctx.createImageData(img.width,img.height)
    for(let y=0;y<img.height;y++)for(let x=0;x<img.width;x++){
     const scale=atlas.width/1680
     const row=(Math.floor(digit/3)*640+478-y)*scale,col=(digit%3*560+70+x)*scale
     const m=atlas.data[row*atlas.width+col]/255,t=4*(x+y*img.width)
     tile.data[t]=32+204*m;tile.data[t+1]=31+162*m;tile.data[t+2]=34+135*m;tile.data[t+3]=255
    }
    ctx.putImageData(tile,0,0)
   }
  }
  const length=cut==='tip'?5:20
  g.fillStyle='#eef3f6';g.fillRect(12,h-10,length/step,1.5)
  g.font='16px system-ui';g.fillText(length+' mm',12,h-15)
 })
}
