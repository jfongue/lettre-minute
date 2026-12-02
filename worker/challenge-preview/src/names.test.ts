import { describe, expect, it } from 'vitest'
import { fr } from '../../../src/i18n/fr'
import { en } from '../../../src/i18n/en'
import { de } from '../../../src/i18n/de'
import { es } from '../../../src/i18n/es'
import { it as italian } from '../../../src/i18n/it'
import { nl } from '../../../src/i18n/nl'
import { pt } from '../../../src/i18n/pt'

// The Worker names categories as the game does, without carrying the game's
// i18n (and what it imports) into its bundle: names.json is this copy, and a
// label changed in the game fails here until `npx vitest run worker -u`.
describe('names.json', () => {
  it('holds the game’s name and category labels in each language', async () => {
    const names = Object.fromEntries(
      Object.entries({ fr, en, de, es, it: italian, nl, pt }).map(([lang, messages]) => [
        lang,
        {
          appName: messages.appName,
          categories: Object.fromEntries(Object.entries(messages.categories).map(([id, [label]]) => [id, label])),
        },
      ]),
    )
    await expect(`${JSON.stringify(names, null, 2)}\n`).toMatchFileSnapshot('./names.json')
  })
})
