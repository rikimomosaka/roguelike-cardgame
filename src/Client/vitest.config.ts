import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Node 25 以降は、Node 自身の Web Storage（localStorage）が最初から有効になっている。
// ファイルの指定（--localstorage-file）が無いと中身は undefined で、jsdom の localStorage を隠してしまい、
// localStorage を使うテストが全部「localStorage is undefined」で落ちる。
// Node が自前の localStorage を持っている時だけ、テストを動かす側の Node でそれを切る。
// Node 20（CI）・22・24 はこのフラグが要らない（Node 20 はフラグ自体を知らず、渡すと起動できない）ので、渡さない。
const nodeHasOwnWebStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage') !== undefined

export default defineConfig({
  plugins: [react()],
  test: {
    execArgv: nodeHasOwnWebStorage ? ['--no-experimental-webstorage'] : [],
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Playwright の結果置き場（test-results）に残った確認用のテストを、ふつうの vitest が拾わないようにする
    // （2026-12-30〜。残っていた 1 本のせいで、全件が毎回 1 件失敗になっていた）。
    exclude: [...configDefaults.exclude, 'test-results/**'],
  },
})
