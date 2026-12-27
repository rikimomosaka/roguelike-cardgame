// メニューに並ぶ主人公たちの場所。先頭の人の顔が、メニューの窓の後ろへ入らない事を、舞台の幅と人数を変えて確かめる。
import { describe, expect, it } from 'vitest'
import { FIRESIDE, LEFT_FACE, MENU_CLEAR, MENU_REACH, fireside } from './fireside'

const BAND = ['striker_cain', 'guardian_mireille', 'enhancer_lyra', 'tactician_yuno']
/** PC（16:9）と、スマホの横向き（16:9 = 幅 1281、19.5:9 = 幅 1558、いちばん横に長い 1584）。 */
const STAGES = [
  { width: 1280, height: 720, compact: false },
  { width: 1584, height: 720, compact: false },
  { width: 1281, height: 720, compact: true },
  { width: 1558, height: 720, compact: true },
  { width: 1584, height: 720, compact: true },
]
/** 顔の位置（舞台の左の端からの px）。 */
const faces = (count: number, stage: (typeof STAGES)[number]) => fireside(BAND.slice(0, count), stage).map(seat => seat.left)
const menuLeft = (stage: (typeof STAGES)[number]) => stage.width - (stage.compact ? MENU_REACH.palm : MENU_REACH.desk)

describe('fireside', () => {
  it('何人でも、どの舞台でも、先頭の人の顔はメニューの窓から離れ、いちばん左の人の顔は画面の中にある', () => {
    for (const stage of STAGES) {
      for (let count = 1; count <= FIRESIDE.length; count++) {
        const at = faces(count, stage)
        expect(at[0], `${stage.width} ${count}人: 先頭`).toBeLessThanOrEqual(menuLeft(stage) - MENU_CLEAR)
        expect(at[count - 1], `${stage.width} ${count}人: 左の端`).toBeGreaterThanOrEqual(LEFT_FACE)
      }
    }
  })

  it('右の端が先頭で、左へ同じ間で続く。顔どうしは、重ならない幅だけ離れている', () => {
    for (const stage of STAGES) {
      for (let count = 2; count <= FIRESIDE.length; count++) {
        const at = faces(count, stage)
        const steps = at.slice(1).map((x, index) => at[index] - x)
        for (const step of steps) {
          expect(step).toBeGreaterThanOrEqual(140)
          expect(Math.abs(step - steps[0])).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('16:9 のスマホ（舞台の幅 1281）の 4 人は、全員の顔がメニューの窓の左に並ぶ（前は、先頭の人が窓の後ろに入っていた）', () => {
    const stage = STAGES[2]
    expect(faces(4, stage)).toEqual([645, 487, 328, 170])
    expect(menuLeft(stage)).toBe(781)
  })

  it('もともと窓から離れている並びは、動かさない（1 人の時の PC と横に長いスマホ。横に長いスマホは、2 人でも）', () => {
    for (const each of STAGES.filter(entry => entry.width !== 1281)) expect(faces(1, each)).toEqual([Math.floor(each.width / 2 + FIRESIDE[0].right)])
    // 16:9 のスマホは、メニューの窓が広く、1 人でも体の右半分が窓の後ろに入っていたので、窓から離す。
    expect(faces(1, STAGES[2])).toEqual([menuLeft(STAGES[2]) - MENU_CLEAR])
    const stage = STAGES[3]
    const two = FIRESIDE[1]
    expect(faces(2, stage)[0]).toBe(Math.floor(stage.width / 2 + two.right + two.gap * 0.3 / 2))
  })

  it('足元の高さと絵の大きさは、詰めても変わらない', () => {
    const wide = fireside(BAND, STAGES[4])
    const narrow = fireside(BAND, STAGES[2])
    expect(narrow.map(seat => [seat.y, seat.height])).toEqual(wide.map(seat => [seat.y, seat.height]))
  })
})
