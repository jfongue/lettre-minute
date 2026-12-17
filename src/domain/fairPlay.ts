/**
 * Plus de mots qu'une partie de soixante secondes n'en a jamais donné à un
 * humain — le record honnête est à trente — : un script qui tape. Une telle
 * partie met son joueur au soft ban des classements, ici comme sur le serveur
 * (`board_ban_on_long_run`, 0160, qui garde la même borne).
 */
export const QUIET_WORDS = 50

export function quietRun(words: number): boolean {
  return words > QUIET_WORDS
}
