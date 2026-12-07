// Two bot habits from games with Aerator Siege vs Fire Necromancer (Siege 5th), 6–7 Dec 2026:
//  · Gift of the Serpent was cast on minions that then didn't attack, just to cycle it for its card draw.
//    It is a combat trick: the bot now casts it only on a minion that can attack an enemy unit this turn.
//  · a Skeleton pushed a Rolling Boulder down a column for 4 damage to the Interrogator; it came to a stop on
//    the Interrogator's square, and the Interrogator later pushed it back up the column to finish the
//    Necromancer. The bot now sees a Boulder lying where an enemy unit stands as a threat to it.
import { describe, it, expect } from 'vitest'
import { newGame, keepBoth, fillSites, waiveThreshold, summonCard, injectToHand, giveMana } from './helpers'
import { avatarOf, expandActions, evaluate, explainEval, boulderThreat, DEFAULT_WEIGHTS, unusedLethalGrants, type ArtifactState, type GameState } from '../src'
import '../src/cards/scripts/index'

function board(): GameState {
  const g = newGame(); keepBoth(g); fillSites(g); waiveThreshold(g, 0); g.turn = 5
  return g
}
function groundArtifact(g: GameState, name: string, x: number, y: number): ArtifactState {
  const cardId = `ctest${g.nextId++}`
  g.cards[cardId] = { id: cardId, name, owner: 0 }
  const id = `atest${g.nextId++}`
  g.artifacts[id] = { id, cardId, name, conjuredBy: 0, x, y, region: 'surface', carriedBy: null, tapped: false }
  return g.artifacts[id]
}

describe('Gift of the Serpent is a combat trick', () => {
  it('is cast only on a minion that can attack an enemy unit this turn, never just to draw', () => {
    const g = board(); giveMana(g, 0, 10)
    const gift = injectToHand(g, 0, 'Gift of the Serpent')
    waiveThreshold(g, 0)
    const fighter = summonCard(g, 0, 'Bone Jumble', 1, 1); fighter.enteredTurn = -1
    const fresh = summonCard(g, 0, 'Bone Jumble', 3, 1) // entered this turn: can't attack
    const tired = summonCard(g, 0, 'Bone Jumble', 0, 0); tired.enteredTurn = -1; tired.tapped = true
    const lonely = summonCard(g, 0, 'Bone Jumble', 4, 0); lonely.enteredTurn = -1 // ready, but nothing in reach
    summonCard(g, 1, 'Bone Jumble', 1, 2) // an enemy the fighter can step to and attack
    for (const u of [avatarOf(g, 0), avatarOf(g, 1)]) { u.x = u.controller === 0 ? 4 : 0; u.y = 3 }
    const casts = expandActions(g, 0, {}).filter((c) => c.action.t === 'castSpell' && c.action.cardId === gift)
    const on = casts.map((c) => ((c.action as any).targets ?? []).join(','))
    expect(on).toContain(fighter.id)
    expect(on).not.toContain('')
    for (const u of [fresh, tired, lonely]) expect(on).not.toContain(u.id)
  })

  it('a Lethal grant left unused at end of turn is counted, and one used in an attack is not', () => {
    const g = board()
    const u = summonCard(g, 0, 'Bone Jumble', 1, 1); u.enteredTurn = -1
    u.modifiers.push({ kind: 'keyword', keyword: 'lethal', duration: 'endOfTurn', turn: g.turn, sourcePlayer: 0 })
    expect(unusedLethalGrants(g, 0)).toBe(1)
    u.tapped = true // it attacked
    expect(unusedLethalGrants(g, 0)).toBe(0)
  })

  it('Lethal until end of turn adds nothing to a minion’s worth', () => {
    const g = board()
    const u = summonCard(g, 0, 'Bone Jumble', 1, 1); u.enteredTurn = -1
    const before = evaluate(g, 0)
    u.modifiers.push({ kind: 'keyword', keyword: 'lethal', duration: 'endOfTurn', turn: g.turn, sourcePlayer: 0 })
    expect(evaluate(g, 0)).toBeCloseTo(before, 6)
  })
})

describe('a Rolling Boulder belongs to whoever stands on it', () => {
  // the game position: the Boulder at rest on the enemy Avatar's square, my Avatar up the same column
  function column(): GameState {
    const g = board()
    const mine = avatarOf(g, 1), theirs = avatarOf(g, 0)
    mine.x = 2; mine.y = 3; mine.life = 6
    theirs.x = 2; theirs.y = 0
    for (const u of Object.values(g.units)) if (!u.isAvatar) delete g.units[u.id]
    return g
  }

  it('lying on the enemy Avatar’s square in line with my Avatar, it counts against me', () => {
    const g = column()
    const before = evaluate(g, 1)
    groundArtifact(g, 'Rolling Boulder', 2, 0)
    expect(boulderThreat(g, 0, DEFAULT_WEIGHTS), 'the enemy has a push that hits my Avatar').toBeGreaterThan(0)
    expect(explainEval(g, 1).terms.boulder).toBeLessThan(0)
    expect(evaluate(g, 1)).toBeLessThan(before)
  })

  it('a push that would finish an Avatar at death’s door is worth the game', () => {
    const g = column()
    const mine = avatarOf(g, 1); mine.life = 0; mine.deathsDoor = true
    groundArtifact(g, 'Rolling Boulder', 2, 0)
    expect(boulderThreat(g, 0, DEFAULT_WEIGHTS)).toBeGreaterThanOrEqual(DEFAULT_WEIGHTS.win / 2)
  })

  it('a Boulder nobody stands on, or one whose only push hits the pusher’s own side, threatens nothing', () => {
    const g = column()
    groundArtifact(g, 'Rolling Boulder', 0, 1)
    expect(boulderThreat(g, 0, DEFAULT_WEIGHTS)).toBe(0)
    expect(boulderThreat(g, 1, DEFAULT_WEIGHTS)).toBe(0)
  })

  it('lying where my unit stands, in line with an enemy minion it would kill, it counts for me', () => {
    const g = column()
    summonCard(g, 1, 'Bone Jumble', 0, 2)
    summonCard(g, 0, 'Bone Jumble', 3, 2)
    groundArtifact(g, 'Rolling Boulder', 0, 2)
    expect(boulderThreat(g, 1, DEFAULT_WEIGHTS)).toBeGreaterThan(0)
    expect(explainEval(g, 1).terms.boulder).toBeGreaterThan(0)
  })
})
