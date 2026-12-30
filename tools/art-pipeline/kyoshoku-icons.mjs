#!/usr/bin/env node
// 「虚飾の廃都」で増えた印（16×16）を、コードで描く（2026-12-31〜）。
//   node tools/art-pipeline/kyoshoku-icons.mjs && node tools/art-pipeline/build-assets.mjs icons
//     icons/status/marked … 標的（赤い照準） / icons/status/crack … 亀裂（割れた盾）
//     icons/system/charge … 帯電（青緑の稲妻。帯電は状態ではないので、状態の印の仲間には入れない）
//     icons/intent/engrave_charge … 予告: 自分の札に蓄電を刻む（札＋稲妻）
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { writePng } from './png.mjs'
import { Canvas } from './lib/draw.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../art/source/icons')

const ICONS = {
  'status/marked': [{ o: '#2a0814', r: '#e0284f', R: '#ff8e94', w: '#fff4ee', d: '#8f1838' }, [
    '......oooo......',
    '......oRro......',
    '....ooorrooo....',
    '...oRRrrrrrdo...',
    '..oRrooooooRdo..',
    '..oRo..oo..oro..',
    'ooorooooooooroo.',
    'oRrrrowwwworrrro',
    'orrrdowwwwodrrdo',
    '.oorooooooooroo.',
    '..oro..oo..odo..',
    '..orroooooordo..',
    '...odrrrrrddo...',
    '....ooorrooo....',
    '......ordo......',
    '......oooo......',
  ]],
  'status/crack': [{ o: '#10142c', b: '#5f7fb8', B: '#b8d0f4', d: '#33466f', k: '#10142c', y: '#ffd45e' }, [
    '................',
    '.oooooo..oooooo.',
    '.oBBBBko.oBBbbo.',
    '.oBbbbbko.obbdo.',
    '.oBbbbko.obbbdo.',
    '.oBbbko.obbbbdo.',
    '.oBbbbko.obbbdo.',
    '.oBbbbbko.obbdo.',
    '.oBbbbko.obbbdo.',
    '..obbko.obbbdo..',
    '..obbbko.obbdo..',
    '...obbko.obdo...',
    '....obko.odo....',
    '.....oo.odo.....',
    '........oo......',
    '................',
  ]],
  'system/charge': [{ o: '#04252c', t: '#17a98c', T: '#5ff0c8', w: '#efffF8'.toLowerCase() }, [
    '.........oooo...',
    '........oTTto...',
    '.......oTTto....',
    '......oTTto.....',
    '.....oTwto......',
    '....oTwwto......',
    '...oTwwtoooo....',
    '..oTwwwwwTto....',
    '..otTTTwwto.....',
    '...oooTwto......',
    '.....oTTo.......',
    '....oTTo........',
    '....oTo.........',
    '...oto..........',
    '...oo...........',
    '................',
  ]],
  'intent/engrave_charge': [{ o: '#0c0a1c', p: '#7c4fe0', P: '#cdaeff', c: '#2c2450', t: '#17a98c', T: '#5ff0c8', w: '#efffff' }, [
    '................',
    '..oooooooooo....',
    '..oPPPPPPPpo....',
    '..oPccccccpo....',
    '..oPcccccopooo..',
    '..oPccccoTooTo..',
    '..oPcccoTwoTo...',
    '..oPccoTwwoo....',
    '..oPcoTwwwwTo...',
    '..oPcotTTwwo....',
    '..oPccooTwo.....',
    '..oPcccoTo......',
    '..oPpppoToo.....',
    '..oooooto.......',
    '......oo........',
    '................',
  ]],
}

for (const [name, [map, rows]] of Object.entries(ICONS)) {
  if (rows.length !== 16 || rows.some(row => row.length !== 16)) throw new Error(`${name}: 16×16 ではありません（${rows.map(row => row.length).join(' ')}）`)
  const cv = new Canvas(16, 16)
  cv.sprite(0, 0, rows, map)
  writePng(path.join(root, `${name}.png`), cv.img, { palette: true })
  console.log(`${name}: ${cv.colors()} 色`)
}
