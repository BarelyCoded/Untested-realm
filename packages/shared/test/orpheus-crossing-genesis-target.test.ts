// Orpheus' Crossing: "Summon a dead minion here." The minion enters the realm, so its Genesis fires (FAQ 1242).
// A Genesis that needs a target used to fire with none: a Helpful Hob led back untapped nobody. Now the
// player picks the target, judged from the Crossing, as a hand-cast minion's would be.
// Also here: the move generator's `everySplit`, which lists every way to divide a strike's damage (a proof
// must not miss "all of it on the armoured Avatar").
import { describe, it, expect } from 'vitest'
import { newGame, keepBoth, placeSite, act, answer, summonCard } from './helpers'
import { getScript, makeCtx, expandActions, avatarOf, type GameState, type PlayerId } from '../src'
import '../src/cards/scripts/index'

function dead(g: GameState, pid: PlayerId, name: string): string {
  const id = `cdead${g.nextId++}`
  g.cards[id] = { id, name, owner: pid }
  g.players[pid].cemetery.push(id)
  return id
}
const named = (g: GameState, name: string) => Object.values(g.units).find((u) => u.name === name)

describe("Orpheus' Crossing lets the returning minion choose its Genesis target", () => {
  it('a Helpful Hob led back untaps the adjacent ally you pick', () => {
    const g = newGame(); keepBoth(g)
    placeSite(g, 0, 'Valley', 2, 1)
    const crossing = placeSite(g, 0, "Orpheus' Crossing", 2, 2)
    const knight = summonCard(g, 0, 'Penitent Knight', 2, 1); knight.tapped = true
    dead(g, 0, 'Helpful Hob')
    getScript("Orpheus' Crossing")!.genesis!(makeCtx(g, crossing.id, 0, []))
    expect(g.prompts[0]?.kind).toBe('chooseCards')
    answer(g, [0])
    expect(g.prompts[0]?.kind).toBe('chooseTargets')
    expect(g.prompts[0].data.candidates).toContain(knight.id)
    expect(named(g, 'Helpful Hob'), 'the Hob waits in the cemetery until the target is chosen').toBeUndefined()
    answer(g, [knight.id])
    expect(g.units[knight.id].tapped).toBe(false)
    expect(named(g, 'Helpful Hob')).toMatchObject({ x: 2, y: 2, controller: 0 })
    expect(g.players[0].cemetery).toHaveLength(0)
  })

  it('skipping the target still brings the Hob back', () => {
    const g = newGame(); keepBoth(g)
    placeSite(g, 0, 'Valley', 2, 1)
    const crossing = placeSite(g, 0, "Orpheus' Crossing", 2, 2)
    const knight = summonCard(g, 0, 'Penitent Knight', 2, 1); knight.tapped = true
    dead(g, 0, 'Helpful Hob')
    getScript("Orpheus' Crossing")!.genesis!(makeCtx(g, crossing.id, 0, []))
    answer(g, [0]); answer(g, [])
    expect(g.units[knight.id].tapped).toBe(true)
    expect(named(g, 'Helpful Hob')).toBeDefined()
  })

  it('with nobody to target, the minion simply returns (no question asked)', () => {
    const g = newGame(); keepBoth(g)
    const crossing = placeSite(g, 0, "Orpheus' Crossing", 2, 2)
    const avatar = avatarOf(g, 0); avatar.x = 0; avatar.y = 0
    dead(g, 0, 'Helpful Hob')
    getScript("Orpheus' Crossing")!.genesis!(makeCtx(g, crossing.id, 0, []))
    answer(g, [0])
    expect(g.prompts.length).toBe(0)
    expect(named(g, 'Helpful Hob')).toMatchObject({ x: 2, y: 2 })
  })
})

describe('everySplit: the move generator lists every way to divide a strike', () => {
  it('4 damage over two enemies is five splits, including all of it on either one', () => {
    const g = newGame(); keepBoth(g)
    placeSite(g, 0, 'Valley', 2, 1); placeSite(g, 1, 'Valley', 2, 2)
    const bears = summonCard(g, 0, 'Brown Bears', 2, 1); bears.enteredTurn = -1
    const boars = summonCard(g, 1, 'Wild Boars', 2, 2), knight = summonCard(g, 1, 'Penitent Knight', 2, 2)
    act(g, 0, { t: 'moveAttack', unitId: bears.id, path: [{ x: 2, y: 2, region: 'surface' }], attack: { unit: boars.id } })
    expect(g.prompts[0]?.kind).toBe('defend')
    answer(g, [knight.id]) // the Knight steps in …
    expect(g.prompts[0]?.kind).toBe('stayInFight')
    answer(g, true) // … and the Boars stay: the Bears' 4 damage must be divided
    expect(g.prompts[0]).toMatchObject({ kind: 'allocateDamage', player: 0 })
    const splits = (opts?: { everySplit: boolean }) => expandActions(g, 0, opts).map((e) => JSON.stringify((e.action as any).choice.allocation)).sort()
    const all = splits({ everySplit: true })
    expect(all).toHaveLength(5) // 4+0, 3+1, 2+2, 1+3, 0+4
    expect(all).toContain(JSON.stringify({ [boars.id]: 4 }))
    expect(all).toContain(JSON.stringify({ [knight.id]: 4 }))
    // the computer's own search keeps its short list
    expect(splits().length).toBeLessThan(5)
  })
})
