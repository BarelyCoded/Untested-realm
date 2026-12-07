// Saving an edit to a built-in deck. The builder's Save did nothing, silently, for any deck whose NAME
// matched a built-in list (the player's Interrogator lists and the Siege decks are all built in), so
// cards added or removed were gone on the next visit. Now the edit is saved as the player's own deck
// under the same name, it takes the built-in's place in the pickers, and Save says what it did.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, fireEvent, cleanup } from '@testing-library/react'
import DeckBuilder from '../src/components/DeckBuilder'
import { loadDecks, saveDeck, deleteDeckById } from '../src/App'

beforeEach(() => localStorage.clear())
afterEach(() => cleanup())

const NAME = 'Aerator Siege'
const stored = () => JSON.parse(localStorage.getItem('sorcery-decks') ?? '[]') as any[]
const count = (d: any) => Object.values(d.spellbook as Record<string, number>).reduce((a, b) => a + b, 0)

describe('Save keeps an edit to a built-in deck', () => {
  it('removing a card and pressing Save stores the deck and survives leaving the builder', () => {
    const builtIn = loadDecks().find((d) => d.name === NAME)!
    expect(builtIn.id).toBe(`starter:${NAME}`)
    const first = render(<DeckBuilder onBack={vi.fn()} />)
    fireEvent.change(document.querySelector('.db-toolbar select')!, { target: { value: builtIn.id } })
    fireEvent.click(document.querySelector('.db-deck .db-row button')!) // − on the first spellbook card
    fireEvent.click([...document.querySelectorAll('.db-toolbar button')].find((b) => b.textContent === 'Save')!)
    expect(document.querySelector('[data-link-msg]')!.textContent).toMatch(/Saved "Aerator Siege" as your own deck/)
    expect(stored()).toHaveLength(1)
    expect(stored()[0].name).toBe(NAME)
    expect(stored()[0].id.startsWith('starter:')).toBe(false)
    expect(count(stored()[0])).toBe(count(builtIn) - 1)
    first.unmount()

    // back in the builder (and in every picker): one deck of that name, the edited one
    const mine = loadDecks().filter((d) => d.name === NAME)
    expect(mine).toHaveLength(1)
    expect(count(mine[0])).toBe(count(builtIn) - 1)

    // a second edit to the saved deck saves too (it was blocked by name as well)
    render(<DeckBuilder onBack={vi.fn()} />)
    fireEvent.change(document.querySelector('.db-toolbar select')!, { target: { value: mine[0].id } })
    fireEvent.click(document.querySelector('.db-deck .db-row button')!)
    fireEvent.click([...document.querySelectorAll('.db-toolbar button')].find((b) => b.textContent === 'Save')!)
    expect(document.querySelector('[data-link-msg]')!.textContent).toBe('Saved "Aerator Siege".')
    expect(stored()).toHaveLength(1)
    expect(count(stored()[0])).toBe(count(builtIn) - 2)

    // deleting it brings the built-in list back
    deleteDeckById(stored()[0].id)
    const back = loadDecks().filter((d) => d.name === NAME)
    expect(back).toHaveLength(1)
    expect(back[0].id).toBe(`starter:${NAME}`)
    expect(count(back[0])).toBe(count(builtIn))
  })

  it('an untouched built-in deck is not copied into your decks', () => {
    const builtIn = loadDecks().find((d) => d.name === NAME)!
    expect(saveDeck(structuredClone(builtIn)).id).toBe(`starter:${NAME}`)
    expect(stored()).toHaveLength(0)
    render(<DeckBuilder onBack={vi.fn()} />)
    fireEvent.change(document.querySelector('.db-toolbar select')!, { target: { value: builtIn.id } })
    fireEvent.click([...document.querySelectorAll('.db-toolbar button')].find((b) => b.textContent === 'Save')!)
    expect(document.querySelector('[data-link-msg]')!.textContent).toMatch(/nothing changed, so there is nothing to save/)
    expect(stored()).toHaveLength(0)
  })
})
