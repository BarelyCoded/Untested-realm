// Two habits of the Thinking computer found in games of 8 Dec 2026.
//
// 1. A win it had and did not take. Playing Aerator against Fire Pathfinder, turn 21: the Pathfinder stood
//    at death's door on the square next to the computer's Interrogator, and one attack won the game. The
//    computer played Gothic Tower and Tooth Faeries and ended its turn (it won two turns later, at 0 life
//    itself). Its look-ahead had the Pathfinder walking into its own death on the next turn, so "attack and
//    win" and "end the turn" both scored as a win and the first one listed was played. A win on the board
//    now outranks a predicted one, and the modelled opponent no longer plays itself to death.
//
// 2. A mask put on to be knocked straight off. As the Imposter, turn 10, with a Sturmgeist on its square
//    and Sissi Marksmen aimed at it, it paid 3 for the Sorcerer's mask at the end of its turn; the mask fell
//    at the first hit, before the Imposter's next turn. The search scored that mask as worth nothing; the
//    end-of-turn shortcut ("use an ability that improves the position") only looked at the board before
//    the opponent's reply. It now puts a mask on only if the mask outlasts that reply.
//
// The fixtures are those games' replays up to the computer's first move of the turn.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGame, applyAction, type GameState, type Action, type PlayerId } from '@sorcery/shared'
import { searchBotAction, searchBotNeedsToAct, resetSearchState, modelledReply, DEFAULT_SEARCH, type SearchConfig } from '../src/bot_search'

// bounded by nodes, not the clock, so the run is the same on a slow machine
const CFG: SearchConfig = { ...DEFAULT_SEARCH, timeBudgetMs: 120_000 }
afterEach(() => { vi.restoreAllMocks(); resetSearchState() })

function load(name: string): { g: GameState; bot: PlayerId; turn: number } {
  const f = JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8'))
  const r = f.replay
  const g = createGame(r.decks, r.names, r.seed, r.firstPlayer, r.clock, { secondSeer: r.secondSeer }) as GameState
  for (const { seat, action } of r.actions) applyAction(g, seat, action)
  expect(g.turn).toBe(f.turn)
  return { g, bot: f.botSeat as PlayerId, turn: f.turn }
}
function pinShuffles(): void {
  let s = 11
  vi.spyOn(Math, 'random').mockImplementation(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff })
  resetSearchState()
}
/** the computer plays out its turn; the other seat declines every question it is asked */
function playTurn(g: GameState, bot: PlayerId, turn: number, cfg: SearchConfig): Action[] {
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

describe('a win on the board', () => {
  it('is taken: the Interrogator strikes the death’s-door Avatar beside it (Aerator vs Pathfinder, turn 21)', () => {
    const { g, bot } = load('aerator-win-on-board.replay.json')
    pinShuffles()
    const a = searchBotAction(g, bot, CFG)
    expect(a.t).toBe('moveAttack')
    expect(applyAction(g, bot, a).ok).toBe(true)
    expect(g.winner).toBe(bot)
  }, 120_000)

  it('was not, when a predicted win scored the same', () => {
    const { g, bot } = load('aerator-win-on-board.replay.json')
    pinShuffles()
    const a = searchBotAction(g, bot, { ...CFG, winsOnBoardFirst: false })
    applyAction(g, bot, a)
    expect(g.winner).toBe(null)
  }, 120_000)

  it('the modelled opponent does not walk its own Avatar to its death', () => {
    const { g, bot } = load('aerator-win-on-board.replay.json')
    expect(applyAction(g, bot, { t: 'endTurn' }).ok).toBe(true)
    expect(modelledReply(g, bot, { ...CFG, winsOnBoardFirst: false }).winner, 'before: it did').toBe(bot)
    expect(modelledReply(g, bot, CFG).winner).toBe(null)
  }, 120_000)
})

describe('the Imposter’s mask', () => {
  const masks = (acts: Action[]) => acts.filter((a) => a.t === 'activate' && a.ability === 'imposter:mask').length

  it('is not put on with a Sturmgeist on its square and Sissi Marksmen aimed at it (turn 10)', () => {
    const { g, bot, turn } = load('imposter-mask-under-fire.replay.json')
    pinShuffles()
    const acts = playTurn(g, bot, turn, CFG)
    expect(g.turn, 'it ended its turn').toBe(turn + 1)
    expect(masks(acts), acts.map((a) => a.t).join(' > ')).toBe(0)
  }, 240_000)

  it('was, by the end-of-turn shortcut', () => {
    const { g, bot, turn } = load('imposter-mask-under-fire.replay.json')
    pinShuffles()
    const acts = playTurn(g, bot, turn, { ...CFG, masksMustLast: false })
    expect(masks(acts), acts.map((a) => a.t).join(' > ')).toBe(1)
  }, 240_000)
})
