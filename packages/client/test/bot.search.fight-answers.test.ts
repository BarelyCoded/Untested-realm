// The Thinking computer kept its Avatar in a fight a defender had already joined (game of 9 Dec 2026,
// Fire Necromancer against Aerator).
//
// Turn 13: the Necromancer stood at death's door, Palliburrie Bats attacked it, a Skeleton stepped in to
// defend — and the computer answered "the Necromancer stays in the fight". The Bats put one point on it
// and the game was over. The position was lost either way, so both answers scored the same and the first
// one listed ("stay") was played.
//
// Turn 11: the same answer at 3 life, to a Skeleton's attack. The Necromancer took the hit, which let the
// Interrogator ask for 3 more life. A full search answers "leave" there; a search cut short only ever
// looks at the first answer on its list, and that was "stay".
//
// Now: an Avatar at death's door always leaves such a fight; the Fast computer's answer to a fight
// question (bodies in front of the Avatar, the Avatar out) is the one looked at first, so it is what a
// tie or a cut-off search plays; and the move list offers an Avatar's way out first.
//
// The fixtures are that game's replay up to the two "tap defenders?" questions.
import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGame, applyAction, expandActions, moveGenSwitches, type GameState, type Action, type PlayerId } from '@sorcery/shared'
import { searchBotAction, resetSearchState, DEFAULT_SEARCH, type SearchConfig } from '../src/bot_search'

// bounded by nodes, not the clock, so the run is the same on a slow machine
const FULL: SearchConfig = { ...DEFAULT_SEARCH, timeBudgetMs: 120_000 }
/** out of time before it starts: the answer is whatever the search falls back on */
const CUT: SearchConfig = { ...DEFAULT_SEARCH, timeBudgetMs: -1 }
afterEach(() => { moveGenSwitches.avatarLeavesFirst = true; resetSearchState() })

function load(name: string): { g: GameState; bot: PlayerId } {
  const f = JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8'))
  const r = f.replay
  const g = createGame(r.decks, r.names, r.seed, r.firstPlayer, r.clock, { secondSeer: r.secondSeer }) as GameState
  for (const { seat, action } of r.actions) applyAction(g, seat, action)
  expect(g.turn).toBe(f.turn)
  expect(g.prompts[0]?.kind).toBe('defend')
  resetSearchState()
  return { g, bot: f.botSeat as PlayerId }
}
const choice = (a: Action): unknown => (a.t === 'prompt' ? a.choice : a)
/** the computer answers "tap defenders?" and then, if asked, "does the Avatar stay?" */
function answerFight(g: GameState, bot: PlayerId, cfg: SearchConfig): { defend: unknown; stay: unknown } {
  const d = searchBotAction(g, bot, cfg)
  expect(applyAction(g, bot, d).ok).toBe(true)
  if (g.prompts[0]?.kind !== 'stayInFight') return { defend: choice(d), stay: undefined }
  const s = searchBotAction(g, bot, cfg)
  expect(applyAction(g, bot, s).ok).toBe(true)
  return { defend: choice(d), stay: choice(s) }
}
const oldWay = (cfg: SearchConfig): SearchConfig => { moveGenSwitches.avatarLeavesFirst = false; return { ...cfg, safeFightAnswers: false } }
const avatar = (g: GameState, p: PlayerId) => g.units[g.players[p].avatarUnitId]

describe('an Avatar at death\'s door, a defender in the fight', () => {
  it('leaves the fight, and the attack does not end the game', () => {
    const { g, bot } = load('necromancer-deaths-door-fight.replay.json')
    expect(avatar(g, bot).deathsDoor).toBe(true)
    const a = answerFight(g, bot, FULL)
    expect((a.defend as string[]).length).toBe(1) // the Skeleton steps in
    expect(a.stay).toBe(false)
    // the attacker's strike can only fall on the Skeleton now
    const foe = (1 - bot) as PlayerId
    for (let i = 0; i < 6 && g.prompts[0]?.player === foe; i++) expect(applyAction(g, foe, expandActions(g, foe)[0].action).ok).toBe(true)
    expect(g.winner).toBe(null)
    expect(g.units[avatar(g, bot).id]).toBeTruthy()
  }, 120_000)

  it('leaves even when the search is cut short', () => {
    const { g, bot } = load('necromancer-deaths-door-fight.replay.json')
    const a = answerFight(g, bot, CUT)
    expect((a.defend as string[]).length).toBe(1)
    expect(a.stay).toBe(false)
  }, 120_000)

  it('the old way: both answers lose, the first listed ("stay") was played', () => {
    const { g, bot } = load('necromancer-deaths-door-fight.replay.json')
    expect(answerFight(g, bot, oldWay(FULL)).stay).toBe(true)
  }, 120_000)
})

describe('an Avatar at 3 life, a defender in the fight', () => {
  it('leaves the fight on a full search', () => {
    const { g, bot } = load('necromancer-low-life-fight.replay.json')
    expect(avatar(g, bot).life).toBe(3)
    const a = answerFight(g, bot, FULL)
    expect((a.defend as string[]).length).toBe(1)
    expect(a.stay).toBe(false)
  }, 120_000)

  it('a search cut short still sends the defender and takes the Avatar out', () => {
    const { g, bot } = load('necromancer-low-life-fight.replay.json')
    const a = answerFight(g, bot, CUT)
    expect((a.defend as string[]).length).toBe(1)
    expect(a.stay).toBe(false)
  }, 120_000)

  it('the old way: a search cut short sent no defender', () => {
    const { g, bot } = load('necromancer-low-life-fight.replay.json')
    expect(answerFight(g, bot, oldWay(CUT)).defend).toEqual([])
  }, 120_000)

  it('the old way: asked only whether to stay, a search cut short stayed', () => {
    const { g, bot } = load('necromancer-low-life-fight.replay.json')
    const p = g.prompts[0]
    expect(applyAction(g, bot, { t: 'prompt', promptId: p.id, choice: p.data.candidates.slice(0, 1) }).ok).toBe(true)
    expect(g.prompts[0]?.kind).toBe('stayInFight')
    expect(choice(searchBotAction(g, bot, oldWay(CUT)))).toBe(true)
  }, 120_000)
})

describe('the move list for "does the attacked unit stay in the fight?"', () => {
  it('offers an Avatar\'s way out first', () => {
    const { g, bot } = load('necromancer-low-life-fight.replay.json')
    const p = g.prompts[0]
    applyAction(g, bot, { t: 'prompt', promptId: p.id, choice: p.data.candidates.slice(0, 1) })
    expect(g.prompts[0]?.kind).toBe('stayInFight')
    expect(expandActions(g, bot).map((c) => choice(c.action))).toEqual([false, true])
  })
})
