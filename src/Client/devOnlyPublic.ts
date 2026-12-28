import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

/**
 * 録った声（チュートリアルの台詞。public/audio/tutorial/*.mp3）を、配る版に入れない（2026-12-28）。
 *
 * 声を鳴らすのは開発版（vite の開発サーバー）だけ。配る版（本番ビルド = tools/share.ps1 の共有・4173 の preview・CI のビルド）には、
 * 声のファイルそのものを入れない。画面のプログラムも、本番ビルドでは声を頼まない（src/v2/audio/voice.ts の VOICE_BUILT_IN）。
 *
 * やり方: vite は public の中身を、選ばずに全部ビルドの出力先へ写す。そこで、vite の写しを止めて（build.copyPublicDir = false）、
 * ここで「開発版だけの物」を除いて写す。写した後に消すのではなく、最初から書かない（途中で止まったビルドにも残らない）。
 * 最後に、出力先に録った音のファイルが 1 つでもあれば、ビルドを失敗にする（別の場所に置かれた声・戻し忘れの見張り）。
 * 開発サーバーは public をそのまま出すので、今までどおり /audio/tutorial/NNN.mp3 で読める。
 */

/** 開発版だけの物（public から見た場所）。この下は、配る版に写さない。 */
export const DEV_ONLY_PUBLIC: readonly string[] = ['audio/tutorial']

/** 録った音のファイル。配る版の音は、全部その場で合成する（docs/current-audio-spec.md）ので、1 つも入らない。 */
const RECORDED_AUDIO = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i

const slashed = (file: string) => file.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')

/** 開発版だけの物か（public から見た場所で聞く）。 */
export function isDevOnly(relative: string): boolean {
  const at = slashed(relative).toLowerCase()
  return DEV_ONLY_PUBLIC.some(folder => at === folder || at.startsWith(`${folder}/`))
}

/** フォルダーの中のファイル（そのフォルダーから見た場所。「/」区切り）。 */
function filesIn(dir: string, under = ''): string[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const relative = under ? `${under}/${entry.name}` : entry.name
    return entry.isDirectory() ? filesIn(path.join(dir, entry.name), relative) : [relative]
  })
}

/** public を、開発版だけの物を除いて出力先へ写す。写したファイル（public から見た場所）を返す。 */
export function copyPublic(publicDir: string, outDir: string, includeDevOnly = false): string[] {
  const files = filesIn(publicDir).filter(file => includeDevOnly || !isDevOnly(file))
  for (const file of files) {
    const to = path.join(outDir, file)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(path.join(publicDir, file), to)
  }
  return files
}

/** 出力先にある、録った音のファイル（出力先から見た場所）。 */
export const recordedAudioIn = (outDir: string): string[] => filesIn(outDir).filter(file => RECORDED_AUDIO.test(file))

// VITE_RCG_TUTORIAL_VOICE=1 のビルド（4173 スマホ確認用）だけ声も入れる。公開（share）ビルドでは付けないこと。
export function leaveOutDevOnlyPublic(includeVoice = process.env.VITE_RCG_TUTORIAL_VOICE === '1'): Plugin {
  let publicDir = ''
  let outDir = ''
  let written = false
  return {
    name: 'rcg-leave-out-dev-only-public',
    apply: 'build',
    config: () => ({ build: { copyPublicDir: false } }),
    configResolved(config) {
      publicDir = config.publicDir
      outDir = path.resolve(config.root, config.build.outDir)
      written = false
    },
    // 出力先を空にして束を書いた後（vite が public を写していた所の代わり）。ファイルに書かないビルド（テスト）では呼ばれない。
    writeBundle() {
      if (publicDir) copyPublic(publicDir, outDir, includeVoice)
      written = true
    },
    closeBundle() {
      if (!written || includeVoice) return
      const found = recordedAudioIn(outDir)
      if (found.length > 0) {
        throw new Error(`配る版に、録った音のファイルが入っています（${found.length} 件。例: ${found.slice(0, 3).join('、')}）。開発版だけの物は devOnlyPublic.ts の DEV_ONLY_PUBLIC に書きます。`)
      }
    },
  }
}
