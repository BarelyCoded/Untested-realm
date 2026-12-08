// Aerator Siege vs Earth/Water Elementalist (Siege 2nd), 7 Dec 2026: the computer's Avatar stood on its
// back row while two Sissi Marksmen shot it across the bottom edge of the realm, turn after turn, each hit
// also paying the Interrogator 3 life or a spell. One step along the row would have taken it out of both
// lines. Three things were missing:
//  · the computer never listed a Ranged shot as a move, so it never fired one and never expected yours;
//  · nothing in its scoring said "a shooter is aimed at my Avatar";
//  · a step by the Avatar was always scored as wandering off instead of playing a site.
import { describe, it, expect } from 'vitest'
import { newGame, keepBoth, fillSites, summonCard, act } from './helpers'
import { avatarOf, expandActions, explainEval, DEFAULT_WEIGHTS, type GameState, type PlayerId, type UnitState } from '../src'
import '../src/cards/scripts/index'

function board(first: PlayerId = 0): GameState {
  const g = newGame(42, first); keepBoth(g); fillSites(g); g.turn = 5
  avatarOf(g, 0).x = 4; avatarOf(g, 0).y = 0
  avatarOf(g, 1).x = 2; avatarOf(g, 1).y = 3
  return g
}
function ready(u: UnitState): UnitState { u.enteredTurn = -1; return u }
const shots = (g: GameState, player: PlayerId, u: UnitState): string[] =>
  expandActions(g, player, {}).filter((c) => c.action.t === 'activate' && c.action.ability === 'ranged' && c.action.sourceId === u.id)
    .map((c) => (c.action as any).extra.direction).sort()

describe('the computer fires its Ranged minions', () => {
  it('lists a shot that hits something, and none that flies into nothing', () => {
    const g = board()
    const archer = ready(summonCard(g, 0, 'Kite Archer', 1, 1))
    summonCard(g, 1, 'Bone Jumble', 1, 2)
    expect(shots(g, 0, archer)).toEqual(['n'])
  })

  it('lists a Sissi Marksmen shot across the bottom edge, which an ordinary archer does not have', () => {
    const g = board()
    const sissi = ready(summonCard(g, 0, 'Sissi Marksmen', 2, 0))
    expect(shots(g, 0, sissi)).toEqual(['s'])
    const h = board()
    const archer = ready(summonCard(h, 0, 'Kite Archer', 2, 0))
    expect(shots(h, 0, archer)).toEqual([])
  })
})

describe('a shooter aimed at an Avatar is counted', () => {
  const w = DEFAULT_WEIGHTS
  const fire = (g: GameState, me: PlayerId) => explainEval(g, me).terms.lineOfFire ?? 0

  it('against me when its shot lands on my Avatar, less when it is one step from a line, not at all out of reach', () => {
    const aimed = board(); summonCard(aimed, 0, 'Sissi Marksmen', 2, 0)
    const near = board(); summonCard(near, 0, 'Sissi Marksmen', 3, 0)
    const far = board(); summonCard(far, 0, 'Sissi Marksmen', 4, 1)
    expect(fire(aimed, 1)).toBeLessThanOrEqual(-w.lineOfFire * 2) // 2 damage a turn, more with the Interrogator's tax
    expect(fire(near, 1)).toBeCloseTo(fire(aimed, 1) * w.lineOfFireReaim)
    expect(fire(far, 1)).toBe(0)
  })

  it('by the flight of the shot: an ordinary archer on the far row is no threat', () => {
    const g = board(); summonCard(g, 0, 'Kite Archer', 2, 0)
    expect(fire(g, 1)).toBe(0)
    const close = board(); summonCard(close, 0, 'Kite Archer', 2, 2)
    expect(fire(close, 1)).toBeLessThan(0)
  })

  it('for me when my shooter is aimed at the enemy Avatar', () => {
    const g = board(); summonCard(g, 0, 'Sissi Marksmen', 2, 0)
    expect(fire(g, 0)).toBeGreaterThan(0)
    expect(fire(g, 0)).toBeLessThan(-fire(g, 1)) // being shot weighs more than shooting
  })

  it('and far more once my Avatar is at death\'s door', () => {
    const g = board(); summonCard(g, 0, 'Sissi Marksmen', 2, 0)
    const before = fire(g, 1)
    avatarOf(g, 1).deathsDoor = true
    expect(fire(g, 1)).toBeLessThan(before - w.lineOfFireDeathsDoor + 1)
  })
})

describe('a step out of a line of fire is not wandering', () => {
  const step = (g: GameState) => act(g, 1, { t: 'moveAttack', unitId: avatarOf(g, 1).id, path: [{ x: 3, y: 3, region: 'surface' }] } as any)

  it('the Avatar pays the wander penalty for a step with no shooter about', () => {
    const g = board(1)
    step(g)
    expect(explainEval(g, 1).terms.avatarWander).toBeLessThan(0)
  })

  it('and not when the step took it out of a Sissi Marksmen\'s line', () => {
    const g = board(1)
    summonCard(g, 0, 'Sissi Marksmen', 2, 0)
    const stay = explainEval(g, 1)
    step(g)
    const moved = explainEval(g, 1)
    expect(moved.terms.avatarWander).toBeUndefined()
    expect(moved.terms.lineOfFire ?? 0).toBeGreaterThan(stay.terms.lineOfFire ?? 0)
  })

  it('but still when it steps INTO a line', () => {
    const g = board(1)
    summonCard(g, 0, 'Sissi Marksmen', 3, 0)
    step(g)
    expect(explainEval(g, 1).terms.avatarWander).toBeLessThan(0)
  })
})
