import { describe, expect, it } from 'vitest'
import { afterimageCountFromNote } from './BattleScreen'

describe('afterimageCountFromNote', () => {
  it('reads the count of an afterimage re-execution', () => {
    expect(afterimageCountFromNote('afterimage:2/3')).toBe('2/3')
    expect(afterimageCountFromNote('afterimage:continued')).toBe('')
  })

  it('is null for other re-executions', () => {
    expect(afterimageCountFromNote('reprise:striker_epic_form_copy')).toBeNull()
    expect(afterimageCountFromNote(null)).toBeNull()
  })
})
