// The user's habits (bot/human.ts), each checked against hands and positions from their archived games.
import { describe, it, expect } from 'vitest'
import { createGame, featuredDecks, type GameState } from '../src'
import { isBasicSite, humanFirstSite, humanDrawPile, curveMulligan } from '../src/bot/human'
import { hostileSiteWeight } from '../src/bot/eval'
import { placeSite } from './helpers'

const deck = featuredDecks.find((d) => d.name === 'Fire Necromancer (Siege 5th)')!
const foe = featuredDecks.find((d) => d.name === 'Fire Pathfinder (Siege 1st)')!

function withHand(names: string[]): GameState {
  const g = createGame([deck, foe], ['You', 'Bot'], 7, 0)
  g.players[0].hand = names.map((name, i) => { const id = `h${i}`; g.cards[id] = { id, name, owner: 0 } as any; return id })
  return g
}
const sentBack = (names: string[]) => { const g = withHand(names); return curveMulligan(g, 0).map((id) => g.cards[id].name).sort() }

describe("the user's habits", () => {
  it('knows a plain site', () => {
    expect(isBasicSite('Mountain Peaks')).toBe(true)
    expect(isBasicSite('Ruins')).toBe(true)
    expect(isBasicSite('Wuthering Heights')).toBe(false)
    expect(isBasicSite('Sissi Marksmen')).toBe(false)
  })

  it('puts a plain site under the Avatar, and keeps defensive sites for the front', () => {
    const first = (names: string[]) => { const g = withHand(names); const id = humanFirstSite(g, g.players[0].hand, (n) => hostileSiteWeight(n) > 0); return id && g.cards[id].name }
    expect(first(['Lone Tower', 'Mountain Peaks', 'Open Mausoleum'])).toBe('Mountain Peaks')
    expect(first(['Funeral Pyre', 'Ruins', 'Gothic Tower'])).toBe('Ruins')
    expect(first(['Bottomless Pit', 'Perilous Bridge', 'Dark Tower'])).toBe('Dark Tower')
  })

  it('draws a spell when the hand can use the turn, a site when mana or an element is what it lacks', () => {
    const g = withHand(['Sissi Marksmen'])
    const air = (h: GameState) => { h.flow = { ...(h.flow ?? {}), judgeThresh: { 0: { air: 2, earth: 0, fire: 0, water: 0 } } } as any }
    air(g); g.players[0].mana = 2
    expect(humanDrawPile(g, 0)).toBe('spellbook') // casts its 2-drop and the hand is empty: spells are king
    const h = withHand(['Sissi Marksmen', 'Phase Assassin']); air(h); h.players[0].mana = 2
    expect(humanDrawPile(h, 0)).toBe('atlas') // next turn's 3-drop is already in hand: a site
    for (let x = 0; x < 5; x++) placeSite(h, 0, 'Mountain Peaks', x, 0)
    placeSite(h, 0, 'Mountain Peaks', 0, 1)
    expect(humanDrawPile(h, 0)).toBe('spellbook') // six sites: levelled out
    const s = withHand(['Sissi Marksmen', 'Phase Assassin', 'Lone Tower']); air(s); s.players[0].mana = 2
    expect(humanDrawPile(s, 0)).toBe('spellbook') // a site in hand to play already
    const t = withHand(['Phase Assassin']); t.players[0].mana = 3
    expect(humanDrawPile(t, 0)).toBe('atlas') // the mana is there but not the air
    air(t)
    expect(humanDrawPile(t, 0)).toBe('spellbook')
  })

  it('mulligans for a curve, the way the user did', () => {
    // the user's hands (Interrogator decks, Nov–Dec 2026)
    expect(sentBack(['Ruins', 'Funeral Pyre', 'River of Blood', 'Grapple Shot', 'When the Peaks Fell', 'Infiltrate']))
      .toEqual(['Grapple Shot', 'Infiltrate', 'When the Peaks Fell'])
    expect(sentBack(['Dark Tower', 'Troll Bridge', 'Wuthering Heights', 'Vampire Bats', 'The White Death', 'Whirling Blades']))
      .toEqual(['Whirling Blades'])
    expect(sentBack(['Springstem Meadow', 'Wuthering Heights', 'Lighthouse', 'Grapple Shot', 'Sissi Marksmen', 'Phase Assassin']))
      .toEqual(['Grapple Shot'])
    expect(sentBack(['Spore Spouts', 'Deep Sea', 'Peculiar Port', 'Fine Courser', 'Jussi Puffins', 'Highland Falconer']))
      .not.toContain('Highland Falconer')
  })

  it('keeps a curve of cheap minions and plain sites', () => {
    expect(sentBack(['Ruins', 'Lighthouse', 'Mountain Peaks', 'Sissi Marksmen', 'Phase Assassin', 'Gibbous Nightgaunts'])).toEqual([])
  })
})
