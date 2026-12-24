import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

/**
 * 本番ビルドで、従来の画面（v1）とドットファンタジーの画面（v2）の束を完全に分ける（2026-12-23）。
 *
 * v2 は、カード・説明のポップ・バックパックなど v1 の部品をいくつか使い回す。何もしないと、両方が使う部品は 1 つの共有の束になり、
 * その CSS だけが v1 のほかの CSS より先に読まれる。同じ強さの規則は後ろが勝つので、v1 の見た目の決まり方が変わってしまう
 * （開発サーバーでは束ねないので起きず、共有の URL だけで崩れる。気付きにくい）。
 *
 * そこで、v2 から読む時だけ、その部品を「?v2 の写し」として別に束ねる。
 * v1 の CSS は、v2 を入れる前の本番ビルドと 1 バイトも変わらない。v2 の CSS の順番も、開発サーバーと同じになる。
 * 1 つのページで動くのは片方だけなので、写しが 2 つあっても困らない（切り替えはページを読み直す）。見張りは skinBundles.test.ts。
 */
export const V2_COPY = '?v2'

const SOURCE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src').replaceAll('\\', '/') + '/'
const V2_SOURCE = `${SOURCE}v2/`

/** v2 の画面の部品か（v2 のファイルか、v2 のために写した部品）。 */
export const belongsToV2 = (id: string): boolean => id.startsWith(V2_SOURCE) || id.endsWith(V2_COPY)

/**
 * v2 から読まれた部品を、写しに替えるべきか。v1 と共通の、src の中のプログラムと CSS だけ
 * （ライブラリと JSON のデータは CSS を連れて来ないので、1 つを共有する）。
 */
export const needsCopy = (id: string): boolean => id.startsWith(SOURCE) && !id.startsWith(V2_SOURCE) && /\.(tsx?|css)$/.test(id)

export function separateSkins(): Plugin {
  return {
    name: 'rcg-separate-skins',
    apply: 'build',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !belongsToV2(importer)) return null
      const found = await this.resolve(source, importer, { ...options, skipSelf: true })
      return found && !found.external && needsCopy(found.id) ? { ...found, id: found.id + V2_COPY } : found
    },
  }
}
