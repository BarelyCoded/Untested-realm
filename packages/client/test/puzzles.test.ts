// "Win this turn" puzzles: the published solution of every puzzle must win against EVERY answer the
// engine lets the defender give, and the tempting wrong lines must not.
import { describe, it, expect } from 'vitest'
import { applyAction, cloneState, expandActions, type Action, type GameState } from '@sorcery/shared'
import { PUZZLES } from '../src/puzzle/puzzles'
import { Solver, solve, defenderAnswers } from '../src/puzzle/solver'
import { foeMove, gate, puzzleDefence, playThrough } from '../src/tutorial/runner'
import type { Tut } from '../src/tutorial/scene'

/** follow the puzzle's line from `g`; at each of the defender's decisions, branch over all of them */
function lineWins(line: (t: Tut) => Action | null, g: GameState, ids: Record<string, string>, depth = 0): string | null {
  if (g.winner === 0) return null
  if (g.winner !== null || depth > 40) return 'the game ended without a win'
  const prompt = g.prompts[0]
  if (prompt && prompt.player === 1) {
    const kids = defenderAnswers(g, 1) // every group of defenders, not only one at a time
    if (!kids.length) return `the defender has no legal answer to ${prompt.kind}`
    for (const k of kids) { const why = lineWins(line, k.next, ids, depth + 1); if (why) return `after the defender answers ${JSON.stringify(k.action.t === 'prompt' ? k.action.choice : k.action)}: ${why}` }
    return null
  }
  const a = line({ g, ids })
  if (!a) return 'the line has no move here'
  const next = cloneState(g)
  const r = applyAction(next, 0, a)
  if (!r.ok) return `the engine rejects ${JSON.stringify(a)}: ${r.error}`
  return lineWins(line, next, ids, depth + 1)
}

describe('puzzles', () => {
  it('are ordered easiest first and have hints and a solution', () => {
    expect(new Set(PUZZLES.map((p) => p.id)).size).toBe(PUZZLES.length)
    let last = 1
    for (const p of PUZZLES) {
      expect(p.puzzle!.stars, p.id).toBeGreaterThanOrEqual(last); last = p.puzzle!.stars
      expect(p.puzzle!.hints.length, p.id).toBeGreaterThanOrEqual(2)
      expect(p.puzzle!.solution.length, p.id).toBeGreaterThan(80)
    }
  })

  for (const p of PUZZLES) {
    it(`"${p.title}": the published line wins against every defence`, () => {
      const t = p.build()
      expect(t.g.units[t.ids.foe].deathsDoor, 'the defender starts at Death\'s Door').toBe(true)
      expect(lineWins(p.steps[0].solve!, t.g, t.ids)).toBeNull()
    })
    it(`"${p.title}": can be played through against the live defender`, () => {
      expect(playThrough(p)).toBeNull()
    })
  }

  it('the position is not already won by the obvious attack (the defender holds)', () => {
    // Trapdoor: sending both attackers without springing the trap fails — two guards, two attacks
    const t = PUZZLES.find((p) => p.id === 'puzzle:trapdoor')!.build()
    const attack = (key: string): Action => ({ t: 'moveAttack', unitId: t.ids[key], path: [{ x: 2, y: 3, region: 'surface' }], attack: { unit: t.ids.foe } })
    expect(applyAction(t.g, 0, attack('sol')).ok).toBe(true)
    expect(t.g.prompts[0]?.kind).toBe('defend')
    expect(applyAction(t.g, 1, puzzleDefence(t.g)).ok).toBe(true) // a guard steps in
    expect(t.g.winner).toBeNull()
    expect(solve(t.g, 0).win).toBe(false) // …and from here there is no win left this turn
  })

  it('the solver finds the forced win and the key first move', () => {
    const p = PUZZLES.find((x) => x.id === 'puzzle:sirens-call')!
    const t = p.build()
    const s = new Solver(0)
    expect(s.wins(t.g)).toBe(true)
    const first = s.winningMoves(t.g)
    expect(first).toHaveLength(1)
    expect(first[0]).toMatchObject({ t: 'activate', ability: 'beckon', targets: [t.ids.foe] })
  })

  it('ending the turn is refused: the puzzle is to win this turn', () => {
    const p = PUZZLES[0], t = p.build()
    expect(gate(p, 0, { t: 'endTurn' }, t)).toMatch(/win this turn/i)
    expect(gate(p, 0, p.steps[0].solve!(t)!, t)).toBeNull()
  })
})

describe('Redemption, the four-star puzzle', () => {
  const lesson = PUZZLES.find((p) => p.id === 'puzzle:redemption')!
  const GEN = { minionCasters: true, abilityTargets: true }
  /** the first `n` moves of the published line: lift, whom, where, Displace, where, Bane of Aventis */
  const setUp = (t: Tut, n: number) => { for (let i = 0; i < n; i++) expect(applyAction(t.g, 0, lesson.steps[0].solve!(t)!).ok, `move ${i + 1}`).toBe(true) }
  /** a move of yours picked from the engine's own list */
  const play = (t: Tut, pick: (a: any) => boolean) => {
    const e = expandActions(t.g, 0, GEN).find((x) => pick(x.action))
    expect(e, 'a legal move').toBeTruthy()
    expect(applyAction(t.g, 0, e!.action).ok).toBe(true)
  }
  const castOf = (t: Tut, name: string) => (a: any) => a.t === 'castSpell' && t.g.cards[a.cardId]?.name === name
  const attack = (t: Tut, key: string): Action => ({ t: 'moveAttack', unitId: t.ids[key], path: [{ x: 2, y: 3, region: 'surface' }], attack: { unit: t.ids.foe } })
  const shrine = (t: Tut) => Object.values(t.g.sites).find((x) => x.name === "Pilgrim's Shrine")!

  it('the Lord of Fear leaves the Shrine with its Ward, because the Saint is watching', () => {
    const t = lesson.build()
    setUp(t, 5)
    expect(t.g.units[t.ids.lord]).toMatchObject({ x: 2, y: 2, controller: 1, ward: true })
    expect(shrine(t).ward).toBeFalsy()
  })

  it('without the Saint the Demon is Evil: it takes no Ward, and the Shrine keeps its own', () => {
    const t = lesson.build()
    delete t.g.units[t.ids.saint]
    setUp(t, 5)
    expect(t.g.units[t.ids.lord].ward).toBeFalsy()
    expect(shrine(t).ward).toBe(true)
  })

  it('one Bane of Aventis on the square in front takes both, and from there the win is forced', () => {
    const t = lesson.build()
    setUp(t, 6)
    expect(t.g.units[t.ids.lord].controller).toBe(0)
    expect(t.g.units[t.ids.saint].controller).toBe(0)
    expect(solve(t.g, 0)).toMatchObject({ win: true, capped: false })
  })

  it('the Bane one square further back takes only the Lord of Fear, which is not enough', () => {
    const t = lesson.build()
    setUp(t, 5)
    play(t, (a) => castOf(t, 'Bane of Aventis')(a) && a.at?.x === 2 && a.at?.y === 1)
    expect(t.g.units[t.ids.lord].controller).toBe(0)
    expect(t.g.units[t.ids.saint].controller).toBe(1)
    expect(solve(t.g, 0)).toMatchObject({ win: false, capped: false })
  })

  it('Displace on the barricade and the Bane on the Saint leaves you an attacker short', () => {
    const t = lesson.build()
    play(t, (a) => castOf(t, 'Displace')(a) && a.targets?.[0] === t.ids.wall)
    if (t.g.prompts[0]?.player === 0) play(t, (a) => a.t === 'prompt')
    expect(t.g.artifacts[t.ids.wall]).not.toMatchObject({ x: 2, y: 3 })
    play(t, (a) => castOf(t, 'Bane of Aventis')(a) && a.at?.x === 2 && a.at?.y === 2)
    expect(t.g.units[t.ids.saint].controller).toBe(0)
    expect(solve(t.g, 0)).toMatchObject({ win: false, capped: false })
  })

  it('my defence: nobody steps in behind the barricade, then two guards together against the Lord of Fear', () => {
    const t = lesson.build()
    setUp(t, 6)
    expect(applyAction(t.g, 0, attack(t, 'lord')).ok).toBe(true)
    let a = foeMove(lesson, 0, t)
    expect(a).toMatchObject({ t: 'prompt', choice: [] })
    expect(applyAction(t.g, 1, a).ok).toBe(true)
    expect(t.g.artifacts[t.ids.wall]).toBeUndefined() // six damage: the barricade is gone
    expect(t.g.winner).toBeNull()
    expect(applyAction(t.g, 0, attack(t, 'rat')).ok).toBe(true)
    // the solver's list of my answers includes the pair (the engine's own list offers one guard at a time)
    expect(defenderAnswers(t.g, 1).some((e) => Array.isArray((e.action as any).choice) && (e.action as any).choice.length === 2)).toBe(true)
    a = foeMove(lesson, 0, t)
    expect((a as any).choice).toHaveLength(2)
    expect(applyAction(t.g, 1, a).ok).toBe(true)
    expect(t.g.prompts[0]).toMatchObject({ kind: 'stayInFight', player: 1 })
    a = foeMove(lesson, 0, t)
    expect(a).toMatchObject({ choice: false })
    expect(applyAction(t.g, 1, a).ok).toBe(true)
    for (let k = 0; k < 4 && t.g.prompts[0]?.player === 0; k++) expect(applyAction(t.g, 0, lesson.steps[0].solve!(t)!).ok).toBe(true) // the Rat's damage
    expect(t.g.winner).toBeNull()
    expect(applyAction(t.g, 0, attack(t, 'saint')).ok).toBe(true) // nobody is left to stop the third attack
    expect(t.g.winner).toBe(0)
  })

  it('the Rat going in first is spent on the barricade', () => {
    const t = lesson.build()
    expect(applyAction(t.g, 0, attack(t, 'rat')).ok).toBe(true)
    const a = foeMove(lesson, 0, t)
    expect(a).toMatchObject({ t: 'prompt', choice: [] })
    expect(applyAction(t.g, 1, a).ok).toBe(true)
    expect(t.g.winner).toBeNull()
    expect(t.g.artifacts[t.ids.wall]).toBeTruthy() // one damage: prevented, and the barricade stands
  })
})

describe('Plunder, the Captain Baldassare puzzle', () => {
  const lesson = PUZZLES.find((p) => p.id === 'puzzle:plunder')!
  const line = lesson.steps[0].solve!
  const cardIn = (t: Tut, name: string) => t.g.players[0].hand.find((id) => t.g.cards[id]?.name === name)!
  const siteAt = (t: Tut, x: number, y: number) => Object.values(t.g.sites).find((s) => s.x === x && s.y === y)!
  const me = (t: Tut, a: Action) => expect(applyAction(t.g, 0, a).ok, JSON.stringify(a)).toBe(true)
  /** my answer to whatever I am asked */
  const foe = (t: Tut) => { while (t.g.prompts[0]?.player === 1) expect(applyAction(t.g, 1, foeMove(lesson, 0, t)).ok).toBe(true) }
  const strike = (t: Tut, to: [number, number], target: { unit: string } | { site: string }): Action =>
    ({ t: 'moveAttack', unitId: t.ids.cap, path: [{ x: to[0], y: to[1], region: 'surface' }], attack: target })
  const cast = (t: Tut, name: string, targets?: string[]): Action => ({ t: 'castSpell', cardId: cardIn(t, name), casterId: t.ids.me, targets })
  /** the published line up to (not including) the Captain's second attack */
  const untapped = (t: Tut) => { me(t, line(t)!); foe(t); for (let i = 0; i < 3; i++) me(t, line(t)!) }

  it('the win is forced, and only by attacking the Wasteland first', () => {
    const t = lesson.build()
    const s = new Solver(0)
    expect(s.wins(t.g)).toBe(true)
    const first = s.winningMoves(t.g)
    expect(first).toHaveLength(1)
    expect(first[0]).toMatchObject({ t: 'moveAttack', unitId: t.ids.cap, attack: { site: siteAt(t, 2, 2).id } })
  })

  it('the first attack plunders the top three, and Lash cannot reach the Captain from home', () => {
    const t = lesson.build()
    me(t, line(t)!); foe(t)
    expect(t.g.players[0].hand.map((id) => t.g.cards[id].name).sort()).toEqual(['Blood Mana', 'Lash', 'Teleport'])
    expect(t.g.players[0].mana).toBe(4) // enough for the Lash: it is the distance that stops it
    expect(applyAction(cloneState(t.g), 0, cast(t, 'Lash', [t.ids.cap])).ok).toBe(false)
    me(t, cast(t, 'Teleport', [t.ids.me, siteAt(t, 2, 1).id])); me(t, cast(t, 'Blood Mana'))
    expect(applyAction(cloneState(t.g), 0, cast(t, 'Lash', [t.ids.cap])).ok).toBe(true)
  })

  it('next to my Worrywart the Lash untaps the Captain without hurting it', () => {
    const t = lesson.build()
    untapped(t)
    expect(t.g.units[t.ids.cap]).toMatchObject({ x: 2, y: 2, tapped: false, damage: 1 })
    expect(t.g.units[t.ids.me].life).toBe(1)
    expect(t.g.players[0].mana).toBe(1)
  })

  it('the Valley first: the Lash hurts, the Worrywart finishes the Captain, and there is no win', () => {
    const t = lesson.build()
    me(t, strike(t, [3, 3], { site: siteAt(t, 3, 3).id })); foe(t)
    expect(solve(t.g, 0)).toMatchObject({ win: false, capped: false })
    me(t, cast(t, 'Teleport', [t.ids.me, siteAt(t, 3, 2).id])); me(t, cast(t, 'Blood Mana')); me(t, cast(t, 'Lash', [t.ids.cap]))
    expect(t.g.units[t.ids.cap].damage).toBe(2)
    me(t, strike(t, [2, 3], { unit: t.ids.foe })); foe(t)
    expect(t.g.units[t.ids.cap]).toBeUndefined()
    expect(t.g.winner).toBeNull()
  })

  it('Blood Mana before Teleport pays for the wrong spell', () => {
    const t = lesson.build()
    me(t, line(t)!); foe(t)
    me(t, cast(t, 'Blood Mana'))
    expect(solve(t.g, 0)).toMatchObject({ win: false, capped: false })
  })

  it('attacking my Avatar\'s site instead of my Avatar leaves the Worrywart alive, and Detonate does nothing beside it', () => {
    const t = lesson.build()
    untapped(t)
    me(t, strike(t, [2, 3], { site: siteAt(t, 2, 3).id })); foe(t)
    expect(t.g.units[t.ids.worry]).toBeTruthy()
    expect(solve(t.g, 0)).toMatchObject({ win: false, capped: false })
    me(t, cast(t, 'Detonate')); if (t.g.prompts[0]?.player === 0) me(t, { t: 'prompt', promptId: t.g.prompts[0].id, choice: [t.ids.cap] })
    expect(t.g.units[t.ids.cap]).toBeUndefined()
    expect(t.g.winner).toBeNull()
  })

  it('my defence: the Worrywart steps in front of my Avatar, dies, and the Captain lives to plunder Detonate', () => {
    const t = lesson.build()
    untapped(t)
    me(t, line(t)!)
    expect(foeMove(lesson, 0, t)).toMatchObject({ t: 'prompt', choice: [t.ids.worry] })
    foe(t)
    expect(t.g.winner).toBeNull()
    expect(t.g.units[t.ids.worry]).toBeUndefined()
    expect(t.g.units[t.ids.cap]).toMatchObject({ x: 2, y: 3, damage: 2 })
    expect(t.g.players[0].hand.map((id) => t.g.cards[id].name).sort()).toEqual(['Detonate', 'Immolation', 'Kiss of Judas'])
    me(t, line(t)!); me(t, line(t)!)
    expect(t.g.winner).toBe(0)
  })
})


describe('Eulogy, the Deathspeaker puzzle', () => {
  const lesson = PUZZLES.find((p) => p.id === 'puzzle:eulogy')!
  const line = lesson.steps[0].solve!
  const me = (t: Tut, a: Action) => expect(applyAction(t.g, 0, a).ok, JSON.stringify(a)).toBe(true)
  /** my answer to whatever I am asked */
  const foe = (t: Tut) => { while (t.g.prompts[0]?.player === 1) expect(applyAction(t.g, 1, foeMove(lesson, 0, t)).ok).toBe(true) }
  const attack = (t: Tut, key: string, to: [number, number], target: string): Action =>
    ({ t: 'moveAttack', unitId: t.ids[key], path: [{ x: to[0], y: to[1], region: 'surface' }], attack: { unit: t.ids[target] } })
  const dead = (t: Tut, p: 0 | 1) => t.g.players[p].cemetery.map((id) => t.g.cards[id].name)
  /** swap my Ogre Goons for another minion (the card under the unit too, so its stats follow) */
  const goonsAre = (t: Tut, name: string) => { const u = t.g.units[t.ids.goons]; u.name = name; t.g.cards[u.cardId].name = name }

  it('nobody has died: the Deathspeaker has no one to speak for, and a strike of 2 does nothing to an Ironclad', () => {
    const t = lesson.build()
    expect(dead(t, 0)).toEqual([])
    expect(dead(t, 1)).toEqual([])
    expect(applyAction(cloneState(t.g), 0, { t: 'activate', sourceId: t.ids.me, ability: 'speak' }).ok).toBe(false)
    expect(t.g.units[t.ids.foe]).toMatchObject({ name: 'Ironclad', deathsDoor: true })
    expect(t.g.units[t.ids.me].name).toBe('Deathspeaker')
  })

  it('speaking for the dead Hob is refused with the reason: the copy is cast, and it wants Water and 4 mana', () => {
    const t = lesson.build()
    me(t, line(t)!); foe(t) // the Hob dies on the Goons
    const r = applyAction(t.g, 0, { t: 'activate', sourceId: t.ids.me, ability: 'speak' })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('Helpful Hob needs 2 Water threshold and costs 4 mana (you have 0)')
    expect(r.error).toContain("unless you are at Death's Door")
    expect(lesson.steps[0].say).toContain('you need its threshold either way')
  })

  it('the win is forced, and only by sending the Hob at the Goons first', () => {
    const t = lesson.build()
    const s = new Solver(0, 400000)
    expect(s.wins(t.g)).toBe(true)
    const first = s.winningMoves(t.g)
    expect(first).toHaveLength(1)
    expect(first[0]).toMatchObject({ t: 'moveAttack', unitId: t.ids.hob, attack: { unit: t.ids.goons } })
  })

  it('Michael at the Goons before the Hob: the Hob has nobody left to die against, and there is no win', () => {
    const t = lesson.build()
    me(t, attack(t, 'mike', [2, 2], 'goons'))
    expect(new Solver(0, 400000).wins(t.g)).toBe(false)
  })

  it('Michael at my Avatar first: my Bodyguard takes the hit, and there is no win', () => {
    const t = lesson.build()
    me(t, attack(t, 'mike', [3, 2], 'foe'))
    expect(new Solver(0, 400000).wins(t.g)).toBe(false)
  })

  it('the Goons must hit for exactly 3: Wild Boars leave Michael too healthy, Brown Bears kill him too soon', () => {
    for (const name of ['Wild Boars', 'Brown Bears']) {
      const t = lesson.build()
      goonsAre(t, name)
      expect(new Solver(0, 400000).wins(t.g), name).toBe(false)
    }
  })

  it('the Crossing puts you on Death\'s Door, and the Hob it leads back untaps the wounded Michael', () => {
    const t = lesson.build()
    me(t, line(t)!); foe(t) // the Hob dies on the Goons
    expect(dead(t, 0)).toEqual(['Helpful Hob'])
    me(t, line(t)!); foe(t) // Michael kills the Goons and is left with 1 life
    expect(t.g.units[t.ids.mike]).toMatchObject({ damage: 3, tapped: true, x: 2, y: 2 })
    expect(dead(t, 1)).toEqual(['Ogre Goons'])
    me(t, line(t)!) // Orpheus' Crossing, beside Michael
    expect(t.g.units[t.ids.me].deathsDoor).toBe(true)
    me(t, line(t)!) // lead back the Hob …
    me(t, line(t)!) // … who untaps Michael
    expect(t.g.units[t.ids.mike].tapped).toBe(false)
    expect(Object.values(t.g.units).some((u) => u.name === 'Helpful Hob' && u.x === 1 && u.y === 2)).toBe(true)
  })

  it('my defence lets the two opening fights happen, and gives nothing away by it: every answer there loses', () => {
    const t = lesson.build()
    const s = new Solver(0, 400000)
    for (const who of ['Helpful Hob', 'Archangel Michael']) {
      me(t, line(t)!)
      expect(t.g.prompts[0]).toMatchObject({ kind: 'defend', player: 1 })
      for (const k of defenderAnswers(t.g, 1)) expect(s.wins(k.next), `${who}: ${JSON.stringify((k.action as any).choice)}`).toBe(true)
      expect(foeMove(lesson, 0, t)).toMatchObject({ t: 'prompt', choice: [] })
      foe(t)
    }
  })

  it('my defence to a wrong first move is exact: Michael at my Avatar, and the Bodyguard takes the hit', () => {
    const t = lesson.build()
    me(t, attack(t, 'mike', [3, 2], 'foe'))
    foe(t)
    expect(t.g.winner).toBeNull()
    expect(Object.values(t.g.units).some((u) => u.name === 'Royal Bodyguard')).toBe(false)
    expect(t.g.units[t.ids.mike]).toMatchObject({ damage: 1, tapped: true })
    expect(new Solver(0, 400000).wins(t.g)).toBe(false)
  })

  it('the last attack: whatever I do, Michael and my Bodyguard are both gone, and the echo cannot be stopped', () => {
    const t = lesson.build()
    me(t, line(t)!); foe(t); me(t, line(t)!); foe(t)
    for (let i = 0; i < 3; i++) me(t, line(t)!)
    me(t, line(t)!) // Michael, 1 life left, attacks my Avatar
    for (const k of defenderAnswers(t.g, 1)) {
      // play my answer out to the end of the fight, then the published line
      let g = k.next
      while (g.winner === null && g.prompts[0]?.player === 1) g = defenderAnswers(g, 1)[0].next
      if (g.winner === 0) continue // I let the hit through: 4 less 2 is a death blow
      expect(Object.values(g.units).some((u) => u.name === 'Archangel Michael'), 'Michael is dead').toBe(false)
      expect(lineWins(line, g, t.ids)).toBeNull()
    }
  })
})
