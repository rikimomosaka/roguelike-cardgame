// @vitest-environment node
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Rolldown } from 'vite'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { V2_COPY, belongsToV2, needsCopy } from './skinBundles'

const root = path.dirname(fileURLToPath(import.meta.url))
const source = (file: string) => `${root.replaceAll('\\', '/')}/src/${file}`

describe('which parts are copied for the v2 screens', () => {
  it('copies shared programs and styles, and leaves v2 files, data and libraries alone', () => {
    expect(needsCopy(source('components/Card.tsx'))).toBe(true)
    expect(needsCopy(source('components/Card.css'))).toBe(true)
    expect(needsCopy(source('v2/V2App.tsx'))).toBe(false)
    expect(needsCopy(source('presentation/generated/actor-assets.json'))).toBe(false)
    expect(needsCopy(source('components/Card.tsx') + V2_COPY)).toBe(false)
    expect(needsCopy(`${root.replaceAll('\\', '/')}/node_modules/react/index.js`)).toBe(false)
  })

  it('follows the copies, so everything a copied part reads is copied too', () => {
    expect(belongsToV2(source('v2/boot.tsx'))).toBe(true)
    expect(belongsToV2(source('components/Card.tsx') + V2_COPY)).toBe(true)
    expect(belongsToV2(source('components/Card.tsx'))).toBe(false)
    expect(belongsToV2(source('bootV1.tsx'))).toBe(false)
  })
})

// 本物の本番ビルドを（ファイルには書かずに）作って確かめる。開発サーバーでは、この手の崩れは起きない。
describe('the production build', () => {
  let chunks: Rolldown.OutputChunk[] = []
  let styles: Rolldown.OutputAsset[] = []
  const STAMP = '01-02 stamp77'

  beforeAll(async () => {
    // Vitest の NODE_ENV=test だと DEV ガードが残り、配布しない編集画面の CSS まで数えてしまう。
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VITE_RCG_TUTORIAL_VOICE', undefined)
    // 版の印（buildStamp.ts）。公開用のビルドと同じく、環境変数で渡す。
    vi.stubEnv('RCG_BUILD_STAMP', STAMP)
    const result = await build({ root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'silent', build: { write: false } })
      .finally(() => vi.unstubAllEnvs())
    const output = (result as Rolldown.RolldownOutput).output
    chunks = output.filter(item => item.type === 'chunk')
    styles = output.filter(item => item.type === 'asset').filter(item => item.fileName.endsWith('.css'))
  }, 180_000)

  const boot = (file: string) => chunks.find(chunk => chunk.facadeModuleId?.replaceAll('\\', '/') === source(file))!
  /** その束を開くと付いて来る CSS（一緒に読み込む束の分も）。 */
  const stylesOf = (chunk: Rolldown.OutputChunk): string[] => {
    const seen = new Set<string>()
    const names = new Set<string>()
    const visit = (item: Rolldown.OutputChunk) => {
      if (seen.has(item.fileName)) return
      seen.add(item.fileName)
      for (const name of item.viteMetadata?.importedCss ?? []) names.add(name)
      for (const next of item.imports) { const found = chunks.find(other => other.fileName === next); if (found) visit(found) }
    }
    visit(chunk)
    return [...names]
  }
  const text = (name: string) => String(styles.find(style => style.fileName === name)?.source)

  it('leaves the development act skip button and endpoint out of both public skins', () => {
    for (const chunk of chunks) expect(chunk.code).not.toMatch(/層をスキップ|skip-act/)
  })

  it('excludes admin code and endpoints from both production skins', () => {
    for (const chunk of chunks)
      expect(chunk.code).not.toMatch(/api\/v1\/admin|candidate-stage|管理者の再認証|隔離試遊を開始/)
  })

  it('leaves the preview page of the ruins (?dev=ruins) out of both production skins', () => {
    for (const chunk of chunks) {
      expect(chunk.code).not.toMatch(/ruins-preview|ruins_arc_fang|虚飾の廃都の見え方/)
      expect(Object.keys(chunk.modules).filter(id => id.replaceAll('\\', '/').includes('/src/v2/dev/'))).toEqual([])
    }
  })

  // 録った声（チュートリアルの台詞）は開発版だけ。配る版のプログラムは、声のファイルの場所も、番号の表も持たない（devOnlyPublic.ts・v2/lesson/voiceLines.ts）。
  it('leaves the recorded tutorial voice out of the programs (no file location, no number table)', () => {
    for (const chunk of chunks) {
      expect(chunk.code).not.toContain('audio/tutorial')
      expect(chunk.code).not.toContain('.mp3')
      expect(chunk.code).not.toMatch(/["']078["']/)
    }
  })

  it('gives each screen exactly one stylesheet, with nothing of the other screen in it', () => {
    const v1 = stylesOf(boot('bootV1.tsx'))
    const v2 = stylesOf(boot('v2/boot.tsx'))
    expect(v1).toHaveLength(1)
    expect(v2).toHaveLength(1)
    expect(v1).not.toEqual(v2)
    expect(styles).toHaveLength(2)
    expect(text(v1[0])).toContain('.main-menu')
    expect(text(v1[0])).not.toContain('.kv-')
    expect(text(v2[0])).toContain('.kv-')
    expect(text(v2[0])).not.toContain('.main-menu')
    // カードの見た目は両方に要る（v2 は写しを持つ）。
    for (const [name] of [v1, v2]) expect(text(name)).toContain('.card__')
  })

  it('puts the build stamp and the crash screen into both screens, without a stylesheet of their own', () => {
    /** その束と、一緒に読み込む束のプログラム。 */
    const codeOf = (chunk: Rolldown.OutputChunk): string => {
      const seen = new Set<string>()
      const visit = (item: Rolldown.OutputChunk): string => {
        if (seen.has(item.fileName)) return ''
        seen.add(item.fileName)
        return item.code + item.imports.map(next => chunks.find(other => other.fileName === next)).map(found => found ? visit(found) : '').join('')
      }
      return visit(chunk)
    }
    for (const file of ['bootV1.tsx', 'v2/boot.tsx']) {
      const code = codeOf(boot(file))
      expect(code).toContain(STAMP)
      expect(code).toContain('もう一度読み込む')
      expect(code).not.toContain('__RCG_BUILD_STAMP__')
    }
    // 受け皿の見た目は、プログラムの中に書いてある（CSS の束は 2 つのまま。上のテスト）。
    for (const style of styles) expect(String(style.source)).not.toContain('rcg-crash')
  })

  it('has the entry load each stylesheet (two imports folded into one call would lose one)', () => {
    const entry = chunks.find(chunk => chunk.isEntry)!
    for (const file of ['bootV1.tsx', 'v2/boot.tsx']) {
      expect(entry.code).toContain(path.basename(boot(file).fileName))
      expect(entry.code).toContain(stylesOf(boot(file))[0])
    }
  })
})
