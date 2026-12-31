// src/Client/src/v2/dev/ruinsPreview.tsx
// 開発専用: 「虚飾の廃都」の見え方の確認ページ（開発サーバーで ?dev=ruins）。本物の旅の画面（RunScreen）に、作り物の戦闘（ruinsScript.ts）を流し込む。
// 入口は main.tsx の import.meta.env.DEV の枝だけなので、本番・共有用のビルドには入らない（skinBundles.test.ts が見張る）。
// ログイン・ランの保存には触らない: 読むのは公開のカタログだけで、ほかの API は、この中の作り物が答える（サーバーへは送らない）。
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../styles/fonts.css'
import '../../styles/tokens.css'
import '../styles/pixel.css'
import '../styles/compact.css'
import '../styles/front.css'
import { AudioProvider } from '../../audio'
import { TooltipHost } from '../../components/Tooltip'
import { AccountProvider } from '../../context/AccountContext'
import { PresentationProvider } from '../../presentation'
import { PixelAudioEngine } from '../audio/pixelAudio'
import { RunScreen } from '../run/RunScreen'
import { holdWindowsForFont } from '../ui/fontGate'
import { installPixelKit } from '../ui/pixelKit'
import { installStageFit } from '../ui/stageFit'
import { WorldCanvas } from '../world/WorldCanvas'
import { demoCards, demoFoes, isRuinsScene, RUINS_SCENES, RuinsServer, ruinsSnapshot, type RuinsScene } from './ruinsScript'

const API = '/api/v1'
const asJson = (body: unknown, status = 200) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** このページの中だけ、API の答えを作り物に替える。 */
function serve(scene: RuinsScene, fresh: boolean) {
  const server = new RuinsServer(scene, fresh)
  const real = window.fetch.bind(window)
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href)
    if (url.origin !== window.location.origin || !url.pathname.startsWith(API)) return real(input, init)
    const path = url.pathname.slice(API.length)
    const answer = server.answer(init?.method ?? 'GET', path, typeof init?.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {})
    if (answer) return asJson(answer.body, answer.status)
    const reply = await real(input, init)
    if (!reply.ok) return reply
    if (path === '/catalog/cards') return asJson(demoCards(await reply.json()))
    if (path === '/catalog/enemies') return asJson(demoFoes(await reply.json()))
    return reply
  }
  // 保存してあるログインは、読まずに置いておく（この画面の中だけ、仮の ID で動かす）。
  const read = Storage.prototype.getItem
  Storage.prototype.getItem = function (key: string) {
    return key === 'rcg.accountId' ? 'ruins-preview' : key === 'rcg.accountToken' ? null : read.call(this, key)
  }
}

const root = createRoot(document.getElementById('root')!)
const query = new URLSearchParams(window.location.search)
const chosen = query.get('scene')
if (isRuinsScene(chosen)) {
  // &opening=1 = 戦闘の始まりから見る。付けなければ、続きの戦闘として開く。
  serve(chosen, query.get('opening') === '1')
  installStageFit()
  installPixelKit()
  holdWindowsForFont()
  const reload = () => window.location.reload()
  root.render(
    <StrictMode>
      <AccountProvider>
        <AudioProvider engine={new PixelAudioEngine()}>
          <PresentationProvider>
            <TooltipHost>
              <div className="kv-stage">
                <WorldCanvas />
                <div className="kv-app" data-kv-screen="run">
                  <div className="kv-app__screen"><RunScreen snapshot={ruinsSnapshot(chosen)} onExitToHub={reload} onFinished={reload} onAbandoned={reload} /></div>
                </div>
              </div>
            </TooltipHost>
          </PresentationProvider>
        </AudioProvider>
      </AccountProvider>
    </StrictMode>,
  )
} else {
  root.render(
    <main style={{ padding: 32, color: '#eee', font: '16px/2 sans-serif' }}>
      <h1>虚飾の廃都の見え方（開発専用）</h1>
      <p>作り物の戦闘です。数・カード・敵の技は、見え方を確かめるための仮の値です。</p>
      <ul>{Object.entries(RUINS_SCENES).map(([id, name]) => <li key={id}><a style={{ color: '#7cf' }} href={`?dev=ruins&scene=${id}`}>{name}</a>{id !== 'map' && <> <a style={{ color: '#7cf' }} href={`?dev=ruins&scene=${id}&opening=1`}>始まりから</a></>}</li>)}</ul>
    </main>,
  )
}
