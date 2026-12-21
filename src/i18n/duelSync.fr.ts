const plural = (count: number, one: string, many: string) => (count > 1 ? many : one)

/**
 * Le duel synchro : le salon et ses pouvoirs, le vote, l'attente, le
 * récapitulatif mot par mot et le podium. Écrit à part de `fr.ts` — qui le
 * reprend sous `duelSync` — pour que ses sept langues tiennent dans un seul
 * chantier.
 */
export const duelSyncFr = {
  cardNote: 'Tous en même temps sur la même partie : le plus gros score gagne.',
  cardPlayers: '2 à 8 joueurs',
  cardGuest: 'Connecte-toi pour jouer avec tes amis.',
  powersTitle: 'Tes pouvoirs',
  powersNone: 'Pas encore de pouvoir : ils se gagnent en montant de niveau.',
  voteTitle: 'Vote les catégories',
  voteLead: (votes: number, kept: number) => `Coche-en jusqu’à ${votes}. Les ${kept} plus votées font la partie.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'voix', 'voix')}`,
  revealTitle: 'Au programme',
  sameGame: 'Mêmes lettres et mêmes catégories pour tous. Chacun à son rythme.',
  loading: 'Les mots arrivent…',
  waitingTitle: 'Ta partie est finie',
  waitingLead: 'Les autres jouent encore. Le classement attend le récap.',
  waitingLate: 'Plus que quelques secondes…',
  secondsLeft: (seconds: number) => `${seconds} s`,
  recapEyebrow: 'Le récap',
  liveTitle: 'Le classement',
  round: (index: number, total: number) => `Couple ${index} sur ${total}`,
  passed: 'passé',
  nothing: 'rien',
  sameWord: 'même mot',
  /** Le bouton du récap qui passe au couple suivant. */
  nextCard: 'Passer',
  toPodium: 'Voir le podium',
  podiumEyebrow: 'Résultat',
  winnerDrum: 'Gagnant…',
  winnerName: (names: string) => `${names} !`,
  winnerYou: 'C’est toi !',
  detailTitle: 'Couple par couple',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'mot', 'mots')} · ${points} pts`,
  tie: 'Égalité !',
  approx: 'à une lettre',
  hushed: 'chrono gelé',
  rematchCall: 'Une revanche est lancée !',
  rematchJoin: 'Rejoindre',
  /** La place libre du salon, qui ouvre la table aux inconnus. */
  seatOpen: 'Toucher pour ouvrir à tous',
  seatPublic: 'Ouverte à tous',
  /** Ce qu'un pouvoir a coûté ou rapporté, après son nom : « Esquive · −3 s ». */
  costSeconds: (seconds: number) => `−${seconds} s`,
  free: 'gratuit',
  bonusPoints: (points: number) => `+${points}`,
  outdated: 'Un joueur de la table doit mettre à jour Lettre Minute pour jouer au duel.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['On vote', 'Chacun coche ses catégories préférées. Les plus votées font la partie.'],
    ['Même partie, même seconde', 'Tout le monde reçoit les mêmes lettres et les mêmes catégories, dans le même ordre. Tes pouvoirs viennent avec toi.'],
    ['Le plus gros score gagne', 'Pendant la partie, tu vois monter le score des autres. À la fin, le récap montre qui a répondu quoi.'],
  ] as readonly (readonly [string, string])[],
}

export type DuelSyncMessages = typeof duelSyncFr
