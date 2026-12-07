// A minion printed with Charge that can't act the turn it enters must say WHY when you pick it. From a
// real game: Gyre Hippogriffs (Airborne, Charge) was cast onto the square of the computer's Sister
// Stefánia ("Other nearby minions are silenced"), so it had no Charge, and the game showed nothing:
// it read as the game forgetting the keyword. Now selecting it names the card that takes Charge away.

import { describe, it, expect, afterEach } from 'vitest'
import { checkStateBased, isSummoningSick } from '@sorcery/shared'
import { GameHarness } from './harness'
import { sweepBoardBase, usummon } from './domaudit'
import '../../../packages/shared/src/cards/scripts/index'

let active: GameHarness | null = null
afterEach(() => { active?.unmount(); active = null })

const toasts = (root: HTMLElement) => [...root.querySelectorAll('.logtoast')].map((t) => t.textContent ?? '')

describe('a held-back Charge minion says why', () => {
  it('silenced by Sister Stefánia: picking the Hippogriffs names her', () => {
    const g = sweepBoardBase()
    usummon(g, 1, 'Sister Stefánia', 1, 1)
    const hid = usummon(g, 0, 'Gyre Hippogriffs', 1, 1)
    g.units[hid].enteredTurn = g.turn
    checkStateBased(g)
    expect(g.units[hid].silenced, 'the Sister silences it').toBe(true)
    expect(isSummoningSick(g, g.units[hid]), 'so it has no Charge this turn').toBe(true)
    const h = new GameHarness(g).mount(); active = h
    const chip = h.container.querySelector(`[data-unit="${hid}"]`) as HTMLElement
    expect(chip.querySelector('.kw[title^="Summoning sickness"]')?.getAttribute('title')).toMatch(/Sister Stefánia silences Gyre Hippogriffs/)
    h.click(chip); h.rerender()
    expect(toasts(h.container).join(' | ')).toMatch(/Sister Stefánia silences Gyre Hippogriffs: it has no Charge while silenced/)
  })

  it('the same minion away from her acts at once and says nothing', () => {
    const g = sweepBoardBase()
    usummon(g, 1, 'Sister Stefánia', 3, 2)
    const hid = usummon(g, 0, 'Gyre Hippogriffs', 1, 0)
    g.units[hid].enteredTurn = g.turn
    checkStateBased(g)
    expect(isSummoningSick(g, g.units[hid])).toBe(false)
    const h = new GameHarness(g).mount(); active = h
    h.click(h.container.querySelector(`[data-unit="${hid}"]`) as HTMLElement); h.rerender()
    expect(toasts(h.container)).toEqual([])
  })

  it('a silenced minion that entered earlier says which abilities it is without', () => {
    const g = sweepBoardBase()
    usummon(g, 1, 'Sister Stefánia', 1, 1)
    const aid = usummon(g, 0, 'Stygian Archers', 1, 0)
    g.units[aid].enteredTurn = g.turn - 2
    checkStateBased(g)
    const h = new GameHarness(g).mount(); active = h
    h.click(h.container.querySelector(`[data-unit="${aid}"]`) as HTMLElement); h.rerender()
    expect(toasts(h.container).join(' | ')).toMatch(/Sister Stefánia silences Stygian Archers: it is without Ranged while silenced/)
  })
})
