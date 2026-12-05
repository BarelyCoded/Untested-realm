// Habits of a strong human player, taken from the disagreement report (Dec 2026): the user's 30 archived
// games were replayed and, at each of their 2,011 decisions, the Thinking bot was asked what it would do.
// Where the bot and the player differed in a way the player could explain, the player's rule is here.
// Each rule was checked against those games before it went in (agreement in brackets, old → new).
import type { GameState, PlayerId } from '../engine/types'
import { getCard } from '../cards/db'
import { openingLift } from '../cards/pso'
import { affinity } from '../engine/statics'

const def = (name: string) => { try { return getCard(name) } catch { return undefined } }

/** a plain site: no rules text, only mana and threshold (Mountain Peaks, Ruins, Lighthouse, Deep Sea…) */
export function isBasicSite(name: string): boolean {
  const d = def(name)
  return !!d && d.type === 'Site' && !(d.text ?? '').trim()
}

/** The forced first site under the Avatar (14 of 15 games where one was offered): "the site under the
 *  starting position of my avatar I typically use for basic sites". A plain site there costs nothing,
 *  because a site's ability matters where it stands; utility and defensive sites wait to be placed.
 *  Then any site that isn't `keepBack` (defensive sites, a plan's wall); null when every site is. */
export function humanFirstSite(state: GameState, ids: string[], keepBack: (name: string) => boolean = () => false): string | null {
  const name = (id: string) => state.cards[id]?.name ?? ''
  return ids.find((id) => isBasicSite(name(id))) ?? ids.find((id) => !keepBack(name(id))) ?? null
}

/** sites where most decks level out: past this many the draw is always a spell */
export const SITE_TARGET = 6

type Thr = { air: number; earth: number; fire: number; water: number }
const ELEMENTS = ['air', 'earth', 'fire', 'water'] as const
const thr = (t: any): Thr => ({ air: t?.air ?? 0, earth: t?.earth ?? 0, fire: t?.fire ?? 0, water: t?.water ?? 0 })
const meets = (have: Thr, need: Thr) => ELEMENTS.every((e) => have[e] >= need[e])

/** the most mana a hand of spells can spend this turn: castable cards (threshold met, cost within
 *  `mana`) packed into the mana available */
export function handSpend(costs: { cost: number; need: Thr }[], mana: number, aff: Thr): number {
  const fit = costs.filter((c) => c.cost <= mana && meets(aff, c.need)).map((c) => c.cost)
  let best = new Set([0])
  for (const c of fit) for (const v of [...best]) if (v + c <= mana) best.add(v + c)
  return Math.max(...best)
}

/** The start-of-turn draw (264 of the user's 315 draws; the old count-only rule 259): "spells are king,
 *  if they can play their turn efficiently and don't need to draw a site. Spell for turn, then avatar
 *  tap and draw a site." Sites ramp slowly to five or six.
 *  The hand is judged by what it can cast: spend this turn's mana on the castable spells (threshold met),
 *  and if what's left over already costs a full turn of mana, the hand holds next turn's plays and mana
 *  is the bottleneck: draw a site. Spells stuck on a threshold count as left over, so a hand short of an
 *  element asks for a site too. Otherwise, a spell. Always a spell with a site already in hand (only one
 *  is played a turn) or six sites in play. The avatar's tap to draw a site covers the slow ramp. */
export function humanDrawPile(state: GameState, me: PlayerId): 'atlas' | 'spellbook' {
  const p = state.players[me]
  if (!p.atlas.length) return 'spellbook'
  if (!p.spellbook.length) return 'atlas'
  const sites = Object.values(state.sites).filter((s) => s.controller === me && !s.isRubble).length
  if (sites >= SITE_TARGET) return 'spellbook'
  const cards = p.hand.map((id) => def(state.cards[id].name)).filter((d) => !!d)
  if (cards.some((d) => d!.type === 'Site')) return 'spellbook'
  const spells = cards.filter((d) => d!.type !== 'Avatar').map((d) => ({ cost: d!.cost ?? 0, need: thr(d!.thresholds) }))
  const mana = p.mana
  const left = spells.reduce((t, c) => t + c.cost, 0) - handSpend(spells, mana, thr(affinity(state, me)))
  return left >= Math.max(mana, 1) ? 'atlas' : 'spellbook'
}

/** The opening-hand mulligan (per card 99 of 120 in the user's non-plan decks; the bot's old rule 80):
 *  "I'm looking for curved out turns, 2 drop into 3 drop into a 4 drop. Meaningful plays."
 *   · spells costing 5 or more, or needing more than 3 of one element, go back
 *   · minions costing 4 or less stay
 *   · a mana artifact stays; other spells stay only if cheap and not a weak opener in measured play,
 *     so situational answers (Grapple Shot, Frost Breath, Chaos Twister) go back
 *   · with three sites, the weakest goes back if it is weak: one that needs a threshold to work, or a
 *     poor opener in measured play; a plain site always stays
 *  Returns up to three hand-card ids, worst first. */
export function curveMulligan(state: GameState, me: PlayerId): string[] {
  const hand = state.players[me].hand.map((id) => ({ id, d: def(state.cards[id].name) }))
  const maxThr = (t: any) => (t ? Math.max(t.air ?? 0, t.earth ?? 0, t.fire ?? 0, t.water ?? 0) : 0)
  const out: { id: string; s: number }[] = []
  const spells = hand.filter((c) => c.d && c.d.type !== 'Site' && c.d.type !== 'Avatar')
  for (const { id, d } of spells) {
    const c = d!.cost ?? 0
    const lift = openingLift(d!.name)
    let s: number
    if (c >= 5 || maxThr(d!.thresholds) > 3) s = 0
    else if (d!.type === 'Minion') s = 9
    else if (d!.type === 'Artifact' && /^Provides/.test(d!.text ?? '')) s = 9
    else if (c <= 2 && lift > -0.5) s = 6
    else s = 2 + Math.min(lift, 0) / 4
    out.push({ id, s })
  }
  const sites = hand.filter((c) => c.d?.type === 'Site')
  if (sites.length >= 3) {
    const siteScore = (d: NonNullable<ReturnType<typeof def>>) => {
      const t = (d.text ?? '').trim()
      if (!t) return 9
      if (/^\(\w\)\(\w\)/.test(t)) return 1
      return 5 + openingLift(d.name)
    }
    const worst = sites.map((c) => ({ id: c.id, s: siteScore(c.d!) })).sort((a, b) => a.s - b.s)[0]
    out.push(worst)
  }
  return out.filter((c) => c.s <= 4.2).sort((a, b) => a.s - b.s).slice(0, 3).map((c) => c.id)
}
