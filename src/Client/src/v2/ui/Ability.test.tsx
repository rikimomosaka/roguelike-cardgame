// 戦技・奥義の欄（キャラ選択・図鑑）: 文に「試薬」が出てくる技は、重ねる・指で触ると、該当する品が添え書きの窓に出る。
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Ability } from './Ability'

const potion = (id: string, name: string, description: string, reagentOrder?: number) =>
  ({ id, name, rarity: 5, usableOutsideBattle: false, description, reagentOrder })
vi.mock('../../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ names: {}, catalog: {} }),
  usePotionCatalog: () => ({
    names: {}, loading: false,
    catalog: {
      arle_frost: potion('arle_frost', '霜花の試薬', '味方単体に[S:dexterity][N:1]を付与する。', 2),
      arle_spark: potion('arle_spark', '火花の試薬', '味方単体に[S:strength][N:1]を付与する。', 1),
      block_potion: potion('block_potion', 'ブロックポーション', 'ブロックを得る。'),
    },
  }),
}))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {}, catalog: null }) }))

const touch = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 100, clientY: 100 }
const ability = () => document.querySelector<HTMLElement>('.kv-ability')!
const noted = () => [...document.querySelectorAll<HTMLElement>('.kv-cardnote [data-reagent]')].map(item => item.dataset.reagent)

function open(text: string) {
  render(
    <div className="kv-stage kv-app">
      <p id="elsewhere">外</p>
      <Ability kind="戦技" name="追い焚き" cost="ゲージ 1" text={text} cardNames={{}} />
    </div>,
  )
}

afterEach(() => cleanup())

describe('戦技・奥義の「試薬」', () => {
  it('重ねると、該当する 2 種（カタログの名前・効果）が、添え書きの窓に出る。外すと消える', () => {
    open('ターン中2度だけ使用可能。\nランダムな「試薬」を[N:1]つ調合する')
    expect(ability().dataset.explained).toBe('true')
    fireEvent.pointerEnter(ability(), { pointerType: 'mouse' })
    expect(noted()).toEqual(['arle_spark', 'arle_frost'])
    const note = document.querySelector('.kv-cardnote')!
    expect(note.textContent).toContain('火花の試薬')
    expect(note.textContent).toContain('味方単体に守勢1を付与する。')
    fireEvent.pointerLeave(ability(), { pointerType: 'mouse' })
    expect(document.querySelector('.kv-cardnote')).toBeNull()
  })

  it('指で触ると出たままになり、ほかの所に触ると消える', () => {
    open('ランダムな「試薬」を可能な限り調合する')
    fireEvent.pointerDown(ability(), touch)
    fireEvent.pointerUp(ability(), touch)
    fireEvent.click(ability())
    expect(noted()).toEqual(['arle_spark', 'arle_frost'])
    fireEvent.pointerDown(document.querySelector('#elsewhere')!, touch)
    expect(document.querySelector('.kv-cardnote')).toBeNull()
  })

  it('用語も「試薬」も出てこない技には、添え書きを付けない', () => {
    open('敵単体に[N:6]アタック。')
    expect(ability().dataset.explained).toBeUndefined()
    fireEvent.pointerEnter(ability(), { pointerType: 'mouse' })
    expect(document.querySelector('.kv-cardnote')).toBeNull()
  })
})
