import { createContext, useContext } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { peekCharacterCatalog, type CardPoolClass } from '../api/catalog'
import { actorMetrics, actorSheet, type ActorKind } from '../presentation/assets'

/**
 * 敵カードのイラストに使う「持ち主」のキャラ。
 * 敵カード（ID が enemy_ で始まる）で専用のイラストが無いものは、持ち主のドット絵を背景色付きで表示する。
 * 敵の行動の再生や図鑑の行動デッキなど、持ち主が分かる画面で Provider を置く。
 */
export type CardArtOwner = { kind: ActorKind; imageId: string }

const CardArtOwnerContext = createContext<CardArtOwner | null>(null)

export function CardArtOwnerProvider({ owner, children }: { owner: CardArtOwner | null; children: ReactNode }) {
  return <CardArtOwnerContext.Provider value={owner}>{children}</CardArtOwnerContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCardArtOwner(): CardArtOwner | null {
  return useContext(CardArtOwnerContext)
}

/**
 * 遊んでいる主人公のキャラ ID。カードのイラストにキャラ用の絵違いがあれば、それを使う。
 * ラン中の画面（マップ・戦闘・報酬・結果）とキャラ選択・図鑑のデッキ一覧で Provider を置く。
 */
const CardArtHeroContext = createContext<string | null>(null)
/** 基本カード（攻撃の基本・防御の基本）の枠に使う、遊んでいるキャラのクラス。null はカード本来の枠（ユニバーサル）。 */
const BasicCardFrameClassContext = createContext<CardPoolClass | null>(null)

/**
 * frameBasics: 全クラス共通の基本カードを、このキャラのクラスの枠で出すか。
 * 練習用のつかさは専用イラストを残し、基本カードも本来のユニバーサル枠で出す。
 * 図鑑のカード一覧のように「誰のカードでもない」形で見せる所では false にして、ユニバーサルの枠のままにする。
 */
export function CardArtHeroProvider({ heroId, frameBasics = heroId !== 'tutorial_tsukasa', children }: {
  heroId: string | null | undefined
  frameBasics?: boolean
  children: ReactNode
}) {
  const frameClass = frameBasics ? heroCardClass(heroId) : null
  return (
    <CardArtHeroContext.Provider value={heroId ?? null}>
      <BasicCardFrameClassContext.Provider value={frameClass}>{children}</BasicCardFrameClassContext.Provider>
    </CardArtHeroContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useBasicCardFrameClass(): CardPoolClass | null {
  return useContext(BasicCardFrameClassContext)
}

/** 全クラス共通の基本カード（攻撃の基本・防御の基本）か。 */
// eslint-disable-next-line react-refresh/only-export-components
export function isSharedBasicCardId(cardId: string | null | undefined): boolean {
  return cardId === 'universal_basic_attack' || cardId === 'universal_basic_defense'
}

const HERO_CLASS_BY_PREFIX: Readonly<Record<string, CardPoolClass>> = {
  striker: 'Striker', guardian: 'Guardian', tactician: 'Tactician', enhancer: 'Enhancer',
}

/**
 * キャラ ID からクラス。読み込み済みのキャラ一覧にあればそれを使い、無ければ ID の頭（striker_ など）から決める
 * （default = セラ、tutorial_tsukasa はストライカー）。
 */
// eslint-disable-next-line react-refresh/only-export-components
export function heroCardClass(heroId: string | null | undefined): CardPoolClass | null {
  if (!heroId) return null
  const fromCatalog = peekCharacterCatalog()?.[heroId]?.characterClass
  if (fromCatalog) return fromCatalog
  const prefix = heroId.split('_')[0]
  return HERO_CLASS_BY_PREFIX[prefix] ?? 'Striker'
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCardArtHero(): string | null {
  return useContext(CardArtHeroContext)
}

/** 敵カードかどうか（敵専用の枠・持ち主の絵を使う）。 */
// eslint-disable-next-line react-refresh/only-export-components
export function isEnemyCardId(cardId: string | null | undefined): boolean {
  return typeof cardId === 'string' && cardId.startsWith('enemy_')
}

/**
 * 背景の色: 攻撃だけ = 赤、防御（ブロックを得る）だけ = 青、
 * 両方を含む・どちらも含まない（ミス・強化・弱体化など）= 紫。
 */
export type OwnerArtTone = 'attack' | 'defense' | 'other'
/** サモンカードの背景（レアリティごと）。 */
export type SummonArtTone = 'summon-c' | 'summon-r' | 'summon-e' | 'summon-l'
  /** 背景なし（ドロップの演出で、レアリティが決まる前の絵）。 */
  | 'summon-bare'

// eslint-disable-next-line react-refresh/only-export-components
export function ownerArtTone(type: string, description: string | null | undefined): OwnerArtTone {
  const text = description ?? ''
  const attacks = type === 'attack' || text.includes('アタック')
  const defends = text.includes('ブロック')
  if (attacks && !defends) return 'attack'
  if (defends && !attacks) return 'defense'
  return 'other'
}

/** キャンバス 128 のうち体の範囲（ビルドが記録した寸法。無ければ中央の 64×64）。 */
function bodyBox(owner: CardArtOwner) {
  const m = actorMetrics(owner.kind, owner.imageId)
  const top = m?.top ?? 32
  const bottom = m?.bottom ?? 95
  const width = m?.footprint ?? 64
  const left = m?.left ?? Math.round((128 - width) / 2)
  return { left, top, width, height: bottom - top + 1 }
}

/**
 * 持ち主のドット絵を、色付きの背景の上に体が収まるよう拡大して置く。
 * 体の高さを枠の 78%、または幅を 88% に合わせる（小さい方）。
 */
export function OwnerCardArt({ owner, tone, mirrored = false, entering = false }: {
  owner: CardArtOwner
  tone: OwnerArtTone | SummonArtTone
  /** 左右を反転する（味方として呼ぶ敵は、敵の時と逆を向く）。 */
  mirrored?: boolean
  /** 絵が光の中から現れる動きを付ける（ドロップの演出で、誰が落としたかが決まった時）。 */
  entering?: boolean
}) {
  const box = bodyBox(owner)
  const style = {
    '--body-l': box.left,
    '--body-t': box.top,
    '--body-w': box.width,
    '--body-h': box.height,
  } as CSSProperties
  return (
    <div
      className={`card-owner-art card-owner-art--${tone}${mirrored ? ' card-owner-art--mirrored' : ''}${entering ? ' card-owner-art--entering' : ''}`}
      style={style}
      data-owner={owner.imageId}
    >
      <img src={actorSheet(owner.kind, owner.imageId)} alt="" draggable={false} />
    </div>
  )
}
