// 試作専用。リポジトリ直下から node art/source/_prototypes/2026-12-15-sera-card-art/pixelize.mjs
// 出力は tmp 以下。原本・提出版・配布ファイルは上書きしない。
import fs from 'node:fs'
import { createImage, readPng, writePng } from '../../../../tools/art-pipeline/png.mjs'
import { quantize } from '../../../../tools/art-pipeline/lib/pixel.mjs'

const root = 'art/source/_prototypes/2026-12-15-sera-card-art'
const outDir = 'tmp/sera-card-art/rebuilt'
const manifest = JSON.parse(fs.readFileSync(root + '/production.json', 'utf8'))
fs.mkdirSync(outDir, { recursive: true })
for (const { file, sampling } of manifest.cards) {
  const { width, left, top, strength } = sampling
  const art = readPng(root + '/original/' + file)
  const image = pixelize(art, [width, left, top, strength])
  writePng(outDir + '/' + file, image, { palette: true })
}

/** 面積平均（アルファ加重）で縮小する。アルファは alphaCut 未満を透明、それ以外を不透明にする。 */
function sampleArt(src,drawW,left,top) {
  const W=106,H=80,drawH=drawW*src.height/src.width,alphaCut=128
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
    // 細い朱色や瞳の橙、剣の反射が面積平均で失われすぎないよう色の占有率を使う。
    const redRatio=reds/al, shine=highs/al
    let rr=r/al,gg=g/al,bb=b/al
    if(redRatio>.11 && rr>gg+22){
      rr+=Math.min(21,redRatio*58); gg-=Math.min(10,redRatio*22);bb-=Math.min(11,redRatio*24)
      if(oranges/al>.12){rr+=15;gg+=18}
    }
    if(shine>.06 && shine<.85 && (gg<169 || bb<145)){
       const amount=Math.min(.34,shine*1.12)
       rr+=(255-rr)*amount;gg+=(252-gg)*amount;bb+=(230-bb)*amount
    }
    dst.data.set([rr,gg,bb].map(c=>Math.max(0,Math.min(255,Math.round(c)))).concat(255), (y * W + x) * 4)
  }
  return dst
}

// 四近傍から局所コントラストを補い、共通の5色を含めた64色に収める。
function pixelize(src,cfg){
 const [span,left,top,strength=.42]=cfg,w=106,h=80
 const scaled=sampleArt(src,span,left,top)
 const out=createImage(106,80),a=scaled.data
 const bound=(v,m)=>Math.min(m-1,Math.max(0,v))
 const channel=(x,y,c)=>a[(bound(y,h)*w+bound(x,w))*4+c]
 for(let y=0;y<80;y++)for(let x=0;x<106;x++){
  const u=x,v=y,t=(y*106+x)*4
  for(let c=0;c<3;c++){
   const z=channel(u,v,c)
   const surround=(channel(u-1,v,c)+channel(u+1,v,c)+channel(u,v-1,c)+channel(u,v+1,c))/4
   out.data[t+c]=Math.round(Math.max(0,Math.min(255,z+(z-surround)*strength)))
  }
  out.data[t+3]=255
 }
 quantize(out,64,[[255,247,223],[249,136,57],[188,26,35],[65,16,31],[255,211,198]])
 return out
}
