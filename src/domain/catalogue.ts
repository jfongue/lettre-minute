export interface CategoryMeta {
  id: string
  label: string
  /** Shown under the prompt, to settle what counts before the player types. */
  hint: string
  /** Level at which the category joins the draw. Level 1 opens the game. */
  unlockLevel: number
  /**
   * An avant-première: Premium owns it from the start, nobody else is offered
   * it, and challenges, bots and the weekly challenge never deal it.
   */
  premiere?: boolean
}

/**
 * Only closed, stable subjects: a word is either a country or it is not, and
 * the answer does not change with the season. Celebrities are deliberately
 * absent — live validation cannot arbitrate them —, and films and series hold
 * the titles everyone knows, the rest left for the players to propose.
 */
export const CATALOGUE: readonly CategoryMeta[] = [
  { id: 'pays', label: 'Pays', hint: 'États de notre monde', unlockLevel: 1 },
  // The ids `animaux` and `objets` keep the names the categories were born
  // with, wider ones: profiles, prompt_stats and the server's rows know them so.
  { id: 'animaux', label: 'Mammifères', hint: 'De la souris à la baleine', unlockLevel: 1 },
  { id: 'couleurs', label: 'Couleurs', hint: 'Teintes et nuances', unlockLevel: 1 },
  { id: 'fruits-legumes', label: 'Fruits et légumes', hint: 'Crus ou cuits', unlockLevel: 2 },
  { id: 'metiers', label: 'Métiers', hint: 'D’hier et d’aujourd’hui', unlockLevel: 3 },
  { id: 'sports', label: 'Sports', hint: 'Disciplines et pratiques', unlockLevel: 4 },
  { id: 'corps-humain', label: 'Parties du corps', hint: 'De la tête aux pieds', unlockLevel: 5 },
  { id: 'matieres', label: 'Matières et éléments', hint: 'Bois, fer, oxygène, feu…', unlockLevel: 6 },
  // The id keeps the name the category was born with: a profile owns its
  // categories under it, and so do the server's prompt_stats.
  { id: 'capitales', label: 'Grandes villes', hint: 'Les plus grandes de leur pays', unlockLevel: 7 },
  { id: 'marques', label: 'Marques', hint: 'Connues de tous', unlockLevel: 8 },
  { id: 'prenoms', label: 'Prénoms', hint: 'D’ici et d’ailleurs', unlockLevel: 9 },
  { id: 'objets', label: 'Petit objet', hint: 'Qui tient dans un sac à dos', unlockLevel: 10 },
  { id: 'plantes', label: 'Plantes', hint: 'Fleurs, arbres, herbes', unlockLevel: 11 },
  { id: 'oiseaux-reptiles', label: 'Oiseaux et reptiles', hint: 'Du moineau au crocodile', unlockLevel: 12 },
  { id: 'animaux-marins', label: 'Animaux marins', hint: 'Poissons, cétacés, coquillages…', unlockLevel: 13 },
  { id: 'vetements', label: 'Vêtements et accessoires', hint: 'Du pull aux lunettes', unlockLevel: 14 },
  { id: 'locomotion', label: 'Moyens de locomotion', hint: 'De la marche au TGV', unlockLevel: 15 },
  // Born avant-premières, Premium's alone; open to everyone since. A Premium
  // member who owned them then keeps them (`FORMER_PREMIERES`, owned.ts).
  { id: 'ingredients', label: 'Ingrédients', hint: 'Du sel au chocolat noir', unlockLevel: 16 },
  { id: 'lieux', label: 'Lieux et bâtiments', hint: 'De la mairie à l’usine', unlockLevel: 17 },
  { id: 'meubles', label: 'Meubles et gros objets', hint: 'Du lit au frigo', unlockLevel: 18 },
  { id: 'electronique', label: 'Appareils électroniques', hint: 'Du téléphone à l’imprimante', unlockLevel: 19 },
  { id: 'geographie', label: 'Fleuves, mers et montagnes', hint: 'Du Rhin à l’Everest', unlockLevel: 20 },
  { id: 'films', label: 'Films et séries', hint: 'Au cinéma ou à la télé', unlockLevel: 99, premiere: true },
]

/** The avant-premières, Premium's alone. */
export function premiereCategoryIds(): string[] {
  return CATALOGUE.filter((category) => category.premiere).map((category) => category.id)
}

/**
 * What every player can be dealt alike — challenges, bots, the weekly
 * challenge: the avant-premières stay out, or Premium would draw other
 * pairs than their opponents. Order kept, so a seed deals what it always did.
 */
export function sharedCategoryIds(available: readonly string[]): string[] {
  const premieres = new Set(premiereCategoryIds())
  return available.filter((id) => !premieres.has(id))
}

export function categoryMeta(id: string): CategoryMeta | null {
  return CATALOGUE.find((category) => category.id === id) ?? null
}

/**
 * A category named before it can be played: its dictionary is
 * still a draft under `src/data/drafts`, so no build ships it and no run can
 * draw it — `availableCategoryIds` is what the draw asks.
 */
export type SoonCategory = Pick<CategoryMeta, 'id' | 'label' | 'hint'>

/**
 * Written, tested, and waiting for their dictionaries to ship; no screen
 * shows them. `src/data/drafts.test.ts`
 * holds them to the answers each of the seven languages will need, and moving
 * one into `CATALOGUE` is what puts it in play.
 */
export const SOON: readonly SoonCategory[] = [
  { id: 'plats', label: 'Plats et boissons', hint: 'De la pizza au café' },
  { id: 'musique', label: 'Musique', hint: 'Instruments, genres et danses' },
  { id: 'langues', label: 'Langues et nationalités', hint: 'On le parle, ou on en vient' },
]

/** Every category the game names, in play or announced — for the menu and the names. */
export function announcedCategories(): readonly (CategoryMeta | SoonCategory)[] {
  return [...CATALOGUE, ...SOON]
}

