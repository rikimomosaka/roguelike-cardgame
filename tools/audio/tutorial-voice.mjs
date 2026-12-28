#!/usr/bin/env node
// チュートリアルの声（歌言つかさ）を、配る形（MP3）にする（2026-12-28。試し実装）。
//   node tools/audio/tutorial-voice.mjs --ffmpeg <ffmpeg の実行ファイル> --from <001.wav〜078.wav のあるフォルダー> [--only 004,017] [--quality 4]
// 出力は src/Client/public/audio/tutorial/ の同じ番号の .mp3（番号とステップの対応は src/Client/src/v2/lesson/voiceLines.ts）。
// このフォルダーは開発版だけの物: 開発サーバーは出すが、本番ビルド（共有・公開）には写さない（src/Client/devOnlyPublic.ts。2026-12-28〜）。
// 1 件だけ録り直した時は、その番号の wav を置き換えて --only で作り直す（同じ名前で上書きするだけ。プログラムは直さない）。
//
// 形式: MP3（libmp3lame の VBR）・モノラル・標本化周波数は元のまま（44.1 kHz）。--quality は LAME の -q:a（小さいほど高音質。既定 4 = 平均 65 kbps 前後）。
// MP3 にしたのは、Web Audio の decodeAudioData がどのブラウザーでも読めるため（Ogg は、古い iOS の Safari が読めない）。
// 音の中身（長さ・大きさ・前後の無音）には手を加えない。元の wav はリポジトリに入れない（78 件で約 57 MB）。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1]
if (!args.ffmpeg || !args.from) {
  console.error('usage: node tools/audio/tutorial-voice.mjs --ffmpeg <ffmpeg> --from <wav のフォルダー> [--only 004,017] [--quality 4]')
  process.exit(1)
}
const QUALITY = String(args.quality ?? 4)
const OUT = 'src/Client/public/audio/tutorial'
const only = args.only ? new Set(args.only.split(',').map(name => name.trim().padStart(3, '0'))) : null

const names = fs.readdirSync(args.from)
  .filter(file => /^\d{3}\.wav$/i.test(file))
  .map(file => file.slice(0, 3))
  .filter(name => !only || only.has(name))
  .sort()
if (names.length === 0) {
  console.error(`no NNN.wav in ${args.from}`)
  process.exit(1)
}

fs.mkdirSync(OUT, { recursive: true })
let from = 0
let to = 0
for (const name of names) {
  const wav = path.join(args.from, `${name}.wav`)
  const mp3 = path.join(OUT, `${name}.mp3`)
  // -map_metadata -1 と -bitexact: 作った日時や道具の名前を入れない（同じ wav からは、いつも同じファイルになる）。
  execFileSync(args.ffmpeg, ['-v', 'error', '-y', '-i', wav, '-vn', '-ac', '1', '-c:a', 'libmp3lame', '-q:a', QUALITY,
    '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-id3v2_version', '0', '-write_xing', '1', mp3])
  from += fs.statSync(wav).size
  to += fs.statSync(mp3).size
}
const mb = bytes => `${(bytes / 1024 / 1024).toFixed(2)} MB`
console.log(`${names.length} files: ${mb(from)} (wav) -> ${mb(to)} (mp3, -q:a ${QUALITY}, mono)`)
