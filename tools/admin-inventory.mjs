// 読み取り調査。リポジトリ直下で実行し、控えは Git 管理外に置く。
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative } from 'node:path'

const files = [], errors = [], ids = new Set()
function record(path, kind) {
  const file = path.replaceAll('\\', '/')
  try {
    const bytes = readFileSync(path)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const item = { kind, file, sha256 }
    if (kind === 'data' || kind === 'override') {
      const doc = JSON.parse(bytes.toString().replace(/^\uFEFF/, ''))
      item.id = doc.id ?? file.split('/').pop().replace('.json', '')
      item.version = doc.activeVersion
      const key = file.slice(0, file.lastIndexOf('/')).toLowerCase() + '/' + item.id.toLowerCase()
      if (ids.has(key)) errors.push('重複 ' + file)
      ids.add(key)
    }
    files.push(item)
  } catch (error) { errors.push(file + ' ' + error.message) }
}
for (const [dir, kind, pattern] of [
  ['src/Core/Data','data',/\.json$/], ['src/Core/Map/Config','data',/\.json$/],
  ['data-local/dev-overrides','override',/\.json$/], ['src/Core','rules',/\.cs$/],
  ['art/source','source',/./], ['src/Client/public/assets','generated',/./],
  ['src/Client/src/presentation/generated','generated',/./],
]) {
  if (!existsSync(dir)) continue
  for (const name of readdirSync(dir, {recursive:true}).sort()) {
    const path = join(dir, name)
    if (!pattern.test(name) || /(^|[\\/])(bin|obj)([\\/]|$)/.test(name) || !statSync(path).isFile()) continue
    record(relative('.',path),kind)
  }
}
const totals = Object.fromEntries(Object.entries(Object.groupBy(files, f => f.kind)).map(([k,v])=>[k,v.length]))
console.log(JSON.stringify({ totals, errors, files },null,2))
if (errors.length) process.exitCode = 1
