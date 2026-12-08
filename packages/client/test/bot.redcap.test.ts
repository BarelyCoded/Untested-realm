// The Fast computer and Redcap Powries ("If Redcap Powries haven't attacked by the end of your turn, they
// die."): it holds them when they would have nothing to attack, and casts them when they would.
// (The Thinking computer's rule is tested in shared/test/bot.redcap.test.ts.)
import { describe, it, expect } from 'vitest'
import { applyAction, avatarOf, type GameState } from '@sorcery/shared'
import { newGame, keepBoth, waiveThreshold, injectToHand, giveMana, placeSite } from '../../shared/test/helpers'
import { botAction, botNeedsToAct } from '../src/bot'

function board(gap: boolean): GameState {
  const g = newGame(); keepBoth(g); g.turn = 5
  for (const y of gap ? [0, 1] : [0, 1, 2]) placeSite(g, 0, 'Rustic Village', 2, y)
  placeSite(g, 1, 'Rustic Village', 2, 3)
  avatarOf(g, 0).x = 2; avatarOf(g, 0).y = 0
  avatarOf(g, 1).x = 2; avatarOf(g, 1).y = 3
  g.players[0].hand = []; g.players[0].atlas = [] // nothing else to do this turn
  giveMana(g, 0, 3); waiveThreshold(g, 0)
  injectToHand(g, 0, 'Redcap Powries')
  return g
}
function playTurn(g: GameState): string[] {
  const log: string[] = []
  let steps = 0
  while (steps++ < 40 && g.phase !== 'over' && g.turn === 5 && botNeedsToAct(g, 0)) {
    const a = botAction(g, 0)
    log.push(a.t === 'castSpell' ? 'cast ' + g.cards[a.cardId].name : a.t)
    if (!applyAction(g, 0, a).ok) break
  }
  return log
}

describe('the Fast computer and Redcap Powries', () => {
  it('holds them when nothing is in reach', () => {
    const g = board(true)
    expect(playTurn(g)).not.toContain('cast Redcap Powries')
    expect(g.players[0].hand.map((id) => g.cards[id].name)).toContain('Redcap Powries')
  })

  it('casts them next to the enemy and attacks', () => {
    const g = board(false)
    const log = playTurn(g)
    expect(log).toContain('cast Redcap Powries')
    expect(Object.values(g.units).some((u) => u.name === 'Redcap Powries')).toBe(true) // attacked, so still alive
  })
})
