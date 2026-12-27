import { describe, expect, it } from 'vitest'
import films from '../data/drafts/fr/films.json'
import type { GameMode } from '../domain/modes'
import { celerityDue, createRun, inspect, submit, type Run } from '../domain/run'
import { buildWordPack, type WordRow } from '../domain/words'
import { createJudge } from './judge'

/** The rule « Films et séries » will be played by, on its real draft: the title's article does not count. */
const usage = { own: {}, crowd: {} }
const pack = buildWordPack('films', films as unknown as WordRow[], 'fr')
const countries = buildWordPack('pays', [['France', 50, 1], ['Laos', 50, 1]], 'fr')
const judge = createJudge([pack, countries], usage)
const on = (letter: string, categoryId = 'films', mode: GameMode = 'solo'): Run => ({
  ...createRun({ seed: 3, categoryIds: ['films'], mode }, mode === 'reversed' ? createJudge([pack], usage, undefined, undefined, undefined, 'last') : judge),
  prompt: { categoryId, letter },
})
const kind = (letter: string, typed: string, categoryId?: string) => inspect(on(letter, categoryId), typed, judge).kind

describe('a title typed with its article', () => {
  it('answers on its first word, with or without it', () => {
    for (const typed of ['Le Roi lion', 'le roi lion', 'Roi lion']) expect(inspect(on('R'), typed, judge).found?.display, typed).toBe('Roi lion')
    expect(kind('E', "l'exorciste")).toBe('accepted')
    expect(kind('A', 'L’Âge de glace')).toBe('accepted')
  })

  it('is refused on the letter of its article', () => {
    expect(kind('L', 'Le Roi lion')).toBe('wrong-letter')
  })

  it('counts once, however it is typed', () => {
    const { run } = submit(on('R'), 'Le Roi lion', judge)
    expect(inspect({ ...run, prompt: { categoryId: 'films', letter: 'R' } }, 'Roi lion', judge).kind).toBe('already')
    expect(inspect({ ...run, prompt: { categoryId: 'films', letter: 'R' } }, 'Le Roi lion', judge).kind).toBe('already')
  })

  it('keeps the titles whose article is their own word, and the foreign ones on both letters', () => {
    expect(kind('L', 'La La Land')).toBe('accepted')
    expect(kind('T', 'The Crown')).toBe('accepted')
    expect(kind('C', 'Crown')).toBe('accepted')
  })

  it('refuses nothing while only the article is typed', () => {
    for (const typed of ['Le', 'le ', 'L’']) expect(kind('R', typed), typed).toBe('empty')
  })

  it('offers an unknown title without its article', () => {
    expect(inspect(on('Z'), 'Le Zorglub masqué', judge)).toMatchObject({ kind: 'unknown', read: 'Zorglub masqué' })
  })

  it('forgives a slip, and lets Célérité wait for the last letter', () => {
    expect(inspect(on('R'), 'Le Roi lyon', judge).found?.approximate).toBe(true)
    const midway = inspect(on('R'), 'Le Roi lio', judge)
    expect(midway.kind).toBe('accepted')
    expect(celerityDue(midway, 'Le Roi lio')).toBe(false)
    expect(celerityDue(inspect(on('R'), 'Le Roi lion', judge), 'Le Roi lion')).toBe(true)
  })

  it('is judged on its last letter in a reversed run', () => {
    const reversed = createJudge([pack], usage, undefined, undefined, undefined, 'last')
    expect(inspect(on('N', 'films', 'reversed'), 'Le Roi lion', reversed).found).toMatchObject({ display: 'Roi lion', approximate: false })
  })

  it('changes nothing for a category of words', () => {
    expect(kind('F', 'la France', 'pays')).toBe('wrong-letter')
    expect(kind('L', 'la France', 'pays')).toBe('unknown')
    expect(kind('F', 'France', 'pays')).toBe('accepted')
  })
})
