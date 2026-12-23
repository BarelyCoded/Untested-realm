import { registerScript, getScript, type EffectAPI, type TargetRef } from '../registry'
import { getCard } from '../../db'
import { avatarOf } from '../../../engine/grid'
import { validateTarget } from '../../../engine/casting'
import { pushLog, effectSummonUnit } from '../../../engine/effects'
import { cemeteryProtected, payZoneToll } from '../../../engine/statics'
import type { PlayerId, UnitState } from '../../../engine/types'

/** the soul steps out of its cemetery onto the Crossing, under OUR control, and its Genesis fires (FAQ 1242) */
function leadBack(ctx: EffectAPI, cardId: string, genesisTargets: TargetRef[]): void {
  const self = ctx.state.sites[ctx.sourceId]
  const card = ctx.state.cards[cardId]
  if (!self || !card) return
  // the dead minion lies in its owner's cemetery (either player's)
  const cem = ctx.state.players[card.owner].cemetery
  if (!cem.includes(cardId)) return
  cem.splice(cem.indexOf(cardId), 1)
  const unitId = `u${ctx.state.nextId++}`
  effectSummonUnit(ctx.state, {
    id: unitId, cardId, name: card.name, owner: card.owner, controller: ctx.controller,
    isAvatar: false, x: self.x, y: self.y, region: 'surface', tapped: false, damage: 0,
    enteredTurn: ctx.state.turn, modifiers: [], carrying: [], carryingUnits: [], usedThisTurn: {},
  }, genesisTargets)
  pushLog(ctx.state, ctx.controller, `${card.name} follows the song back to the living.`)
}

// "Genesis → You're on Death's Door until your next turn. Summon a dead minion here."
registerScript("Orpheus' Crossing", {
  genesis: (ctx) => {
    const avatar = Object.values(ctx.state.units).find((u) => u.isAvatar && u.controller === ctx.controller)
    if (!avatar) return
    if (!avatar.deathsDoor) {
      avatar.deathsDoor = true
      avatar.doorTurn = ctx.state.turn
      avatar.counters = { ...avatar.counters, orpheusDoor: 1 }
      pushLog(ctx.state, ctx.controller, `${avatar.name} walks the razor's edge between worlds…`)
    }
    // "a dead minion" is unqualified → a minion in EITHER cemetery may cross back
    const dead: string[] = []
    for (const pid of [0, 1] as PlayerId[]) {
      if (cemeteryProtected(ctx.state, pid, ctx.controller)) continue // Wormelow Tump
      for (const id of ctx.state.players[pid].cemetery) {
        if (getCard(ctx.state.cards[id].name).type === 'Minion') dead.push(id)
      }
    }
    if (!dead.length) return
    if (!payZoneToll(ctx.state, ctx.controller)) return ctx.log('The Bureau of Occult Control demands (2) for cemetery access.')
    ctx.ask(
      { kind: 'chooseCards', title: 'Lead which soul back across?', data: { cards: dead.map((id) => `${ctx.state.cards[id].name} (${ctx.state.players[ctx.state.cards[id].owner].name})`), pick: 1, upTo: false } },
      'cross',
      { dead },
    )
  },
  startOfTurn: (ctx) => {
    const avatar = Object.values(ctx.state.units).find((u) => u.isAvatar && u.controller === ctx.controller)
    if (avatar?.counters?.orpheusDoor) {
      delete avatar.counters.orpheusDoor
      avatar.deathsDoor = false
      avatar.doorTurn = undefined
      pushLog(ctx.state, ctx.controller, `${avatar.name} steps back from the brink.`)
    }
  },
  conts: {
    cross: (ctx, c, choice) => {
      const idx = Array.isArray(choice) ? choice[0] : choice
      const self = ctx.state.sites[ctx.sourceId]
      if (typeof idx !== 'number' || !self) return
      const cardId = (c.dead as string[])[idx]
      if (!cardId) return
      if (!ctx.state.players[ctx.state.cards[cardId].owner].cemetery.includes(cardId)) return
      // A Genesis that needs a target (Helpful Hob's "untap an adjacent ally") lets its controller pick one,
      // exactly as a hand-cast would: candidates are judged from the Crossing, where the soul lands. Like the
      // Deathspeaker's echo, only single-spec unit targets are asked for; anything else fires untargeted.
      const name = ctx.state.cards[cardId].name
      const specs = getScript(name)?.genesisTargets ?? []
      const spec = specs.length === 1 ? specs[0] : null
      if (spec) {
        const anchor = { ...avatarOf(ctx.state, ctx.controller), x: self.x, y: self.y, region: 'surface' } as UnitState
        const candidates = Object.values(ctx.state.units)
          .filter((u) => validateTarget(ctx.state, spec, { unit: u.id }, anchor, ctx.controller, undefined, name) === null)
          .map((u) => u.id)
        if (candidates.length) {
          ctx.ask({ kind: 'chooseTargets', title: `${name} — ${spec.label ?? 'choose a target'}`, data: { candidates, count: 1, upTo: !!spec.upTo, kind: 'unit' } }, 'crossGenesis', { cardId })
          return
        }
      }
      leadBack(ctx, cardId, [])
    },
    crossGenesis: (ctx, c, choice) => {
      const id = Array.isArray(choice) ? choice[0] : choice
      leadBack(ctx, String(c.cardId), typeof id === 'string' ? [{ unit: id }] : [])
    },
  },
})
