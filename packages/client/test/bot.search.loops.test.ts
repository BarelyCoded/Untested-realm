// From a game with Aerator Siege vs Air/Earth Archimago (Siege 6th), 7 Dec 2026, and one vs Fire Necromancer
// (Siege 5th) the night before. The computer's turn plans were padded with moves that change nothing:
//  · turn 12 vs the Archimago: its echo opened and cancelled, over and over, up to the plan's depth cap.
//    A plan cut off at the cap was scored more kindly than a turn that ended on its own, so the padded plan
//    won, and with it the wrong site (Heirloom Lost with nothing to follow, the hand stuck on Earth).
//    Now a cut-off plan is scored like any other turn end, and a plan that comes back to a position it has
//    already been in this turn stops there.
//  · turn 19 vs the Necromancer: the game already lost, every option worth the same, a Vile Imp dropped
//    its Torshammar Trinket and picked it up again before ending the turn. A tie now goes to ending the turn.
// Each fixture is that game's replay up to the computer's first move of the turn.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGame, applyAction, type GameState, type Action, type PlayerId } from '@sorcery/shared'
import { searchBotAction, searchBotNeedsToAct, resetSearchState, DEFAULT_SEARCH, type SearchConfig } from '../src/bot_search'

// bounded by nodes, not the clock, so the run is the same on a slow machine
const CFG: SearchConfig = { ...DEFAULT_SEARCH, timeBudgetMs: 120_000 }
afterEach(() => { vi.restoreAllMocks(); resetSearchState() })

function load(name: string): { g: GameState; bot: PlayerId } {
  const f = JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8'))
  const r = f.replay
  const g = createGame(r.decks, r.names, r.seed, r.firstPlayer, r.clock, { secondSeer: r.secondSeer }) as GameState
  for (const { seat, action } of r.actions) applyAction(g, seat, action)
  expect(g.turn, 'the fixture ends at the turn in question').toBe(f.turn)
  return { g, bot: f.botSeat }
}

/** what a position is, leaving out what a do-nothing move still changes (the log, counters, captions) */
const position = (g: GameState) => JSON.stringify({ units: g.units, sites: g.sites, artifacts: g.artifacts, players: g.players, auras: (g as { auras?: unknown }).auras })

/** the bot plays its turn out: every action it took, and the position before each main-phase one */
function playTurn(g: GameState, bot: PlayerId): { acts: Action[]; seen: string[] } {
  let s = 11
  vi.spyOn(Math, 'random').mockImplementation(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff })
  resetSearchState()
  const turn = g.turn, acts: Action[] = [], seen: string[] = []
  for (let i = 0; i < 60 && g.turn === turn && g.winner === null; i++) {
    const seat = ([0, 1] as PlayerId[]).find((x) => searchBotNeedsToAct(g, x))
    if (seat === undefined) break
    if (seat !== bot) { const p = g.prompts[0]; if (!p) break; applyAction(g, seat, { t: 'prompt', promptId: p.id, choice: p.kind === 'defend' ? [] : null } as Action); continue }
    if (g.phase === 'main' && !g.prompts[0]) seen.push(position(g))
    const a = searchBotAction(g, bot, CFG)
    acts.push(a)
    if (!applyAction(g, bot, a).ok) break
  }
  return { acts, seen }
}

describe('the planner does not go round in circles', () => {
  it('an ability is not opened and cancelled to pad the turn (Archimago, turn 12)', () => {
    const { g, bot } = load('archimago-echo-loop.replay.json')
    const { acts, seen } = playTurn(g, bot)
    const line = acts.map((a) => a.t).join(' > ')
    expect(new Set(seen).size, `no position twice: ${line}`).toBe(seen.length)
    expect(acts.filter((a) => a.t === 'activate').length, line).toBe(0)
    expect(acts[acts.length - 1].t).toBe('endTurn')
  }, 240_000)

  it('with nothing to gain, a carried relic is not dropped and picked up again (Necromancer, turn 19)', () => {
    const { g, bot } = load('necromancer-trinket-fiddle.replay.json')
    const { acts } = playTurn(g, bot)
    expect(acts.filter((a) => a.t === 'drop' || a.t === 'pickUp'), acts.map((a) => a.t).join(' > ')).toEqual([])
    expect(acts[acts.length - 1].t).toBe('endTurn')
  }, 240_000)
})
