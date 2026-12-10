// An attacker held back because threatening the enemy Avatar scored higher than hitting something. From a
// game with Aerator Siege against Fire Necromancer (Siege 5th), 7 Dec 2026, turn 7: Gibbous Nightgaunts stood
// in the void one step from the Necromancer, with an unguarded Wuthering Heights beside it. The user sent it
// at the Necromancer (3 damage, and 3 more life for the Interrogator); the computer, playing the same
// position, ended its turn with the Nightgaunts untouched.
// The Interrogator's reward for a minion in reach of the enemy Avatar (interrogatorAggression, on top of
// foeAvatarThreatened) was 26 a point of power, and a point of damage pays about 24. Hitting the site moves
// the Nightgaunts onto it, two steps from the Necromancer and so out of reach, so the hit cost more than it
// earned and standing still won. The reward is now 12 a point: a threat is worth half the hit it promises.
// The fixture is that game's replay up to turn 7, after Stygian Archers and the turn's site.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGame, applyAction, expandActions, evaluate, avatarOf, DEFAULT_WEIGHTS, type GameState, type Action, type PlayerId } from '@sorcery/shared'
import { searchBotAction, searchBotNeedsToAct, resetSearchState, DEFAULT_SEARCH, type SearchConfig } from '../src/bot_search'

// bounded by nodes, not the clock, so the run is the same on a slow machine
const CFG: SearchConfig = { ...DEFAULT_SEARCH, timeBudgetMs: 120_000 }
afterEach(() => { vi.restoreAllMocks(); resetSearchState() })

function position(): { g: GameState; bot: PlayerId; turn: number } {
  const f = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'aerator-held-back-attacker.replay.json'), 'utf8'))
  const r = f.replay
  const g = createGame(r.decks, r.names, r.seed, r.firstPlayer, r.clock, { secondSeer: r.secondSeer }) as GameState
  for (const { seat, action } of r.actions) applyAction(g, seat, action)
  expect(g.turn).toBe(f.turn)
  return { g, bot: f.botSeat as PlayerId, turn: f.turn }
}
const nightgaunts = (g: GameState, bot: PlayerId) => Object.values(g.units).find((u) => u.controller === bot && u.name === 'Gibbous Nightgaunts')!

/** play the computer's turn out; the other seat sends no defender and declines every other prompt */
function playTurn(g: GameState, bot: PlayerId, turn: number, cfg: SearchConfig): Action[] {
  let s = 11
  vi.spyOn(Math, 'random').mockImplementation(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff })
  resetSearchState()
  const acts: Action[] = []
  for (let i = 0; i < 60 && g.turn === turn && g.winner === null; i++) {
    const seat = ([0, 1] as PlayerId[]).find((x) => searchBotNeedsToAct(g, x))
    if (seat === undefined) break
    if (seat !== bot) { const p = g.prompts[0]; if (!p) break; applyAction(g, seat, { t: 'prompt', promptId: p.id, choice: p.kind === 'defend' ? [] : null } as Action); continue }
    const a = searchBotAction(g, bot, cfg)
    acts.push(a)
    if (!applyAction(g, bot, a).ok) break
  }
  return acts
}

describe('an attacker in reach of the enemy Avatar', () => {
  it('scores higher after hitting the unguarded site than standing in reach', () => {
    const { g, bot } = position()
    const ng = nightgaunts(g, bot)
    expect(ng.tapped, 'the Nightgaunts are ready').toBe(false)
    const hit = expandActions(g, bot, {}).find((c) => c.action.t === 'moveAttack' && c.action.unitId === ng.id && !!c.action.attack?.site && !c.next.prompts.length)
    expect(hit, 'an unguarded site is in reach').toBeTruthy()
    const life = (s: GameState) => avatarOf(s, bot === 0 ? 1 : 0).life ?? 0
    expect(life(hit!.next), 'the hit takes 3 life').toBe(life(g) - 3)
    expect(evaluate(hit!.next, bot, DEFAULT_WEIGHTS)).toBeGreaterThan(evaluate(g, bot, DEFAULT_WEIGHTS))
    // the old reward: standing still outscored the hit
    const old = { ...DEFAULT_WEIGHTS, interrogatorAggression: 20 }
    expect(evaluate(hit!.next, bot, old)).toBeLessThan(evaluate(g, bot, old))
  })

  it('is sent in, not left standing (Aerator Siege, turn 7)', () => {
    const { g, bot, turn } = position()
    const id = nightgaunts(g, bot).id
    const acts = playTurn(g, bot, turn, CFG)
    expect(g.turn, 'it ended its turn').toBe(turn + 1)
    const attacks = acts.filter((a) => a.t === 'moveAttack' && a.unitId === id && !!a.attack)
    expect(attacks, `after ${acts.map((a) => a.t).join(' > ')}`).not.toHaveLength(0)
  }, 240_000)

  it('was left standing under the old reward', () => {
    const { g, bot, turn } = position()
    const id = nightgaunts(g, bot).id
    const acts = playTurn(g, bot, turn, { ...CFG, weights: { ...DEFAULT_WEIGHTS, interrogatorAggression: 20 } })
    expect(acts.filter((a) => a.t === 'moveAttack' && a.unitId === id && !!a.attack), `after ${acts.map((a) => a.t).join(' > ')}`).toHaveLength(0)
  }, 240_000)
})
