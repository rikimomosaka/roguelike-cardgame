import { describe, expect, it } from 'vitest'
import { bodySpot, freeSlot, laneOf, readFloat, rowsOf, rowsUsed, SLOTS } from './floats'

describe('浮かぶ字の見せ方', () => {
  it('ダメージは、大きいほど大きな数字になる。大きな一撃は金、味方が受けた分は赤', () => {
    const look = (text: string, hurt = false) => readFloat({ tone: 'damage', text }, hurt)
    expect(look('−6')).toEqual({ kind: 'number', value: '-6', tone: 'white', dot: 4 })
    expect(look('−18')).toMatchObject({ tone: 'gold', dot: 5 })
    expect(look('−40')).toMatchObject({ tone: 'gold', dot: 6 })
    expect(look('−40', true)).toMatchObject({ tone: 'ruby', dot: 6 })
  })

  it('ブロックの増減は、盾の印と数字にする', () => {
    expect(readFloat({ tone: 'block', text: '盾 +8' })).toMatchObject({ kind: 'block', value: '+8' })
    expect(readFloat({ tone: 'guard', text: '盾 −3' })).toMatchObject({ kind: 'block', value: '-3' })
  })

  it('毒・炎上・回復は、それぞれの色の数字にする', () => {
    expect(readFloat({ tone: 'poison', text: '−5' })).toMatchObject({ kind: 'number', tone: 'poison' })
    expect(readFloat({ tone: 'burn', text: '−5' })).toMatchObject({ kind: 'number', tone: 'fire' })
    expect(readFloat({ tone: 'heal', text: '+12' })).toMatchObject({ kind: 'number', value: '+12', tone: 'leaf' })
  })

  it('増えた予約は、数だけの小さな字にして、頭上の予告の横に出す（体の上には積まない）', () => {
    for (const text of ['単体予約 +6', '全体予約 +6', 'ランダム予約 +6', '予約 +6']) {
      expect(readFloat({ tone: 'attack', text })).toEqual({ kind: 'plan', value: '+6', tone: 'gold', dot: 2 })
    }

    // 同じ形の字でも、予約でなければ数にしない。
    expect(readFloat({ tone: 'trait', text: '予約 +6' })).toMatchObject({ kind: 'word' })
  })

  it('数でない物は、書いてある字のまま出す', () => {
    expect(readFloat({ tone: 'buff', text: '攻勢 +2' })).toEqual({ kind: 'word', text: '攻勢 +2' })
    expect(readFloat({ tone: 'fail', text: '手札がいっぱい' })).toEqual({ kind: 'word', text: '手札がいっぱい' })
  })
})

describe('浮かぶ字の置き場所', () => {
  it('字は頭の上、数は体の上、増えた予約は予告の横', () => {
    expect(laneOf({ tone: 'buff', text: '攻勢 +2' })).toBe('head')
    expect(laneOf({ tone: 'trait', text: '残光 解除' })).toBe('head')
    expect(laneOf({ tone: 'damage', text: '−12' })).toBe('body')
    expect(laneOf({ tone: 'block', text: '盾 +8' })).toBe('body')
    expect(laneOf({ tone: 'attack', text: '単体予約 +6' })).toBe('plan')
  })

  it('いちばん手前の空いた段に入る。全部ふさがっている時は、いちばん古い物の段', () => {
    expect(freeSlot([])).toBe(0)
    expect(freeSlot([0, 1])).toBe(2)
    expect(freeSlot([1, 2])).toBe(0)
    expect(freeSlot([2, 0, 1, 4, 3])).toBe(2)
    expect(SLOTS).toBe(5)
  })

  it('体の上の数は、顔の方へ積まずに、右・左へ並べる（上へは行かない）', () => {
    const spots = Array.from({ length: SLOTS }, (_, order) => bodySpot(order, 60))
    expect(spots[0]).toEqual({ x: 0, y: 0 })
    expect(spots.every(({ y }) => y >= 0)).toBe(true)
    expect(spots[1].x).toBeGreaterThanOrEqual(60)
    expect(spots[2].x).toBe(-spots[1].x)
    expect(new Set(spots.map(({ x, y }) => `${x},${y}`)).size).toBe(SLOTS)
    // 大きな数は、幅の分だけ離す。
    expect(bodySpot(1, 120).x).toBeGreaterThanOrEqual(120)
  })
})

describe('アタックを全部防いだ時の英字（GUARD・JUST GUARD）', () => {
  it('頭の上に出す、ドットの英字。ジャストガードは金で、ひと回り大きい', () => {
    expect(readFloat({ tone: 'guard', text: 'GUARD' })).toEqual({ kind: 'guard', value: 'GUARD', tone: 'crystal', dot: 2, just: false })
    expect(readFloat({ tone: 'justGuard', text: 'JUST GUARD' })).toEqual({ kind: 'guard', value: 'JUST GUARD', tone: 'gold', dot: 3, just: true })
    expect(laneOf({ tone: 'guard', text: 'GUARD' })).toBe('head')
    expect(laneOf({ tone: 'justGuard', text: 'JUST GUARD' })).toBe('head')
    // 同じ色でも、決めた字でなければ、ただの字のまま（一緒に出す「ゲージ +1」など）。
    expect(readFloat({ tone: 'justGuard', text: 'ゲージ +1' })).toEqual({ kind: 'word', text: 'ゲージ +1' })
  })

  it('ジャストガードの大きな字だけ、2 段ぶん使う。続けて空いている 2 段へ入る', () => {
    expect(rowsOf({ tone: 'guard', text: 'GUARD' })).toBe(1)
    expect(rowsOf({ tone: 'justGuard', text: 'JUST GUARD' })).toBe(2)
    expect(freeSlot([], 2)).toBe(0)
    expect(freeSlot([0], 2)).toBe(1)
    expect(freeSlot([1], 2)).toBe(2)
    // 続けて空いている所が無ければ、いちばん古い物の段。
    expect(freeSlot([0, 2, 4], 2)).toBe(0)
  })

  it('頭の上に空ける高さは、いちばん上の字の分まで数える', () => {
    expect(rowsUsed([])).toBe(0)
    expect(rowsUsed([{ tone: 'buff', text: '攻勢 +2', order: 0 }])).toBe(1)
    expect(rowsUsed([{ tone: 'justGuard', text: 'JUST GUARD', order: 0 }, { tone: 'justGuard', text: 'ゲージ +1', order: 2 }])).toBe(3)
  })
})
