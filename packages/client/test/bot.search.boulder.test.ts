// Where the computer rolls a Rolling Boulder. Two games with Aerator Siege, 7 Dec 2026:
//  · vs Air/Earth Archimago (Siege 6th), turn 23: the Archimago, at death's door and carrying the Boulder,
//    rolled it west over empty squares. East would have killed a Bane of Aventis, south the Stygian Archers
//    that could shoot it next turn. It was avoiding every square a unit of the user's could walk up to: a
//    Boulder there, in line with its Avatar, counted as the game lost. But a unit that walks onto a Boulder
//    is tapped and can't push it until its next turn, and the Avatar could step out of the line first.
//  · vs Fire Necromancer (Siege 5th), turn 17: a Skeleton rolled the Boulder down a column to a stop on the
//    Interrogator's square, in line with the Necromancer; the Interrogator picked it up and later rolled it
//    back for the win. That roll must stay ruled out.
// Now the search has the opponent push a Boulder it stands on when that is its best turn, and a push still
// pending against an Avatar at death's door is the game only when the Avatar has no step out of its path.
// Each fixture is that game's replay up to the computer's first move of the turn.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGame, applyAction, avatarOf, type GameState, type Action, type PlayerId } from '@sorcery/shared'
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

/** the bot plays its turn out; what the log said after each of its actions */
function playTurn(g: GameState, bot: PlayerId): { acts: Action[]; said: string[] } {
  let s = 11
  vi.spyOn(Math, 'random').mockImplementation(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff })
  resetSearchState()
  const turn = g.turn, acts: Action[] = [], said: string[] = []
  for (let i = 0; i < 60 && g.turn === turn && g.winner === null; i++) {
    const seat = ([0, 1] as PlayerId[]).find((x) => searchBotNeedsToAct(g, x))
    if (seat === undefined) break
    if (seat !== bot) { const p = g.prompts[0]; if (!p) break; applyAction(g, seat, { t: 'prompt', promptId: p.id, choice: p.kind === 'defend' ? [] : null } as Action); continue }
    const a = searchBotAction(g, bot, CFG)
    const n = g.log.length
    acts.push(a)
    if (!applyAction(g, bot, a).ok) break
    said.push(g.log.slice(n).map((e) => e.msg).join(' / '))
  }
  return { acts, said }
}
const boulder = (g: GameState) => Object.values(g.artifacts).find((a) => a.name === 'Rolling Boulder')

describe('where the computer rolls a Rolling Boulder', () => {
  it('into the user’s units, not over empty squares (Archimago at death’s door, turn 23)', () => {
    const { g, bot } = load('archimago-boulder-roll.replay.json')
    const theirs = () => Object.values(g.units).filter((u) => u.controller !== bot && !u.isAvatar).length
    const before = theirs()
    const { acts, said } = playTurn(g, bot)
    const roll = said.find((m) => m.includes('The Boulder thunders'))
    expect(roll, `it pushes the Boulder: ${acts.map((a) => a.t).join(' > ')}`).toBeTruthy()
    expect(roll, 'and the push kills a unit').toMatch(/dies/)
    expect(theirs()).toBeLessThan(before)
  }, 240_000)

  it('never to a stop under the user’s Avatar, in line with its own (Necromancer, turn 17)', () => {
    const { g, bot } = load('necromancer-boulder-handover.replay.json')
    playTurn(g, bot)
    const b = boulder(g)
    const foe = avatarOf(g, (1 - bot) as PlayerId), mine = avatarOf(g, bot)
    const handed = !!b && !b.carriedBy && b.x === foe.x && b.y === foe.y && (mine.x === foe.x || mine.y === foe.y)
    expect(handed, b ? `Boulder at ${b.x},${b.y}; Interrogator at ${foe.x},${foe.y}; Necromancer at ${mine.x},${mine.y}` : 'no Boulder cast').toBe(false)
  }, 240_000)
})
