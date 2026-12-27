import { describe, expect, it } from 'vitest'
import { withoutArticle } from './titles'

describe('withoutArticle', () => {
  it('leaves out the article of the language', () => {
    const titles: readonly [string, string, string][] = [
      ['fr', 'Le Roi lion', 'Roi lion'], ['fr', 'L’Âge de glace', 'Âge de glace'], ['fr', "l'exorciste", 'exorciste'], ['fr', 'les  Visiteurs', 'Visiteurs'],
      ['en', 'The Lion King', 'Lion King'], ['en', 'A Clockwork Orange', 'Clockwork Orange'], ['es', 'El Rey León', 'Rey León'],
      ['de', 'Der König der Löwen', 'König der Löwen'], ['it', 'Gli Incredibili', 'Incredibili'], ['nl', "'t Schaep", 'Schaep'], ['pt', 'O Rei Leão', 'Rei Leão'],
    ]
    for (const [lang, typed, bare] of titles) expect(withoutArticle(lang, 'films', typed), typed).toBe(bare)
  })

  it('waits for the title after an article typed alone', () => {
    expect(withoutArticle('fr', 'films', 'Le')).toBe('')
    expect(withoutArticle('fr', 'films', 'L’')).toBe('')
  })

  it('keeps a word that only starts like an article, and another language’s article', () => {
    for (const title of ['Léon', 'Là-haut', 'Lascars', 'The Crown', 'Un gars une fille']) expect(withoutArticle('fr', 'films', title), title).toBeNull()
    expect(withoutArticle('en', 'films', 'A-Team')).toBeNull()
  })

  it('touches no category of words', () => {
    expect(withoutArticle('fr', 'pays', 'La France')).toBeNull()
    expect(withoutArticle(undefined, 'films', 'Le Roi lion')).toBeNull()
  })
})
