// 原画から透過ドットを再作成するためのオフライン用スクリプト。
// リポジトリ直下で node art/source/_prototypes/2026-12-15-character-ui2/pixelize.mjs tmp/ui2-export
// 指定先は新規のフォルダー。既存の出力・原画やゲームの配布先には書き込まない。
import fs from 'node:fs'
import path from 'node:path'
import { readPng, writePng } from '../../../../tools/art-pipeline/png.mjs'

// 原画の透明部分を除いて縮小する。形状は元のアルファから取得する。
function downsample({w,h,out},width,height,options={}) {
 const {cutoff=91, sharpen=.56, lift=1.03, edge=1}=options
 let l=w,r=-1,t=h,b=-1
 for(let y=0;y<h;y++)for(let x=0,j=4*w*y+3;x<w;x++,j+=4)if(out[j]>86) {
   if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y
 }
 if(r<l||b<t)throw Error('Empty source')
 const pad=edge*2<Math.min(width,height)?edge:0
 const rw=r+1-l,rh=b+1-t,nx=width-pad*2,ny=height-pad*2
 let vx=nx,vy=ny
 if(options.contain){const ratio=Math.min(nx/rw,ny/rh);vx=Math.round(rw*ratio);vy=Math.round(rh*ratio)}
 const ox=Math.floor((width-vx)/2),oy=Math.floor((height-vy)/2)
 const data=new Uint8ClampedArray(width*height*4)
 for(let y=0;y<vy;y++)for(let x=0;x<vx;x++){
  const x0=l+x*rw/vx,x1=l+(x+1)*rw/vx,y0=t+y*rh/vy,y1=t+(y+1)*rh/vy
  let a=0,red=0,green=0,blue=0,high=0
  for(let j=Math.floor(y0);j<y1;j++){
    const dy=Math.min(j+1,y1)-Math.max(j,y0)
    for(let i=Math.floor(x0);i<x1;i++){
     const k=4*(j*w+i),weight=dy*(Math.min(i+1,x1)-Math.max(i,x0))*out[k+3]
     if(!weight)continue
     red+=out[k]*weight;green+=out[k+1]*weight;blue+=out[k+2]*weight;a+=weight
     if(out[k]+out[k+1]+out[k+2]>590)high+=weight
    }
  }
  const q=4*((y+oy)*width+x+ox)
  if(a<cutoff*(x1-x0)*(y1-y0))continue
  const highlight=1+.44*Math.min(.55,high/a)
  data[q]=red/a*lift*highlight;data[q+1]=green/a*lift*highlight;data[q+2]=blue/a*lift*highlight;data[q+3]=255
 }
 const orig=data.slice()
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const j=4*(y*width+x)
  if(!orig[j+3])continue
  const neighbors=[j-width*4,j+width*4,x>0?j-4:-5,x+1<width?j+4:-5].filter(k=>orig[k+3])
  if(neighbors.length===0){data.fill(0,j,j+4);continue}
  const avg=(orig[j]+orig[j+1]+orig[j+2])/3
  for(let c=0;c<3;c++){
   let v=orig[j+c],contrast=v-neighbors.reduce((s,k)=>s+orig[k+c],0)/neighbors.length
   data[j+c]=v+Math.max(-27,Math.min(48,contrast*sharpen))+.08*(v-avg)
  }
 }
 return {width,height,data,crop:[l,t,rw,rh]}
}
// 同じ人物の全パーツで統一したパレット。全員が共有する地金の色を先頭に置く。
const metals=['100c15','24161a','513024','875132','ba7948','e2a862','ffdc98','fff2c7','fffaff','191922','383241','685767','ac97a1','c7c9d6','f1e9dd'].map(s=>[0,2,4].map(i=>parseInt(s.slice(i,i+2),16)))
function nearest(a,p) {
 let best=1e12,k=0
 for(let i=0;i<p.length;i++){
  let c=p[i],r=c[0]-a[0],g=c[1]-a[1],b=c[2]-a[2],d=r*r*3+g*g*4+b*b*2
  if(d<best){best=d;k=i}
 }
 return k
}
function paletteFor(images,limit=127){
 let samples=[]
 for(let {data} of images){
  let n=0
  for(let i=0;i<data.length;i+=4)if(data[i+3])n++
  for(let i=0;i<data.length;i+=4)if(data[i+3]){
   const [r,g,b]=data.subarray(i,i+3)
   samples.push([r,g,b,(1+2*(Math.max(r,g,b)-Math.min(r,g,b))/255)/Math.sqrt(n)])
  }
 }
 function measure(items){
   let avg=[0,0,0],vr=[0,0,0],weight=0
   for(let p of items){weight+=p[3];for(let c=0;c<3;c++)avg[c]+=p[c]*p[3]}
   for(let c=0;c<3;c++)avg[c]/=weight
   for(let p of items)for(let c=0;c<3;c++)vr[c]+=(p[c]-avg[c])**2*p[3]
   vr[1]*=1.18
   return {items,avg,variance:vr.reduce((s,q)=>s+q,0),axis:vr.indexOf(Math.max(...vr)),weight}
 }
 let buckets=[measure(samples)]
 while(buckets.length<limit-metals.length){
  buckets.sort((a,b)=>b.variance-a.variance)
  let h=buckets.shift(),ps=h.items
  ps.sort((a,b)=>a[h.axis]-b[h.axis])
  let j=0,w=0
  while(j<ps.length-1&&w<h.weight*.5)w+=ps[j++][3]
  if(!j){buckets.push(h);break}
  buckets.push(measure(ps.slice(0,j)),measure(ps.slice(j)))
 }
 let colors=[...metals,...buckets.map(h=>h.avg.map(Math.round))]
 for(let step=0;step<4;step++){
  const sums=colors.map(()=>[0,0,0,0])
  for(let p of samples){let s=sums[nearest(p,colors)];for(let c=0;c<3;c++)s[c]+=p[3]*p[c];s[3]+=p[3]}
  for(let i=metals.length;i<colors.length;i++)if(sums[i][3])colors[i]=sums[i].slice(0,3).map(v=>Math.round(v/sums[i][3]))
 }
 return colors
}
function reduceColors(a,colors){
 const data=a.data.slice()
 for(let j=0;j<data.length;j+=4)if(data[j+3]){
  let c=colors[nearest(data.subarray(j,j+3),colors)]
  data[j]=c[0];data[j+1]=c[1];data[j+2]=c[2]
 }
 return {...a,data}
}

const root = new URL('./', import.meta.url)
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', root), 'utf8'))
const dest = process.argv[2]
if (!dest || fs.existsSync(dest)) throw Error('出力先に新しいディレクトリを指定してください。')
fs.mkdirSync(dest)
for (const hero of manifest.heroes) {
  const entries = Object.entries(hero.parts)
  const images = entries.map(([, part]) => {
    const { width: w, height: h, data: out } = readPng(new URL(part.original, root))
    return downsample({ w, h, out }, ...part.raster, part.options)
  })
  const palette = paletteFor(images)
  const folder = path.join(dest, hero.id)
  fs.mkdirSync(folder)
  entries.forEach(([key], index) => {
    const { width, height, data } = reduceColors(images[index], palette)
    writePng(path.join(folder, key + '.png'), { width, height, data: Buffer.from(data) }, { palette: true })
  })
}
