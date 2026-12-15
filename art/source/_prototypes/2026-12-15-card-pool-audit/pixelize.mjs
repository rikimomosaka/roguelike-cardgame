// 試作専用。リポジトリ直下から node art/source/_prototypes/2026-12-15-card-pool-audit/pixelize.mjs
// 出力は tmp 以下。原本・提出版・配布ファイルは上書きしない。
import fs from 'node:fs'
import { createImage, readPng, writePng } from '../../../../tools/art-pipeline/png.mjs'
import { quantize } from '../../../../tools/art-pipeline/lib/pixel.mjs'

const root = 'art/source/_prototypes/2026-12-15-card-pool-audit'
const outDir = 'tmp/card-pool-audit/rebuilt'
const manifest = JSON.parse(fs.readFileSync(root + '/production.json', 'utf8'))
const accents = {
  default: [[255,245,233],[222,32,42],[252,125,59],[30,25,44],[220,209,237]],
  guardian_mireille: [[255,236,188],[29,88,169],[77,168,245],[35,23,49],[255,249,226]],
  tactician_yuno: [[249,223,204],[87,168,89],[50,82,54],[20,30,33],[255,197,79]],
  enhancer_lyra: [[250,240,237],[222,211,245],[138,68,201],[67,25,100],[255,207,99]],
  neutral: [[253,239,186],[24,15,29]]
}

for (const { file, sampling, palette } of manifest.cards) {
  const { width, left, top, strength } = sampling
  const output = outDir + '/pixel/'
  fs.mkdirSync(output, { recursive: true })
  const img = readPng(root + '/original/' + file)
  const dot = pixelize(img, [width, left, top, strength], palette)
  writePng(output + file, dot, { palette: true })
}

/** 面積平均（アルファ加重）で縮小する。アルファは alphaCut 未満を透明、それ以外を不透明にする。 */
function sampleArt(src,drawW,left,top,hero,W,H) {
  const drawH=drawW*src.height/src.width,alphaCut=128
  const dst=createImage(W,H)
  // 外周だけ標本の幅を変え、顔と技を窓に収めながら端まで原画の画素を使う。
  function axis(n,span,start,full){
    const end=n-start-span, slope=2.18
    return Array.from({length:n+1},(_,i)=>{
       const a=start>0?start*Math.max(0,1-i/(start*slope))**2:0
       const b=end>0?end*Math.max(0,1-(n-i)/(end*slope))**2:0
       return (i-start+a-b)*full/span
    })
  }
  const X=axis(W,drawW,left,src.width),Y=axis(H,drawH,top,src.height)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0=X[x], x1=X[x+1], y0=Y[y], y1=Y[y+1]
    let reds=0,oranges=0,highs=0,r = 0, g = 0, b = 0, al = 0, area = 0
    for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) {
      if (yy < 0 || yy >= src.height) continue
      const wy = Math.min(yy + 1, y1) - Math.max(yy, y0)
      for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
        if (xx < 0 || xx >= src.width) continue
        const w = (Math.min(xx + 1, x1) - Math.max(xx, x0)) * wy
        const i = (yy * src.width + xx) * 4
        const alpha = src.data[i + 3] / 255 * w
        r += src.data[i] * alpha; g += src.data[i + 1] * alpha; b += src.data[i + 2] * alpha
        const R=src.data[i],G=src.data[i+1],B=src.data[i+2]
        if(R>135 && R-G>102 && R-B>85) reds+=alpha
        if(R>220 && G>80 && R-G>34 && G-B>32) oranges+=alpha
        if(R>248 && G>223 && B>182) highs+=alpha
        al += alpha; area += w
      }
    }
    if (!area || al / area * 255 < alphaCut) continue
    // 細い朱色や瞳の橙、光の反射が面積平均で失われすぎないよう色の占有率を使う。
    const redRatio=reds/al, shine=highs/al
    let rr=r/al,gg=g/al,bb=b/al
    if(redRatio>.11 && rr>gg+22){
      rr+=Math.min(21,redRatio*58); gg-=Math.min(10,redRatio*22);bb-=Math.min(11,redRatio*24)
      if(oranges/al>.12){rr+=15;gg+=18}
    }
    if(hero==='default' && oranges/al>.16 && rr>gg+40) { rr+=34;gg+=11 }
    if(shine>.06 && shine<.85 && (gg<169 || bb<145)){
       const amount=Math.min(.34,shine*1.12)
       rr+=(255-rr)*amount;gg+=(252-gg)*amount;bb+=(230-bb)*amount
    }
    dst.data.set([rr,gg,bb].map(c=>Math.max(0,Math.min(255,Math.round(c)))).concat(255), (y * W + x) * 4)
  }
  return dst
}

// 四近傍から局所コントラストを補い、最大5つの指定色を含めた64色に収める。
function pixelize(src,cfg,hero){
 const [span,left,top,strength=.42]=cfg,w=106,h=80
 const scaled=sampleArt(src,span,left,top,hero,w,h)
 const out=createImage(w,h),a=scaled.data
 const bound=(v,m)=>Math.min(m-1,Math.max(0,v))
 const channel=(x,y,c)=>a[(bound(y,h)*w+bound(x,w))*4+c]
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x,v=y,t=(y*w+x)*4
  for(let c=0;c<3;c++){
   const z=channel(u,v,c)
   const surround=(channel(u-1,v,c)+channel(u+1,v,c)+channel(u,v-1,c)+channel(u,v+1,c))/4
   out.data[t+c]=Math.round(Math.max(0,Math.min(255,z+(z-surround)*strength)))
  }
  out.data[t+3]=255
 }
 // 固定色に該当する画素がない場合、その枠を別の代表色に振り直す。
 const before=out.data.slice()
 let anchors=accents[hero]
 for(;;){
   out.data.set(before)
   quantize(out,64,anchors)
   const used=new Set()
   for(let t=0;t<out.data.length;t+=4) used.add(out.data[t]*65536+out.data[t+1]*256+out.data[t+2])
   if(used.size===64 || !anchors.length)break
   const next=anchors.filter(([r,g,b])=>used.has(r*65536+g*256+b))
   anchors=next.length===anchors.length?anchors.slice(0,-1):next
 }
 return out
}
