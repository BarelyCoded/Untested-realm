// Aerator Siege vs Fire Pathfinder (Siege 1st), 8 Dec 2026, turn 5: the computer cast Redcap Powries
// ("Charge. If Redcap Powries haven't attacked by the end of your turn, they die.") three squares from
// anything of mine, and they died at the end of the turn: a card and three mana for nothing. Its look-ahead
// assumed its own later turns would waste them the same way, so getting rid of them now scored better than
// holding them. The computer now casts them only where they have something to attack that turn.
import { describe, it, expect } from 'vitest'
import { newGame, keepBoth, waiveThreshold, summonCard, injectToHand, giveMana, placeSite } from './helpers'
import { avatarOf, expandActions, castWastesMinion, type Action, type GameState } from '../src'
import '../src/cards/scripts/index'

/** my sites up column 2 (rows 0–2), the enemy's site and Avatar on row 3 */
function board(): { g: GameState; redcap: string } {
  const g = newGame(); keepBoth(g); g.turn = 5
  for (const y of [0, 1, 2]) placeSite(g, 0, 'Rustic Village', 2, y)
  placeSite(g, 0, 'Rustic Village', 0, 0)
  placeSite(g, 1, 'Rustic Village', 2, 3)
  avatarOf(g, 0).x = 2; avatarOf(g, 0).y = 0
  avatarOf(g, 1).x = 2; avatarOf(g, 1).y = 3
  g.players[0].hand = []
  giveMana(g, 0, 5); waiveThreshold(g, 0)
  return { g, redcap: injectToHand(g, 0, 'Redcap Powries') }
}
const castSquares = (g: GameState, cardId: string): string[] =>
  expandActions(g, 0, {}).filter((c) => c.action.t === 'castSpell' && c.action.cardId === cardId)
    .map((c) => { const at = (c.action as any).at; return `${at.x},${at.y}` }).sort()

describe('Redcap Powries are cast only where they can attack this turn', () => {
  it('offered next to the enemy, not at the back', () => {
    const { g, redcap } = board()
    expect(castSquares(g, redcap)).toEqual(['2,2']) // one step from the enemy site and Avatar
  })

  it('not offered at all with nothing in reach', () => {
    const { g, redcap } = board()
    delete g.sites[Object.values(g.sites).find((s) => s.x === 2 && s.y === 2)!.id] // a gap: row 3 is out of reach
    expect(castSquares(g, redcap)).toEqual([])
  })

  it('an enemy minion that walked up counts', () => {
    const { g, redcap } = board()
    delete g.sites[Object.values(g.sites).find((s) => s.x === 2 && s.y === 2)!.id]
    summonCard(g, 1, 'Bone Jumble', 2, 1)
    expect(castSquares(g, redcap)).toEqual(['2,0', '2,1'])
  })

  it('an ordinary minion is offered everywhere as before', () => {
    const { g } = board()
    const jumble = injectToHand(g, 0, 'Bone Jumble')
    expect(castSquares(g, jumble)).toEqual(['0,0', '2,0', '2,1', '2,2'])
  })

  it('castWastesMinion says the same for one cast (the Fast computer asks it)', () => {
    const { g, redcap } = board()
    const cast = (x: number, y: number): Action => ({ t: 'castSpell', cardId: redcap, casterId: avatarOf(g, 0).id, at: { x, y, region: 'surface' } })
    expect(castWastesMinion(g, 0, cast(2, 0))).toBe(true)
    expect(castWastesMinion(g, 0, cast(2, 2))).toBe(false)
    const jumble = injectToHand(g, 0, 'Bone Jumble')
    expect(castWastesMinion(g, 0, { ...cast(2, 0), cardId: jumble } as Action)).toBe(false)
  })
})
