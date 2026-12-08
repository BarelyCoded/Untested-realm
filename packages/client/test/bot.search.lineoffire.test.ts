// The computer's Avatar in an enemy shooter's line of fire. From a game with Aerator Siege against
// Earth/Water Elementalist (Siege 2nd), 7 Dec 2026: two Sissi Marksmen on the user's back row shot the
// Elementalist across the realm's bottom edge every turn from turn 12 to turn 20, 2 damage each plus the
// Interrogator's "draw a spell unless they pay 3 life", and it never left its square. Three things hid it:
//  · the move generator never listed a Ranged shot, so the computer neither fired one (none in 76 archived
//    games) nor expected one in its model of the user's turn;
//  · a shot at a square holding several units stops to ask which one it hits, so it scored as nothing;
//  · stepping the Avatar off its square carries the "roaming" penalty, which kept the step off the shortlist.
// Now shots are moves, the evaluation counts an enemy shooter whose shot lands on the Avatar (and, for less,
// one that is a single step from such a line), and a step out of the line is not roaming.
// The fixture is that game's replay up to the computer's first move of turn 13.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGame, applyAction, avatarOf, rangedShotLands, effKeywords, type GameState, type Action, type PlayerId } from '@sorcery/shared'
import { searchBotAction, searchBotNeedsToAct, resetSearchState, DEFAULT_SEARCH, type SearchConfig } from '../src/bot_search'

// bounded by nodes, not the clock, so the run is the same on a slow machine
const CFG: SearchConfig = { ...DEFAULT_SEARCH, timeBudgetMs: 120_000 }
afterEach(() => { vi.restoreAllMocks(); resetSearchState() })

/** the enemy Ranged minions whose shot lands on `bot`'s Avatar, by the engine's own flight rule */
function shootersOn(g: GameState, bot: PlayerId): string[] {
  const av = avatarOf(g, bot)
  return Object.values(g.units)
    .filter((u) => u.controller !== bot && !u.isAvatar && effKeywords(g, u).ranged)
    .filter((u) => (['n', 's', 'e', 'w'] as const).some((d) => rangedShotLands(g, u, d).some((t) => t.id === av.id)))
    .map((u) => `${u.name}@${u.x},${u.y}`)
}

describe('the computer’s Avatar and an enemy line of fire', () => {
  it('steps out of the Sissi Marksmen’s line (Elementalist, turn 13)', () => {
    const f = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'elementalist-sissi-line.replay.json'), 'utf8'))
    const r = f.replay
    const g = createGame(r.decks, r.names, r.seed, r.firstPlayer, r.clock, { secondSeer: r.secondSeer }) as GameState
    for (const { seat, action } of r.actions) applyAction(g, seat, action)
    const bot = f.botSeat as PlayerId
    expect(g.turn).toBe(f.turn)
    expect(shootersOn(g, bot), 'both Sissi Marksmen are aimed at it as the turn starts').toHaveLength(2)

    let s = 11
    vi.spyOn(Math, 'random').mockImplementation(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff })
    resetSearchState()
    const acts: Action[] = []
    for (let i = 0; i < 60 && g.turn === f.turn && g.winner === null; i++) {
      const seat = ([0, 1] as PlayerId[]).find((x) => searchBotNeedsToAct(g, x))
      if (seat === undefined) break
      if (seat !== bot) { const p = g.prompts[0]; if (!p) break; applyAction(g, seat, { t: 'prompt', promptId: p.id, choice: p.kind === 'defend' ? [] : null } as Action); continue }
      const a = searchBotAction(g, bot, CFG)
      acts.push(a)
      if (!applyAction(g, bot, a).ok) break
    }
    expect(g.turn, 'it ended its turn').toBe(f.turn + 1)
    expect(shootersOn(g, bot), `after ${acts.map((a) => a.t).join(' > ')}`).toEqual([])
  }, 240_000)
})
