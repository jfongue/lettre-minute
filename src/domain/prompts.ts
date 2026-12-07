/**
 * Ce que les parties des joueurs disent d'un couple lettre + catégorie : en
 * partie seule, c'est son taux de réussite qui fait ses chances au tirage, plus
 * le nombre de ses mots connus — un couple qu'on quitte sans rien écrire
 * s'efface, un couple qu'on réussit revient. Le serveur ne rend que deux
 * compteurs — combien de parties l'ont tiré, combien l'ont laissé vide —,
 * jamais l'identité de qui a joué : la règle ne lit que la foule.
 */

/** Le carnet d'un couple : les parties qui l'ont tiré, celles qui l'ont laissé vide. */
export interface PromptRecord {
  dealt: number
  passed: number
}

/** Parties fictives, à la réussite de leur catégorie, que chaque couple porte avant les vraies : trois parties ne font pas une réputation. */
export const PULL_EVIDENCE = 12

/**
 * La puissance du taux de réussite qui fait le poids d'un couple : au cube, un
 * couple réussi quatre fois sur cinq sort soixante fois plus qu'un couple
 * réussi une fois sur cinq — X + Mammifères, laissé vide à 80 %, tombe au
 * millième des tirages de sa catégorie.
 */
export const SUCCESS_POWER = 3

/**
 * La partie se durcit à mesure qu'on avance : toutes les `SUCCESS_RAMP_WORDS`
 * questions réussies, la puissance perd `SUCCESS_RAMP_STEP`, jusqu'à
 * `SUCCESS_POWER_MIN`. À 20 réussies, la réussite ne pèse plus que droit :
 * X + Mammifères y sort au centième de sa catégorie au lieu du millième.
 */
export const SUCCESS_RAMP_WORDS = 5
export const SUCCESS_RAMP_STEP = 0.5
export const SUCCESS_POWER_MIN = 1

/** La puissance de la réussite après `answered` questions réussies dans la partie. */
export function successPower(answered: number): number {
  return Math.max(SUCCESS_POWER_MIN, SUCCESS_POWER - SUCCESS_RAMP_STEP * Math.floor(answered / SUCCESS_RAMP_WORDS))
}

/** La réussite la plus basse que le tirage retient : un couple que tout le monde passe revient encore, rarement. */
export const SUCCESS_FLOOR = 0.05

/**
 * Les couples que le mainteneur freine à la main, par langue : leur cote est
 * multipliée par ce facteur, en plus de ce qu'en dit la foule. Jamais zéro,
 * comme la foule. Parties seules seulement : un défi, rejoué sur chaque
 * appareil, ne tire que selon la graine et les dictionnaires.
 */
export const DAMPED_PROMPTS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  // Couleurs : peu de teintes évidentes, et la plupart des joueurs passent.
  fr: { 'couleurs:H': 0.25, 'couleurs:P': 0.25, 'couleurs:T': 0.25 },
}

/**
 * La part des parties où un couple a été réussi, tirée vers celle de sa
 * catégorie tant qu'il a peu joué (`PULL_EVIDENCE`) : un couple encore jamais
 * tiré vaut la moyenne des autres.
 */
export function promptSuccess(record: PromptRecord | undefined, baseline: number): number {
  const dealt = Math.max(0, record?.dealt ?? 0)
  const passed = Math.min(dealt, Math.max(0, record?.passed ?? 0))
  return (dealt - passed + PULL_EVIDENCE * (1 - baseline)) / (dealt + PULL_EVIDENCE)
}

/** Le poids au tirage d'une réussite (`promptSuccess`), à la puissance du moment (`successPower`) : jamais zéro. */
export function successWeight(success: number, power = SUCCESS_POWER): number {
  return Math.max(SUCCESS_FLOOR, Math.min(1, success)) ** power
}

/** Ce à quoi chaque couple d'une catégorie se compare : la part de ses tirages restés vides. */
export function baselinePass(records: readonly (PromptRecord | undefined)[]): number {
  let dealt = 0
  let passed = 0
  for (const record of records) {
    if (!record) continue
    dealt += record.dealt
    passed += record.passed
  }
  return dealt > 0 ? passed / dealt : 0
}
