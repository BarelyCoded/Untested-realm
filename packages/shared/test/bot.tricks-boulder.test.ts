// Bot habits from games with Aerator Siege vs Fire Necromancer (Siege 5th) and Air/Earth Archimago (Siege 6th),
// 6–7 Dec 2026:
//  · Gift of the Serpent was cast on minions that then didn't attack, just to cycle it for its card draw.
//    It is a combat trick: the bot now casts it only on a minion that can attack an enemy unit this turn.
//  · a Skeleton pushed a Rolling Boulder down a column for 4 damage to the Interrogator; it came to a stop on
//    the Interrogator's square, and the Interrogator later pushed it back up the column to finish the
//    Necromancer. The bot now sees a Boulder lying where an enemy unit stands as a threat to it.
//  · that threat counted as the game lost whenever its own Avatar was at death's door, so the Archimago
//    rolled its Boulder over empty squares, away from every unit that could later walk up to it, rather than
//    kill one. A push still pending is the game only when the Avatar has no step out of the Boulder's path.
import { describe, it, expect } from 'vitest'
import { newGame, keepBoth, fillSites, waiveThreshold, summonCard, injectToHand, giveMana } from './helpers'
import { avatarOf, expandActions, evaluate, explainEval, boulderThreat, bestBoulderPush, DEFAULT_WEIGHTS, unusedLethalGrants, type ArtifactState, type GameState } from '../src'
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

  it('the best push names the direction that hits the enemy, and a ready push needs an untapped unit there', () => {
    const g = column()
    const pusher = summonCard(g, 1, 'Bone Jumble', 1, 2); pusher.enteredTurn = -1
    summonCard(g, 0, 'Bone Jumble', 3, 2) // east of it, in the same row
    groundArtifact(g, 'Rolling Boulder', 1, 2)
    const push = bestBoulderPush(g, 1, DEFAULT_WEIGHTS, { ready: true })
    expect(push).toMatchObject({ pusherId: pusher.id, dir: 'e' })
    pusher.tapped = true
    expect(bestBoulderPush(g, 1, DEFAULT_WEIGHTS, { ready: true }), 'tapped: it can’t push now').toBeNull()
    expect(bestBoulderPush(g, 1, DEFAULT_WEIGHTS)?.dir, 'but the push is still there for its next turn').toBe('e')
  })

  it('aimed at my Avatar at death’s door: a threat to answer when it can step out of the line, the game when it can’t', () => {
    const g = column()
    const mine = avatarOf(g, 1); mine.life = 0; mine.deathsDoor = true
    groundArtifact(g, 'Rolling Boulder', 2, 0) // under the enemy Avatar, my Avatar up the column at 2,3
    const free = explainEval(g, 1).terms.boulder
    expect(free, 'a threat').toBeLessThan(0)
    expect(free, 'but nowhere near the game').toBeGreaterThan(-1000)
    // hem my Avatar in: no site to either side, so its only step is down the Boulder's own path
    for (const s of Object.values(g.sites)) if (s.y === 3 && (s.x === 1 || s.x === 3)) delete g.sites[s.id]
    expect(explainEval(g, 1).terms.boulder, 'no step out').toBeLessThan(-DEFAULT_WEIGHTS.win / 4)
  })
})
