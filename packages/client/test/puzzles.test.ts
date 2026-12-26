// "Win this turn" puzzles: the published solution of every puzzle must win against EVERY answer the
// engine lets the defender give, and the tempting wrong lines must not.
import { describe, it, expect } from 'vitest'
import { applyAction, cloneState, expandActions, type Action, type GameState } from '@sorcery/shared'
import { PUZZLES } from '../src/puzzle/puzzles'
import { Solver, solve, defenderAnswers } from '../src/puzzle/solver'
import { foeMove, gate, puzzleDefence, playThrough } from '../src/tutorial/runner'
import { scene, type Tut } from '../src/tutorial/scene'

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

  it('Michael starts without his Ward mark, the puzzle says so, and with the mark there is no win', () => {
    const t = lesson.build()
    expect(t.g.units[t.ids.mike].ward).toBeFalsy()
    expect(lesson.steps[0].say).toMatch(/his Ward already broken/)
    expect(lesson.steps[0].say).toMatch(/already lost his Ward mark/)
    // codex, Ward: a warded unit's damage is prevented and the mark breaks. The Goons' 3 would never land.
    t.g.units[t.ids.mike].ward = true
    const s = solve(t.g, 0, 200000)
    expect(s.capped).toBe(false)
    expect(s.win).toBe(false)
  })

  it('piling damage on Michael loses: my Ironclad steps in beside the Goons, and Michael aims everything at it', () => {
    const t = lesson.build()
    me(t, line(t)!); foe(t) // the Hob dies on the Goons
    me(t, line(t)!) // Michael attacks the Goons
    const ask = t.g.prompts[0]
    expect(ask).toMatchObject({ player: 1, kind: 'defend' })
    expect(applyAction(t.g, 1, { t: 'prompt', promptId: ask.id, choice: [t.ids.foe] }).ok).toBe(true) // my Avatar steps in
    const stay = t.g.prompts[0]
    expect(stay).toMatchObject({ player: 1, kind: 'stayInFight' })
    expect(applyAction(t.g, 1, { t: 'prompt', promptId: stay.id, choice: true }).ok).toBe(true) // the Goons stay: 3 + 1 kills Michael
    const split = t.g.prompts[0]
    expect(split).toMatchObject({ player: 0, kind: 'allocateDamage' })
    me(t, { t: 'prompt', promptId: split.id, choice: { strikerId: t.ids.mike, allocation: { [t.ids.foe]: 4 } } } as Action)
    // codex, Damage: a redirect is damage modification and comes before "takes less damage". So my
    // Bodyguard is asked at the full 4, not at 2.
    const guard = t.g.prompts[0]
    expect(guard).toMatchObject({ player: 1, kind: 'yesNo' })
    expect(guard.title).toMatch(/take the 4 damage aimed at Ironclad/)
    const refuse = cloneState(t.g)
    applyAction(refuse, 1, { t: 'prompt', promptId: guard.id, choice: false })
    expect(refuse.winner).toBe(0) // 4 less 2 on an Avatar at Death's Door
    expect(applyAction(t.g, 1, { t: 'prompt', promptId: guard.id, choice: true }).ok).toBe(true)
    expect(t.g.units[t.ids.guard]).toBeUndefined() // it took all 4
    expect(t.g.units[t.ids.mike]).toBeUndefined() // and Michael took 3 + 1
    expect(t.g.winner).toBeNull()
    expect(solve(t.g, 0, 200000).win).toBe(true) // the Crossing, then speak for Michael where my Avatar now stands
  })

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

describe('Burnt Offering, the puzzle with two ways to win', () => {
  const lesson = PUZZLES.find((p) => p.id === 'puzzle:burnt-offering')!
  const fire = lesson.steps[0].solve!, desert = lesson.puzzle!.also!
  const sq = (x: number, y: number) => ({ x, y, region: 'surface' as const })
  const me = (t: Tut, a: Action) => expect(applyAction(t.g, 0, a).ok, JSON.stringify(a)).toBe(true)
  const refused = (t: Tut, a: Action) => { const r = applyAction(cloneState(t.g), 0, a); expect(r.ok, JSON.stringify(a)).toBe(false); return r.error ?? '' }
  /** my answer to whatever I am asked */
  const foe = (t: Tut) => { while (t.g.prompts[0]?.player === 1) expect(applyAction(t.g, 1, foeMove(lesson, 0, t)).ok).toBe(true) }
  const U = (t: Tut, key: string) => t.g.units[t.ids[key]]
  const card = (t: Tut, name: string) => t.g.players[0].hand.find((id) => t.g.cards[id].name === name)!
  const walk = (t: Tut, key: string, ...path: [number, number][]): Action => ({ t: 'moveAttack', unitId: t.ids[key], path: path.map(([x, y]) => sq(x, y)) })
  const spit = (t: Tut) => { me(t, { t: 'activate', sourceId: t.ids.newt, ability: 'spit' }); me(t, { t: 'prompt', promptId: t.g.prompts[0].id, choice: 'n' }) }
  const offer = (t: Tut): Action => ({ t: 'activate', sourceId: t.ids.newt, ability: 'moloch:offer' })
  const kindle = (t: Tut): Action => ({ t: 'activate', sourceId: t.ids.me, ability: 'kindle' })
  const fireball = (t: Tut): Action => ({ t: 'castSpell', cardId: card(t, 'Smoldering Hollow'), casterId: t.ids.me, targets: [], extra: { direction: 'n' } })
  /** play Shifting Sands beside the Vast Desert and point the reawakened Desert at a site */
  const sands = (t: Tut, x: number, y: number) => {
    me(t, { t: 'avatarSite', mode: 'play', cardId: card(t, 'Shifting Sands'), x: 3, y: 2 })
    me(t, { t: 'prompt', promptId: t.g.prompts[0].id, choice: [Object.values(t.g.sites).find((s) => s.x === x && s.y === y)!.id] })
  }
  /** run a line of mine to the end against my own defence */
  const play = (line: (t: Tut) => Action | null, t: Tut) => { for (let i = 0; i < 40 && t.g.winner === null; i++) { foe(t); if (t.g.winner === null) me(t, line(t)!) } }

  it('the desert way also wins against every defence, and against the live defender', () => {
    const t = lesson.build()
    expect(lineWins(desert, t.g, t.ids)).toBeNull()
    play(desert, t)
    expect(t.g.winner).toBe(0)
  })

  it('the two ways are different: one lights the fires and plays no site, the other plays a site and casts no Fireball', () => {
    const a = lesson.build(); play(fire, a)
    expect(a.g.winner).toBe(0)
    expect(Object.values(a.g.sites).some((s) => s.name === 'Shifting Sands' || s.name === 'Smoldering Hollow')).toBe(false)
    expect(a.g.players[0].hand.map((id) => a.g.cards[id].name)).toEqual(expect.arrayContaining(['Lash', 'Detonate']))
    const b = lesson.build(); play(desert, b)
    expect(b.g.winner).toBe(0)
    expect(Object.values(b.g.sites).some((s) => s.name === 'Shifting Sands')).toBe(true)
    expect(b.g.players[0].hand.map((id) => b.g.cards[id].name)).toContain('Smoldering Hollow')
  })

  it('a site is no Fireball until the Avatar of Fire taps for it, and 2 mana does not pay for one', () => {
    const t = lesson.build()
    refused(t, fireball(t))
    me(t, kindle(t))
    expect(refused(t, fireball(t))).toMatch(/mana/i)
  })

  it('the fire way: the Fireball meets my own Nomads at the end of the corridor, and the blast beside them is the win', () => {
    const t = lesson.build()
    me(t, walk(t, 'nomads', [1, 2], [1, 3]))
    expect(t.g.prompts).toHaveLength(0) // nobody stands where they stop, and passing the Specter asks nothing
    me(t, walk(t, 'newt', [1, 0]))
    spit(t)
    expect(U(t, 'specter')).toBeUndefined()
    me(t, offer(t))
    expect(t.g.players[0].mana).toBe(4)
    me(t, kindle(t))
    me(t, fireball(t))
    expect(U(t, 'nomads')?.damage ?? 4).toBe(4) // the full blast, on my own minion
    expect(t.g.winner).toBe(0)
  })

  it('the Newt spits while the Nomads are still in the corridor: it hits them, and the Specter lives', () => {
    const t = lesson.build()
    me(t, walk(t, 'newt', [1, 0]))
    spit(t)
    expect(U(t, 'nomads').damage).toBe(1)
    expect(U(t, 'specter')).toBeDefined()
  })

  it('the Newt is sacrificed before it spits: the Fireball bursts on the Specter, one square short, and kills only the Nomads', () => {
    const t = lesson.build()
    me(t, walk(t, 'nomads', [1, 2], [1, 3]))
    me(t, walk(t, 'newt', [1, 0]))
    me(t, offer(t))
    me(t, kindle(t))
    me(t, fireball(t))
    expect(U(t, 'specter')).toBeUndefined()
    expect(U(t, 'nomads')).toBeUndefined()
    expect(t.g.winner).toBeNull()
    expect(solve(t.g, 0).win).toBe(false)
  })

  it('the desert way: Shifting Sands wakes the Vast Desert, and the Desert kills the Vipers without touching my Avatar', () => {
    const t = lesson.build()
    sands(t, 2, 3)
    expect(t.g.players[0].mana).toBe(3)
    expect(U(t, 'vipers')).toBeUndefined()
    expect(U(t, 'foe').damage).toBe(0)
    expect(t.g.winner).toBeNull()
  })

  it('the Desert on the Scarabs kills my Bears with them (1 and then 3), but the Vipers still guard me: no win', () => {
    const t = lesson.build()
    me(t, walk(t, 'newt', [1, 0])); me(t, offer(t))
    sands(t, 3, 3)
    expect(U(t, 'scarabs')).toBeUndefined()
    expect(U(t, 'bears')).toBeUndefined()
    expect(U(t, 'vipers')).toBeDefined()
    me(t, walk(t, 'nomads', [2, 1]))
    me(t, { t: 'castSpell', cardId: card(t, 'Lash'), casterId: t.ids.me, targets: [t.ids.nomads] })
    expect(solve(t.g, 0).win).toBe(false) // attack and the Vipers step in; walk in and they intercept
  })

  it('Lash reaches the Nomads beside the Avatar and not one step further', () => {
    const far = lesson.build()
    me(far, walk(far, 'nomads', [2, 1], [2, 2]))
    refused(far, { t: 'castSpell', cardId: card(far, 'Lash'), casterId: far.ids.me, targets: [far.ids.nomads] })
    const near = lesson.build()
    me(near, walk(near, 'newt', [1, 0])); me(near, offer(near))
    me(near, walk(near, 'nomads', [2, 1]))
    me(near, { t: 'castSpell', cardId: card(near, 'Lash'), casterId: near.ids.me, targets: [near.ids.nomads] })
    expect(U(near, 'nomads')).toMatchObject({ tapped: false, damage: 1 })
  })

  /** the desert way up to the last walk: Vipers dead (or not), Nomads lashed and ready beside my Avatar */
  const ready = (bite: boolean) => {
    const t = lesson.build()
    me(t, walk(t, 'newt', [1, 0])); me(t, offer(t))
    if (bite) sands(t, 2, 3)
    me(t, walk(t, 'nomads', [2, 1]))
    me(t, { t: 'castSpell', cardId: card(t, 'Lash'), casterId: t.ids.me, targets: [t.ids.nomads] })
    return t
  }

  it('walking in while the Vipers live: they intercept, and there is nobody left to Detonate', () => {
    const t = ready(false)
    me(t, walk(t, 'nomads', [2, 2], [2, 3]))
    expect(t.g.prompts[0]).toMatchObject({ player: 1, kind: 'intercept' })
    foe(t)
    expect(U(t, 'nomads')).toBeUndefined()
    expect(t.g.winner).toBeNull()
    expect(solve(t.g, 0).win).toBe(false)
  })

  it('attacking my Avatar instead of walking in: my Bears step in, the Nomads die, and there is no win', () => {
    const t = ready(true)
    me(t, { ...walk(t, 'nomads', [2, 2], [2, 3]), attack: { unit: t.ids.foe } } as Action)
    expect(t.g.prompts[0]).toMatchObject({ player: 1, kind: 'defend' })
    foe(t)
    expect(U(t, 'nomads')).toBeUndefined()
    expect(U(t, 'bears')).toBeDefined()
    expect(t.g.winner).toBeNull()
    expect(solve(t.g, 0).win).toBe(false)
  })

  it('attacking the Valley under my Avatar is the quiet way onto my square, so I meet that attack too', () => {
    const siteAttack = (t: Tut): Action => ({ ...walk(t, 'nomads', [2, 2], [2, 3]), attack: { site: Object.values(t.g.sites).find((s) => s.x === 2 && s.y === 3)!.id } } as Action)
    // undefended, it works: an attacker is not intercepted, and it ends its move standing next to my Avatar
    const quiet = ready(false)
    me(quiet, siteAttack(quiet))
    expect(quiet.g.prompts[0]).toMatchObject({ player: 1, kind: 'defend' })
    expect(applyAction(quiet.g, 1, { t: 'prompt', promptId: quiet.g.prompts[0].id, choice: [] }).ok).toBe(true)
    expect(U(quiet, 'nomads')).toMatchObject({ x: 2, y: 3 })
    expect(U(quiet, 'vipers')).toBeDefined()
    expect(solve(quiet.g, 0).win).toBe(true) // Detonate
    // so my Bears step in, and with the Bears gone the Vipers do
    const met = ready(false)
    me(met, siteAttack(met))
    expect(lesson.puzzle!.defend!(met)).toMatchObject({ t: 'prompt', choice: [met.ids.bears] })
    foe(met)
    expect(U(met, 'nomads')).toBeUndefined()
    expect(solve(met.g, 0).win).toBe(false)
    const noBears = ready(false)
    delete noBears.g.units[noBears.ids.bears]
    me(noBears, siteAttack(noBears))
    expect(lesson.puzzle!.defend!(noBears)).toMatchObject({ t: 'prompt', choice: [noBears.ids.vipers] })
    foe(noBears)
    expect(U(noBears, 'nomads')).toBeUndefined()
  })

  it('walking in after the Desert has bitten: I cannot stop them, and Detonate ends it', () => {
    const t = ready(true)
    me(t, walk(t, 'nomads', [2, 2], [2, 3]))
    foe(t)
    expect(U(t, 'nomads')).toMatchObject({ x: 2, y: 3 })
    me(t, { t: 'castSpell', cardId: card(t, 'Detonate'), casterId: t.ids.me })
    me(t, { t: 'prompt', promptId: t.g.prompts[0].id, choice: [t.ids.nomads] })
    expect(t.g.winner).toBe(0)
  })

  it('Minor Explosion is a step short even after the Avatar walks up the corridor', () => {
    const t = lesson.build()
    me(t, walk(t, 'newt', [1, 0])); me(t, offer(t))
    me(t, walk(t, 'nomads', [2, 1]))
    me(t, { t: 'moveAttack', unitId: t.ids.me, path: [sq(1, 1)] })
    const boom = (x: number, y: number): Action => ({ t: 'castSpell', cardId: card(t, 'Minor Explosion'), casterId: t.ids.me, targets: [`sq:${x},${y},surface`] })
    refused(t, boom(2, 3))
    expect(applyAction(cloneState(t.g), 0, boom(1, 3)).ok).toBe(true)
  })

  it('the solver sees the Avatar of Fire\'s whole turn: the tap for Fireballs on a small board, then each fire site as a Fireball', () => {
    const t = scene({ avatars: ['Avatar of Fire', 'Sorcerer'], at: [[0, 1], [4, 1]], door: [1], mana: 4, hand: ['Red Desert'], units: [],
      sites: [[0, 'Wasteland', 0, 1], [0, 'Wasteland', 0, 0], [0, 'Wasteland', 1, 1], [1, 'Valley', 2, 1], [1, 'Valley', 3, 1], [1, 'Valley', 4, 1]] })
    const GEN = { minionCasters: true, abilityTargets: true, everySplit: true }
    const isKindle = (e: { action: Action }) => e.action.t === 'activate' && e.action.ability === 'kindle'
    // a real game's opening habit: with fewer than four sites the computer develops instead of tapping for an ability
    expect(expandActions(t.g, 0).some(isKindle)).toBe(false)
    const lit = expandActions(t.g, 0, GEN).find(isKindle)!
    expect(lit).toBeDefined()
    const balls = expandActions(lit.next, 0, GEN).filter((e) => e.action.t === 'castSpell')
    expect(balls.map((e) => (e.action as any).extra.direction).sort()).toEqual(['e', 'n', 's', 'w'])
    expect(balls.find((e) => (e.action as any).extra.direction === 'e')!.next.winner).toBe(0) // straight down the row
    expect(expandActions(lit.next, 0).filter((e) => e.action.t === 'castSpell')).toHaveLength(4) // the computer opponent sees them too
    expect(new Solver(0).wins(t.g)).toBe(true)
  })

  it('my defence is a rule, and it answers at once: Vipers to whoever stops on my square, Bears to an attack on me', () => {
    const walkIn = ready(false)
    me(walkIn, walk(walkIn, 'nomads', [2, 2], [2, 3]))
    expect(lesson.puzzle!.defend!(walkIn)).toMatchObject({ t: 'prompt', choice: walkIn.ids.vipers })
    const attack = ready(false)
    me(attack, { ...walk(attack, 'nomads', [2, 2], [2, 3]), attack: { unit: attack.ids.foe } } as Action)
    expect(lesson.puzzle!.defend!(attack)).toMatchObject({ t: 'prompt', choice: [attack.ids.bears] })
  })
})
