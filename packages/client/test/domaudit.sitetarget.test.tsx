// Regression: a site-target spell (Craterize, Cave-In, …) must be castable on an
// OCCUPIED site by clicking anywhere in that site's square — not only by hitting
// the exact unit chip or the site-card image. The board square's own onClick
// (clickSquare) previously had no site-target branch, so a click that landed on
// the bare square area around a unit sitting on the site was a DEAD click, and the
// site looked un-targetable whenever a minion occupied it. clickUnit and clickSite
// already redirect to the site beneath; clickSquare must do the same.

import { describe, it, expect, afterEach } from 'vitest'
import { GameHarness } from './harness'
import { inject as cinject, sweepBoardBase } from './domaudit'
import '../../../packages/shared/src/cards/scripts/index'
import { GSETUPS } from './gsetups'
import type { GameState } from '@sorcery/shared'
import { puzzleById } from '../src/puzzle/puzzles'

let active: GameHarness | null = null
afterEach(() => { active?.unmount(); active = null })

/** drop an enemy Foot Soldier onto (x,y) so the target site is "occupied". */
function occupy(g: GameState, x: number, y: number): string {
  const cardId = `occc${g.nextId++}`
  ;(g.cards as any)[cardId] = { id: cardId, name: 'Foot Soldier', owner: 1 }
  const id = `occu${g.nextId++}`
  ;(g.units as any)[id] = {
    id, cardId, name: 'Foot Soldier', owner: 1, controller: 1, isAvatar: false,
    x, y, region: 'surface', tapped: false, damage: 0, enteredTurn: -1,
    modifiers: [], carrying: [], carryingUnits: [], usedThisTurn: {},
  }
  return id
}

describe('site-target spell on an OCCUPIED site — the square is clickable', () => {
  it('Cave-In: clicking the occupied site square burrows the occupant', () => {
    const g = sweepBoardBase()
    GSETUPS['Cave-In'].setup(g) // onlySite(2,1) + enemy Foot Soldier at (2,1)
    cinject(g, 0, 'Cave-In')
    const h = new GameHarness(g).mount(); active = h
    const root = h.container
    h.click(root.querySelector('[data-hand][data-card="Cave-In"]') as HTMLElement); h.rerender()
    const enemyId = Object.values(g.units).find((u) => u.controller === 1 && !u.isAvatar && u.x === 2 && u.y === 1)!.id
    const drift0 = h.drifts.length
    h.click(root.querySelector('[data-sq="2,1"]') as HTMLElement); h.rerender()
    expect(h.drifts.length, 'no engine drift').toBe(drift0)
    expect(!g.units[enemyId] || g.units[enemyId].region === 'underground', 'occupant burrowed').toBe(true)
    expect(root.querySelector('[data-modebanner="magic"]'), 'cast completed (left magic mode)').toBeNull()
  })

  it('Craterize: clicking the occupied target site destroys it', () => {
    const g = sweepBoardBase()
    GSETUPS['Craterize'].setup(g) // discards a site (extra cost) + target site at (2,2)
    occupy(g, 2, 2)
    cinject(g, 0, 'Craterize')
    const h = new GameHarness(g).mount(); active = h
    const root = h.container
    h.click(root.querySelector('[data-hand][data-card="Craterize"]') as HTMLElement); h.rerender()
    const sitesBefore = Object.keys(g.sites).length
    const rubbleBefore = Object.values(g.sites).filter((s) => s.isRubble).length
    const drift0 = h.drifts.length
    h.click(root.querySelector('[data-sq="2,2"]') as HTMLElement); h.rerender()
    // Craterize is a printed-area damage spell → its cast is held behind the
    // area-damage confirmation panel; commit it.
    const cast = root.querySelector('[data-modebanner="areaConfirm"] [data-confirm="1"]') as HTMLElement | null
    if (cast) { h.click(cast); h.rerender() }
    const destroyed =
      Object.keys(g.sites).length < sitesBefore ||
      Object.values(g.sites).filter((s) => s.isRubble).length > rubbleBefore
    expect(h.drifts.length, 'no engine drift').toBe(drift0)
    expect(destroyed, 'target site destroyed').toBe(true)
  })
})

// Regression (Burnt Offering): a loose artifact's chip covers part of its square. While a SITE was being
// picked, a click on that chip was swallowed — the artifact wasn't a candidate, and its handler had
// already stopped the click from reaching the square — so the site looked impossible to choose.
describe('site pick on a site that holds a loose artifact — the artifact chip is not a dead spot', () => {
  it("a Desert's reactivated Genesis picks the site under a Makeshift Barricade when the Barricade is clicked", () => {
    const t = puzzleById('puzzle:burnt-offering')!.build()
    const g = t.g
    const h = new GameHarness(g).mount(); active = h
    const root = h.container
    h.click(root.querySelector('[data-hand][data-card="Shifting Sands"]') as HTMLElement); h.rerender()
    h.click(root.querySelector('[data-sq="1,1"]') as HTMLElement); h.rerender()
    expect(g.prompts[0]?.kind, 'Shifting Sands reactivates the Vast Desert, which asks for a site').toBe('chooseTargets')
    // the prompt says WHICH Desert is firing and the board marks it as the source, so the pick reads as
    // "what does it hit", not "which Desert" — a click on the Desert itself scorches the Desert's own site
    expect(g.prompts[0].title).toContain("Shifting Sands reactivates Vast Desert's Genesis")
    const desert = Object.values(g.sites).find((s) => s.name === 'Vast Desert')!
    expect(g.prompts[0].data.sourceSite).toBe(desert.id)
    const src = root.querySelector('[data-sq="2,2"]') as HTMLElement
    expect(src.classList.contains('prompt-source'), 'the firing Desert is marked on the board').toBe(true)
    expect(src.querySelector('[data-srcflag]')?.textContent).toBe('Vast Desert: Genesis firing')
    expect(root.querySelectorAll('.prompt-source').length, 'only the source is marked').toBe(1)
    expect(root.querySelector('[data-promptbox="chooseTargets"]')?.textContent).toContain("Vast Desert's own site counts as nearby")
    const wall = Object.values(g.artifacts).find((a) => a.name === 'Makeshift Barricade')!
    const chip = root.querySelector(`[data-artifact="${wall.id}"]`) as HTMLElement | null
    expect(chip, 'the Barricade is drawn on its site').not.toBeNull()
    const drift0 = h.drifts.length
    h.click(chip!); h.rerender()
    expect(h.drifts.length, 'no engine drift').toBe(drift0)
    expect(g.prompts.length, 'the click chose the site beneath the Barricade').toBe(0)
    // 1 + 1 on the two minions is only 2 at once, so the Barricade prevents it and stands
    expect(Object.values(g.artifacts).some((a) => a.name === 'Makeshift Barricade')).toBe(true)
    expect(g.winner).toBeNull()
  })

  it("picking the Desert's own site is still legal and scorches the minions on it; the mark goes when the prompt does", () => {
    const t = puzzleById('puzzle:burnt-offering')!.build()
    const g = t.g
    const h = new GameHarness(g).mount(); active = h
    const root = h.container
    h.click(root.querySelector('[data-hand][data-card="Shifting Sands"]') as HTMLElement); h.rerender()
    h.click(root.querySelector('[data-sq="1,1"]') as HTMLElement); h.rerender()
    const bears = Object.values(g.units).find((u) => u.name === 'Brown Bears')!
    h.click(root.querySelector('[data-sq="2,2"]') as HTMLElement); h.rerender()
    expect(g.prompts.length).toBe(0)
    expect(bears.damage).toBe(1)
    expect(root.querySelector('.prompt-source')).toBeNull()
    expect(root.querySelector('[data-srcflag]')).toBeNull()
  })
})
