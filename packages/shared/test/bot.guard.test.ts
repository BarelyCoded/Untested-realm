// Who guards the computer's Avatar. From games of 8 Dec 2026: in one, five of six attacks on its Avatar
// found its minions standing next to it, tapped, because they had attacked on its own turn. Only an
// untapped minion can answer "Tap defenders?", and any that can reach the fight may (not only one on the
// Avatar's square). The evaluation counted any minion on the Avatar's square as a guard.
import { describe, it, expect } from 'vitest'
import { newGame, keepBoth, fillSites, summonCard } from './helpers'
import { avatarOf, explainEval, guardConduct, cloneState, DEFAULT_WEIGHTS, type GameState } from '../src'
import '../src/cards/scripts/index'

function board(): GameState {
  const g = newGame(); keepBoth(g); fillSites(g); g.turn = 5
  avatarOf(g, 0).x = 2; avatarOf(g, 0).y = 0
  avatarOf(g, 1).x = 2; avatarOf(g, 1).y = 3
  return g
}
const undefended = (g: GameState, w = DEFAULT_WEIGHTS) => explainEval(g, 0, w).terms.avatarUndefended ?? 0

describe('the Avatar’s guard', () => {
  it('no minion near it: undefended', () => {
    expect(undefended(board())).toBeLessThan(0)
  })

  it('an untapped minion on its square guards it; tapped, it does not', () => {
    const g = board()
    const guard = summonCard(g, 0, 'Bone Jumble', 2, 0)
    expect(undefended(g)).toBe(0)
    guard.tapped = true
    expect(undefended(g)).toBeLessThan(0)
  })

  it('an untapped minion one step away guards it too; two steps away, or diagonal, does not', () => {
    const g = board()
    const guard = summonCard(g, 0, 'Bone Jumble', 2, 1)
    expect(undefended(g)).toBe(0)
    guard.x = 3; guard.y = 1
    expect(undefended(g)).toBeLessThan(0)
    guard.x = 2; guard.y = 2
    expect(undefended(g)).toBeLessThan(0)
  })

  it('the old rule (any minion on its square) is still there for comparison runs', () => {
    const g = board()
    const old = { ...DEFAULT_WEIGHTS, guardMustBeReady: 0 }
    summonCard(g, 0, 'Bone Jumble', 2, 0).tapped = true
    expect(undefended(g, old)).toBe(0)
  })
})

describe('guards are judged as the turn ends', () => {
  it('a guard that attacked this turn is charged, although it is untapped again in the position scored later', () => {
    const ended = board()
    summonCard(ended, 0, 'Bone Jumble', 2, 0).tapped = true // it attacked: tapped through the opponent's turn
    const later = cloneState(ended)
    for (const u of Object.values(later.units)) u.tapped = false // my next turn: everything untaps
    expect(undefended(later)).toBe(0)
    expect(guardConduct(ended, later, 0)).toBe(undefended(ended))
    expect(guardConduct(ended, later, 0)).toBeLessThan(0)
  })

  it('nothing extra when the guard stayed home, or when the later position is undefended anyway', () => {
    const ended = board()
    const guard = summonCard(ended, 0, 'Bone Jumble', 2, 0)
    expect(guardConduct(ended, cloneState(ended), 0)).toBe(0)
    guard.tapped = true
    const later = cloneState(ended)
    delete later.units[guard.id] // it died on the opponent's turn: the later position already says "undefended"
    expect(guardConduct(ended, later, 0)).toBe(0)
  })
})

// The Imposter's masks are a supply: each Avatar in its collection can be worn once. Putting one on had no
// price, so a mask that would be knocked off before it did anything scored the same as keeping it.
import { createGame, featuredDecks, metaDecks, spareMasks, applyAction } from '../src'

describe('an Imposter’s unused masks have a value', () => {
  it('each mask left in the collection counts, and putting one on spends it', () => {
    const deck = [...metaDecks, ...featuredDecks].find((d) => d.avatar === 'Imposter')!
    const g = createGame([deck, deck], ['A', 'B'], 7, 0)
    applyAction(g, 0, { t: 'keepHand' }); applyAction(g, 1, { t: 'keepHand' })
    const n = spareMasks(g, 0)
    expect(n).toBeGreaterThan(0)
    expect(explainEval(g, 0).terms.imposterMaskSpare ?? 0).toBe(0) // both sides hold the same supply
    const banned = g.players[1].collection
    g.players[1].collection = {} // the other Imposter has none left
    expect(explainEval(g, 0).terms.imposterMaskSpare).toBe(DEFAULT_WEIGHTS.imposterMaskSpare * n)
    g.players[1].collection = banned
  })
})
