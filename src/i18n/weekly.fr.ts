import type { WeeklyTrophyId } from '../domain/weekly'

const plural = (count: number, one: string, many: string) => (count > 1 ? many : one)
// One formatter, not one per call: the endurance clock asks ten times a second.
const secondsFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const seconds = (value: number) => secondsFormat.format(value)

/** A weekly trophy's name, and its line from the value that won it, the word when one did, and the unit of the ranking. */
type Trophy = readonly [name: string, line: (value: number, word: string, unit: string) => string]

/**
 * Le défi du moment : la même partie pour tous, le temps d'un défi — une
 * semaine, ou deux quand il est prolongé (`WEEKLY_EXTENDED`). Écrit à part de
 * `fr.ts` — qui le reprend sous `weekly` — pour que ses sept langues tiennent
 * dans un seul chantier.
 */
export const weeklyFr = {
  title: 'Défi du moment',
  /** Le temps qui reste avant dimanche 21 h : les jours, les heures, les minutes. */
  duration: (days: number, hours: number, minutes: number) =>
    days > 0 ? `${days} j ${hours} h` : hours > 0 ? `${hours} h ${minutes} min` : `${Math.max(1, minutes)} min`,
  ends: (left: string) => `Fin dans ${left}`,
  closed: 'Ce défi est clos',
  unitSeconds: 's',
  unitPoints: 'points',
  survival: 'Temps de survie',
  noFinish: 'Pas d’arrivée',
  you: 'toi',
  card: {
    play: 'Jouer',
    attempts: (left: number) => (left > 0 ? `${left} ${plural(left, 'tentative', 'tentatives')} aujourd’hui` : 'Plus de tentative aujourd’hui'),
  },
  /** Une spécialité de plusieurs catégories : son nom, et ce qu'elle joue. */
  groups: { nature: { name: 'Nature', rule: 'Mammifères, animaux marins, oiseaux et reptiles, plantes : toute la partie se joue sur ces quatre catégories.' } },
  rules: {
    solo: 'La partie du jour, la même pour tous.',
    endurance: 'Trente secondes au départ, chaque mot te rend du temps. Tiens le plus longtemps possible.',
    delayed: 'La réponse attendue est celle de la question d’avant.',
    reversed: 'Un mot qui se termine par cette lettre. Pays qui se termine en M ? Vietnam !',
    race: 'Trouve dix mots le plus vite possible : le chrono monte et s’arrête au dixième.',
    specialist: 'Une seule catégorie toute la partie : seule la lettre change.',
  },
  screen: {
    back: 'Retour',
    best: 'Mon meilleur',
    rank: 'Mon rang',
    rankOf: (rank: number, players: number) => `${rank === 1 ? '1er' : `${rank}e`} sur ${players}`,
    noBest: 'Pas encore joué',
    introLeft: (left: number) => `${left} ${plural(left, 'tentative', 'tentatives')} du défi du moment`,
    allUsed: 'Tu as joué toutes tes tentatives du jour. Reviens demain, elles reviennent à minuit.',
    slot: {
      used: 'Jouée',
      free: 'Disponible',
      ad: 'Avec une pub',
      plus: 'Avec Premium',
      locked: 'Premium',
    },
    confirmTitle: (n: number) => `Lancer la tentative ${n} ?`,
    confirmBody: 'Une tentative sera utilisée, même si tu quittes en cours de route.',
    confirmGo: 'C’est parti',
    confirmCancel: 'Annuler',
    watchAd: 'Regarder une pub pour une tentative de plus',
    adBusy: 'La pub arrive…',
    adFailed: 'Pas de pub pour l’instant, réessaie dans un instant.',
    goPremium: 'Passer Premium : 3 tentatives par jour',
    tutorial: 'Revoir le tutoriel',
    results: 'Classement du défi',
    refused: 'Plus de tentative disponible pour aujourd’hui.',
    offline: 'Hors ligne : tes tentatives sont comptées sur cet appareil.',
    loading: 'Le défi arrive…',
  },
  intro: {
    kicker: 'Ce défi',
    next: 'J’ai compris',
    try: 'Essayer d’abord',
    skip: 'Passer',
    endurance: {
      steps: [
        ['30 s', 'Tu pars avec trente secondes au chrono.'],
        ['+2 à 4 s', 'Chaque mot valide te rend du temps : plus il est rare, plus il t’en rend.'],
        ['Tant que ça tient', 'La partie dure tant que le chrono n’est pas à zéro.'],
      ],
      table: 'Ce que rend un mot',
      score: 'Ton score est ton temps de survie : le classement le mesure en secondes.',
    },
    delayed: {
      steps: [
        ['A puis B', 'Tu vois une question, tu la valides à vide : le chrono part.'],
        ['À retardement', 'À chaque question, tu réponds à celle d’avant.'],
        ['Soixante secondes', 'Revoir la question à remplir coûte trois secondes.'],
      ],
      score: 'Ton score se compte en points, comme un solo.',
    },
    reversed: {
      steps: [
        ['À l’envers', 'La lettre contraint la fin du mot, pas son début.'],
        ['Un mot qui se termine par cette lettre.', 'Pays qui se termine en M ? Vietnam !'],
        ['Soixante secondes', 'Le reste est une partie comme les autres.'],
      ],
      score: 'Ton score se compte en points, comme un solo.',
    },
    race: {
      steps: [
        ['10 mots', 'Dix mots justes, sur les questions qui défilent.'],
        ['Le chrono monte', 'Il part de zéro et s’arrête à ton dixième mot.'],
        ['Passer coûte 5 s', 'Chaque question passée ajoute cinq secondes. Après trois minutes, la course s’arrête sans arrivée.'],
      ],
      score: 'Ton score est ton temps : le plus rapide gagne.',
    },
    specialist: {
      steps: [
        ['Une catégorie', 'Toute la partie se joue sur la même catégorie, annoncée d’avance.'],
        ['Toutes les lettres', 'Seule la lettre change d’une question à l’autre, jamais deux fois la même de suite.'],
        ['Soixante secondes', 'Le reste est une partie comme les autres.'],
      ],
      score: 'Ton score se compte en points, comme un solo.',
    },
    specialistGroup: {
      steps: [
        ['Un thème', 'Toute la partie se joue sur plusieurs catégories du même thème, annoncées d’avance.'],
        ['La catégorie change', 'Chaque question passe à une autre catégorie du thème, avec une nouvelle lettre.'],
        ['Soixante secondes', 'Le reste est une partie comme les autres.'],
      ],
      score: 'Ton score se compte en points, comme un solo.',
    },
  },
  run: {
    survival: 'Survie',
    bonus: (value: number) => `+${seconds(value)} s`,
  },
  done: {
    record: 'Nouveau record !',
    noRecord: 'Pas de record cette fois',
    yours: 'Cette tentative',
    best: 'Ton record',
    rank: 'Rang provisoire',
    left: (left: number) => (left > 0 ? `Il t’en reste ${left} aujourd’hui` : 'Plus de tentative aujourd’hui'),
    again: 'Retour au défi',
    saving: 'Envoi de ta tentative…',
    notSent: 'Ta tentative n’a pas pu être envoyée. Elle ne comptera pas au classement.',
    words: (count: number) => `${count} ${plural(count, 'mot', 'mots')}`,
  },
  results: {
    title: 'Classement',
    provisional: 'Provisoire : le défi continue',
    final: 'Résultat final',
    podium: 'Le podium',
    mine: 'Ma place',
    board: 'Tous les joueurs',
    trophies: 'Les trophées du défi',
    trophiesHint: 'Un trophée par joueur, jamais deux. Touche pour réagir.',
    noTrophies: 'Les trophées se décident quand assez de joueurs ont joué.',
    empty: 'Personne n’a encore joué ce défi : à toi l’honneur.',
    loadFailed: 'Impossible de charger le classement pour l’instant.',
    retry: 'Réessayer',
    attempts: (count: number) => `${count} ${plural(count, 'tentative', 'tentatives')}`,
    players: (count: number) => `${count} ${plural(count, 'joueur', 'joueurs')}`,
    more: 'Voir plus de joueurs',
    react: 'Réagir',
    reactOnly: 'Seuls ceux qui ont joué ce défi réagissent.',
    back: 'Retour',
    play: 'Jouer',
  },
  trophy: {
    'weekly-rarest': ['Le dénicheur', (_: number, word: string) => `« ${word} », le mot le plus rare du défi`],
    'weekly-original': ['L’original', (value: number) => `${value} ${plural(value, 'mot que personne d’autre n’a écrit', 'mots que personne d’autre n’a écrits')}`],
    'weekly-climber': ['Le grimpeur', (value: number, _: string, unit: string) => `+${seconds(value)} ${unit} entre sa première tentative et sa meilleure`],
    'weekly-streak': ['L’enchaîneur', (value: number) => `une série de ${value} mots`],
    'weekly-fastest': ['L’éclair', (value: number, word: string) => `« ${word} » en ${seconds(value)} s`],
    'weekly-persistent': ['Le têtu', (value: number) => `${value} tentatives sur le défi`],
    'weekly-longest': ['Le mot-fleuve', (value: number, word: string) => `« ${word} », ${value} lettres`],
    'weekly-sheep': ['Le mouton', (value: number) => `${value} ${plural(value, 'mot', 'mots')} en commun avec la foule`],
  } satisfies Record<WeeklyTrophyId, Trophy> as Record<WeeklyTrophyId, Trophy>,
  recap: {
    kicker: 'Défi du moment',
    title: 'Le défi est clos',
    curve: 'Ton record, tentative après tentative',
    rankCurve: 'Ton rang, jour après jour',
    rankDays: ['D', 'L', 'M', 'M', 'J', 'V', 'S'] as readonly string[],
    attempt: (n: number) => `T${n}`,
    finalRank: 'Rang final',
    rankOf: (rank: number, players: number) => `${rank === 1 ? '1er' : `${rank}e`} sur ${players}`,
    best: 'Ton meilleur',
    attempts: (count: number) => `${count} ${plural(count, 'tentative', 'tentatives')}`,
    trophy: 'Ton trophée',
    newOpen: 'Le nouveau défi est ouvert',
    go: 'Voir le nouveau défi',
    results: 'Voir les résultats',
    later: 'Plus tard',
    loading: 'Le récap arrive…',
  },
}

export type WeeklyMessages = typeof weeklyFr
