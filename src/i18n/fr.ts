import type { Goal, NamedAchievementId } from '../domain/achievements'
import { PALETTE, type Milestone } from '../domain/avatar'
import { announcedCategories } from '../domain/catalogue'
import type { TrophyId } from '../domain/challenge'
import type { FaceOff } from '../domain/rivalry'
import type { PeriodId, StatId } from '../domain/leaderboards'
import type { PowerId, Spell } from '../domain/powers'
import type { RarityTier } from '../domain/rarity'
import type { BonusId } from '../domain/bonus'
import type { AuthError, BanOutcome, BlockOutcome, ChallengeInviteOutcome, FriendRequestOutcome, InviteOutcome, TesterInviteOutcome, VoteOutcome } from '../lib/cloud'
import type { PushState } from '../lib/native'
import { weeklyFr } from './weekly.fr'
import { rankedFr } from './ranked.fr'
import { duelSyncFr } from './duelSync.fr'
import { openChallengeFr } from './openChallenge.fr'

interface LeaderboardText {
  label: string
  caption: string
  unit: (count: number) => string
}

const plural = (count: number, one: string, many: string) => (count > 1 ? many : one)
/** A trophy's name, and its line from the value that won it and the word, when one did. */
type Trophy = readonly [name: string, line: (value: number, word: string) => string]

// One formatter, not one per call: the endurance clock asks ten times a second.
const secondsFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })
const seconds = (value: number) => secondsFormat.format(value)

/**
 * The reference wording: every other language is typed against it, so a key
 * added here and forgotten elsewhere fails the build rather than the player.
 */
export const fr = {
  /** BCP 47 tag, for numbers and for `<html lang>`. */
  tag: 'fr-FR',
  /** Stacked in two lines on the home screen, hence two words. */
  appName: ['Lettre', 'Minute'] as [string, string],
  language: { confirm: 'Valider' },
  loading: 'Chargement…',
  wait: 'Un instant…',
  cancel: 'Annuler',
  loadFailed: 'Le dictionnaire n’a pas pu être chargé. Réessaie.',

  home: {
    haveAccount: 'Déjà un compte ? Se connecter',
    tagline: (seconds: number) => `Une lettre · un thème · ${seconds} secondes`,
    play: 'Jouer',
    /** Le second appel à l’action de l’accueil : les défis et le duel. */
    multiplayer: 'Jouer entre amis',
    multiplayerNews: 'Lance ton premier duel ou défi',
    menu: 'Menu : profil, amis, options',
    friendRequests: (count: number) => (count === 1 ? 'une demande d’ami' : `${count} demandes d’ami`),
    /** La pastille du menu, lue à voix haute : une tuile d'avatar gagnée à essayer. */
    avatarNews: 'nouvel avatar à essayer',
    level: (level: number) => `Niveau ${level}`,
    bestScore: 'meilleur score',
    runs: (count: number) => plural(count, 'partie', 'parties'),
    wordsFound: 'mots trouvés',
    bestCombo: 'meilleure série',
    myCategories: 'Mes catégories',
    links: { profile: 'Profil', stats: 'Statistiques', requests: 'Mes demandes', categories: 'Catégories' },
    news: (count: number) => `${count} ${plural(count, 'nouveauté', 'nouveautés')}`,
    queueWaiting: 'Des mots attendent ton avis',
  },

  tutorial: {
    hello: 'Laisse-moi t’expliquer le principe…',
    letter: 'Une lettre',
    theme: 'Un thème',
    ask: 'Tape une couleur en',
    hint: (word: string) => `Indice : « ${word} »`,
    solved: 'Bravo !',
    next: 'Place à la vraie partie…',
    skip: 'Passer',
  },

  modes: {
    title: 'Modes de jeu',
    lead: 'La réserve des modes : ils se jouent sans pouvoir, et leur score ne reste qu’à l’écran.',
    back: 'Retour',
    solo: 'Partie normale',
    soloHint: 'Le solo d’aujourd’hui : une lettre, un thème, soixante secondes.',
    delayed: 'Retard',
    delayedHint: 'La réponse attendue est celle de la question d’avant.',
    endurance: 'Endurance',
    enduranceHint: 'Trente secondes, et chaque mot t’en rend deux à quatre selon sa rareté.',
    reversed: 'Renversé',
    reversedHint: 'Un mot qui se termine par cette lettre. Pays qui se termine en M ? Vietnam !',
    race: 'Course',
    raceHint: 'Dix mots justes, le plus vite possible.',
    specialist: 'Focus',
    specialistHint: 'Une seule catégorie, toutes les lettres.',
    seconds: (seconds: number) => `${seconds} s`,
    answerTo: 'À remplir',
    armNote: 'Valide à vide : c’est là que le chrono part.',
    recall: (seconds: number) => `Voir à remplir −${seconds} s`,
    /** La leçon de chaque mode de la réserve, jouée à chaque fois qu'on le choisit. */
    lesson: {
      delayed: {
        hello: 'Le retard tient en une règle : la réponse attendue est celle de la question d’avant.',
        askA: 'Question A. Ne remplis rien et valide : le chrono part.',
        askB: 'Question B. À toi de répondre… à la question A.',
      },
      endurance: {
        hello: 'Chaque mot te rend des secondes : plus il est rare, plus il t’en rend, et le chrono repart.',
        ask: (letter: string) => `Tape une couleur en ${letter} et valide : elle te rend de 2 à 4 secondes.`,
      },
      reversed: {
        hello: 'Un mot qui se termine par cette lettre. Pays qui se termine en M ? Vietnam !',
        ask: (letter: string) => `Tape une couleur qui finit par ${letter}.`,
      },
      race: {
        hello: 'Dix mots justes, le plus vite possible : le chrono monte, et il s’arrête au dixième.',
        ask: (letter: string) => `Tape une couleur en ${letter} : c’est le premier des dix.`,
      },
      specialist: {
        hello: 'Une seule catégorie toute la partie : seule la lettre change.',
        ask: (letter: string) => `Tape une couleur en ${letter} : la question suivante sera encore une couleur.`,
      },
    },
  },

  countdown: {
    lineup: 'Au programme',
    swapping: 'Échange en cours…',
    swapHint: (swaps: number, reserve: number) => `Échange : touche un thème pour l’échanger · ${swaps} ${plural(swaps, 'échange', 'échanges')} · ${reserve} en réserve`,
  },

  run: {
    meta: (words: number, skips: number) =>
      `${words} ${plural(words, 'mot', 'mots')} · ${skips} ${plural(skips, 'passé', 'passés')}`,
    placeholder: (letter: string) => `un mot en ${letter}…`,
    fieldLabel: (letter: string, category: string) => `Mot en ${letter}, catégorie ${category}`,
    placeholderLast: (letter: string) => `un mot qui finit par ${letter}…`,
    fieldLabelLast: (letter: string, category: string) => `Mot qui finit par ${letter}, catégorie ${category}`,
    placeholderFree: 'un mot, n’importe quelle lettre…',
    fieldLabelFree: (category: string) => `Mot de n’importe quelle lettre, catégorie ${category}`,
    skip: (seconds: number) => `Passer −${seconds} s`,
    skipFree: 'Passer · gratuit',
    submit: 'Valider',
    secondsUnit: 's',
    approximate: 'orthographe approchée',
    oneLetterOff: 'à une lettre près…',
    startsWith: (letter: string) => `commence par ${letter}`,
  endsWith: (letter: string) => `finit par ${letter}`,
    already: 'déjà donné',
    unknown: 'inconnu du dictionnaire',
    proposed: 'proposé, merci',
    propose: 'le proposer',
  },

  offer: {
    title: 'Nouvelle catégorie',
    more: (count: number) => `encore ${count} à choisir`,
    adNotice: 'Une courte pub suivra ton choix : c’est elle qui soutient le créateur du jeu. Merci !',
    confirm: 'Valider',
    pickFirst: 'Touche une carte',
    joined: 'rejoint tes parties',
  },


  over: {
    levelWord: 'Niveau',
    levelReward: 'Une récompense t’attend.',
    adNotice: 'Petite pause pub…',
    timeUp: 'Temps écoulé',
    points: 'points',
    survived: 'secondes de survie',
    raceTime: 'secondes pour dix mots',
    noFinish: 'Pas d’arrivée',
    arrived: 'Arrivée !',
    seconds: (seconds: number) => `+${seconds} s`,
    empty: 'Pas un seul mot. Ça arrive.',
    next: 'Continuer',
    earned: (count: number) => plural(count, 'Débloqué', 'Débloqués'),
    customize: 'Personnaliser mon avatar',
    words: (count: number) => plural(count, 'mot', 'mots'),
    bestCombo: 'meilleure série',
    newRecord: 'nouveau record',
    record: 'record',
    dayBoard: 'Classement du jour',
    mineNote: (count: number) =>
      `dont ${count} ${plural(count, 'mot que tu as fait entrer au dictionnaire', 'mots que tu as fait entrer au dictionnaire')}`,
    proposals: 'Mots proposés',
    proposalsLead: 'Tu les as proposés pendant cette partie : tant qu’ils attendent, tu peux corriger leur orthographe ou retirer la demande.',
    keepTitle: 'Garde cette partie',
    keepLead: 'Crée un compte ou connecte-toi : cette partie et toute ta progression y entrent tout de suite.',
    replay: 'Rejouer',
    home: 'Accueil',
    level: (level: number) => `Niveau ${level}`,
    towards: (into: number, span: number, next: number) => `${into} / ${span} XP vers le niveau ${next}`,
    levelUp: 'Niveau supérieur',
    levelReached: (level: number) => `Niveau ${level} atteint`,
  },

  support: {
    title: 'Un petit coup de pouce ?',
    lead: 'Merci d’avoir joué ! Je suis un petit développeur français… Pour m’encourager, tu peux parler du jeu autour de toi et mettre 5 étoiles !',
    later: 'Plus tard',
    ok: 'Okay !',
    close: 'Fermer',
    hello:
      'Coucou, moi c’est Jérémy !\nJe suis un développeur français indépendant et je crée Lettre Minute sur mon temps libre.\nSi le jeu t’a plu, ton soutien m’aiderait énormément, même 1 € compte.\nMerci du fond du cœur !',
  },

  account: {
    register: 'Créer un compte',
    logIn: 'Se connecter',
    name: 'Nom de compte',
    email: 'Adresse mail',
    password: 'Mot de passe',
    submitRegister: 'Créer mon compte',
    submitLogIn: 'Me connecter',
    confirmationSent: (email: string) => `Un lien de confirmation est parti à ${email}.`,
    google: 'Continuer avec Google',
    or: 'ou',
    forgot: 'Mot de passe oublié ?',
    resetLead: 'Entre l’adresse de ton compte : un code t’y attend.',
    sendCode: 'Recevoir un code',
    codeSent: (email: string) => `Code envoyé à ${email}. Il reste valable dix minutes.`,
    code: 'Code reçu par mail',
    newPassword: 'Nouveau mot de passe',
    submitReset: 'Changer le mot de passe',
    backToLogIn: 'Retour à la connexion',
    nameLead: 'Dernière étape : le nom sous lequel le classement t’affiche et tes amis te trouvent.',
    submitName: 'Valider ce nom',
    errors: {
      unreachable: 'Le serveur ne répond pas. Réessaie dans un instant.',
      'email-taken': 'Cette adresse a déjà un compte : connecte-toi plutôt.',
      'weak-password': 'Mot de passe trop faible : six caractères au moins.',
      'short-password': 'Mot de passe trop court : six caractères au moins.',
      'wrong-credentials': 'Adresse ou mot de passe incorrect.',
      'invalid-email': 'Cette adresse n’est pas valide.',
      'wrong-code': 'Code incorrect ou expiré.',
      'rate-limited': 'Trop d’essais d’un coup. Patiente une minute.',
      'name-length': 'Le nom fait entre 2 et 24 caractères.',
      'name-reserved': 'Ce nom est réservé.',
      'name-taken': 'Ce nom est déjà pris.',
    } satisfies Record<AuthError, string> as Record<AuthError, string>,
  },

  boards: {
    title: 'Classement',
    day: {
      label: 'Jour',
      caption: 'Meilleure partie d’aujourd’hui',
      empty: 'Personne n’a encore joué aujourd’hui.',
    },
    week: {
      label: 'Semaine',
      caption: 'Meilleure partie de la semaine',
      empty: 'Personne n’a encore joué cette semaine.',
    },
    discoveries: {
      label: 'Découvertes',
      caption: 'Mots que personne n’avait écrits depuis une semaine',
      empty: 'Aucune découverte cette semaine : à toi d’ouvrir le bal.',
    },
    words: (count: number) => plural(count, 'mot', 'mots'),
    /** « 1er », « 2e », « 17e » : a place on the board, as a French poster prints it. */
    ordinal: (rank: number) => (rank === 1 ? '1er' : `${rank}e`),
    entered: (place: string) => `Entrée · ${place}`,
    climbed: (places: number, place: string) => `+${places} ${plural(places, 'place', 'places')} · ${place}`,
    held: (place: string) => `Toujours ${place}`,
    more: (count: number) => `Voir le classement complet (${count})`,
    less: 'Voir moins',
    all: 'Tous les classements',
    plus: 'Plus…',
    me: 'Moi',
  },

  leaderboards: {
    periods: { day: 'Jour', week: 'Semaine', all: 'Total' },
    scope: { title: 'Langue des parties', all: 'Tous', mine: 'Parties dans ta langue' },
    stats: {
      best: { label: 'Meilleure partie', caption: 'Le plus gros score en une partie', unit: () => 'pts' },
      points: { label: 'Points', caption: 'Tous les points marqués, partie après partie', unit: () => 'pts' },
      runs: { label: 'Parties', caption: 'Le nombre de parties jouées', unit: (count: number) => plural(count, 'partie', 'parties') },
      words: { label: 'Mots trouvés', caption: 'Tous les mots justes, partie après partie', unit: (count: number) => plural(count, 'mot', 'mots') },
      discoveries: { label: 'Découvertes', caption: 'Mots que personne n’avait écrits depuis une semaine', unit: (count: number) => plural(count, 'mot', 'mots') },
      combo: { label: 'Série', caption: 'La plus longue série de mots d’affilée', unit: (count: number) => plural(count, 'mot', 'mots') },
      added: { label: 'Mots ajoutés', caption: 'Mots proposés, puis validés par les modérateurs', unit: (count: number) => plural(count, 'mot', 'mots') },
      moderation: { label: 'Verdicts confirmés', caption: 'Votes que le verdict final a suivis', unit: (count: number) => plural(count, 'vote', 'votes') },
    } satisfies Record<StatId, LeaderboardText> as Record<StatId, LeaderboardText>,
    empty: { day: 'Personne n’y figure encore aujourd’hui.', week: 'Personne n’y figure encore sur ce défi.', all: 'Personne n’y figure encore.' },
    offline: 'Le classement ne répond pas pour l’instant.',
    retry: 'Réessayer',
    you: 'Ta place',
    absent: 'Tu n’y figures pas encore : à toi de jouer.',
    anonymous: 'Crée un compte pour figurer aux classements.',
    guest: 'Ta ligne « Moi » est comptée sur cet appareil. Connecte-toi pour figurer au classement de tous.',
    signIn: 'Se connecter',
    runs: 'Parties',
    solo: 'Solo',
    challenge: 'Défi',
    weekly: {
      current: 'Défi en cours',
      total: 'Total',
      currentCaption: 'Le meilleur résultat de chacun sur ce défi',
      week: (n: number) => `Défi n° ${n}`,
      score: 'pts',
      survival: 's',
      empty: 'Aucun défi terminé pour l’instant.',
      offline: 'Le défi ne répond pas pour l’instant.',
    },
  },

  menu: {
    title: 'Menu',
    close: 'Fermer',
    panes: { profile: 'Profil', social: 'Social', options: 'Options' },
    editAvatarLabel: 'Modifier mon avatar',
    anonymous: 'Joueur anonyme',
    standing: (level: number, record: string) => `Niveau ${level} · record ${record}`,
    signedInAs: (email: string) => `Connecté avec ${email}`,
    logOut: 'Se déconnecter',
  logOutWarning: 'Ton compte garde tes parties ; cet appareil, lui, repart de zéro.',
    accountTitle: 'Ton compte',
    accountLead:
      'Tes parties te suivent d’un appareil à l’autre, ton nom entre au classement et tes amis peuvent te trouver.',
    offline: 'Hors ligne : ta progression reste sur cet appareil.',
    back: 'Retour',
    pages: { stats: 'Statistiques', requests: 'Mes demandes', categories: 'Mes catégories', boards: 'Classements', avatar: 'Avatar et succès', premium: 'Premium' },
    achievements: 'Succès',
    support: 'Soutenir le créateur',
  },

  social: {
    requests: {
      sent: (name: string) => `Demande envoyée à ${name}.`,
      accepted: (name: string) => `${name} t’avait déjà demandé : vous êtes amis.`,
      already: () => 'Vous êtes déjà amis, ou ta demande attend sa réponse.',
      self: () => 'C’est ton propre nom.',
      unknown: () => 'Aucun compte à ce nom.',
      anonymous: () => 'Crée un compte pour ajouter des amis.',
      unreachable: () => 'Le serveur ne répond pas. Réessaie dans un instant.',
    } satisfies Record<FriendRequestOutcome, (name: string) => string> as Record<
      FriendRequestOutcome,
      (name: string) => string
    >,
    noServer: 'Les amis demandent une connexion au serveur du jeu, absente pour l’instant.',
hostSignIn: 'Les amis passent par ton compte : connecte-toi pour retrouver les joueurs que tu croises au classement.',
    needAccount: 'Un ami te trouve par ton nom de compte : crée-le d’abord, tes parties déjà jouées te suivent.',
    createAccount: 'Créer mon compte',
    add: 'Ajouter un ami',
    /** The Social tab's card: what a friend types to find you. */
    nameLabel: 'Ton nom de joueur',
    share: 'Partager',
    incomingCount: (count: number) => `${count} ${plural(count, 'demande', 'demandes')}`,
    wantsFriend: 'veut être ton ami',
    sortLabel: 'Trier tes amis',
    sortRecord: 'Record',
    sortAlpha: 'A–Z',
    level: (level: number) => `Niv. ${level}`,
    noRecord: 'pas encore joué',
    elsewhere: (sent: number, blocked: number) =>
      [sent > 0 && `${sent} ${plural(sent, 'demande envoyée', 'demandes envoyées')}`, blocked > 0 && `${blocked} ${plural(blocked, 'bloqué', 'bloqués')}`]
        .filter(Boolean)
        .join(' · '),
    hasGame: 'A déjà le jeu',
    noGame: 'N’a pas le jeu',
    namePlaceholder: 'Son nom de joueur',
    inviteLead: 'Envoie-lui le lien du jeu, ou une invitation par e-mail : s’il crée son compte avec cette adresse, vous serez amis tout de suite.',
    /** What a chat app receives: the invitation page names who sent it. */
    inviteText: (link: string) => `Viens jouer à Lettre Minute avec moi ! ${link}`,
    otherApps: 'Autre…',
    discordCopied: 'Lien copié : colle-le dans Discord.',
    byEmail: 'Par e-mail',
    emailPlaceholder: 'Son adresse e-mail',
    testerInvites: {
      sent: (email: string) => `${email} reçoit ton invitation. S’il crée son compte avec cette adresse, vous serez amis.`,
      already: (email: string) => `${email} a déjà été invité.`,
      invalid: () => 'Cette adresse e-mail ne semble pas valide.',
      limit: () => 'Cinq invitations par jour au plus : réessaie demain.',
      anonymous: () => 'Crée un compte pour inviter tes amis.',
      unreachable: () => 'Le serveur ne répond pas. Réessaie dans un instant.',
    } satisfies Record<TesterInviteOutcome, (email: string) => string> as Record<TesterInviteOutcome, (email: string) => string>,
    copied: 'Copié : colle-le dans un message.',
    shareFailed: 'Le partage n’a pas marché. Réessaie.',
    sendInvite: 'Envoyer l’invitation',
    send: 'Envoyer la demande',
    loadFailed: 'Impossible de charger tes amis pour l’instant.',
    incoming: 'Demandes reçues',
    accept: 'Accepter',
    decline: 'Refuser',
    friends: 'Mes amis',
    none: 'Pas encore d’amis. Ajoute-les par leur nom de joueur, ou invite-les.',
    outgoing: 'En attente de réponse',
    stats: (level: number, week: string, record: string) => `Niv. ${level} · semaine ${week} · record ${record}`,
    remove: 'Retirer',
    keep: 'Garder',
    moderator: 'modérateur',
    moderatorShort: 'M',
    elect: 'Élire modérateur',
    electLabel: (name: string) => `Proposer à ${name} de devenir modérateur`,
    invites: {
      sent: (name: string) => `${name} reçoit ta proposition de devenir modérateur.`,
      already: (name: string) => `${name} est déjà modérateur, ou a déjà reçu la proposition.`,
      'not-friend': (name: string) => `${name} doit être ton ami, avec un compte nommé.`,
      forbidden: () => 'Seul un modérateur peut en élire un autre.',
      unreachable: () => 'Le serveur ne répond pas. Réessaie dans un instant.',
    } satisfies Record<InviteOutcome, (name: string) => string> as Record<InviteOutcome, (name: string) => string>,
    blocked: 'Bloqués',
    unblock: 'Débloquer',
    openFriend: (name: string) => `Voir la fiche de ${name}`,
    faceOff: 'Face à face',
    won: (count: number) => plural(count, 'victoire', 'victoires'),
    tied: (count: number) => plural(count, 'égalité', 'égalités'),
    lost: (count: number) => plural(count, 'défaite', 'défaites'),
    myPoints: 'tes points',
    theirPoints: 'ses points',
    together: 'Défis ensemble',
    togetherNone: 'Pas encore de défi ensemble.',
    settling: 'Calcul du bilan…',
    historyFailed: 'Impossible de charger vos défis pour l’instant.',
    players: (count: number) => `${count} ${plural(count, 'joueur', 'joueurs')}`,
    outcomes: { won: 'Gagné', lost: 'Perdu', tie: 'Égalité', open: 'En cours', void: 'Non compté' } satisfies Record<FaceOff, string> as Record<FaceOff, string>,
    rank: (rank: number) => (rank === 1 ? '1er' : `${rank}e`),
    you: 'Toi',
    notPlayed: (name: string) => `${name} n’a pas joué`,
    youNotPlayed: 'Tu n’as pas joué',
    challengeFriend: 'Lancer un défi',
    removeNamed: (name: string) => `Retirer ${name}`,
  },

  stats: {
    empty: 'Joue une partie : tes statistiques commencent ici.',
    partial: 'Le détail ne remonte pas à toutes tes parties.',
    average: 'moyenne des 10 dernières',
    best: 'record',
    trend: 'vs les 10 d’avant',
    week: 'parties en 7 jours',
    curve: (count: number) => `Tes ${count} dernières parties`,
    curveLabel: (count: number, top: string) => `Courbe de tes ${count} dernières parties, au mieux ${top} points`,
    recent: 'Parties récentes',
    hideHistory: 'Replier l’historique',
    more: 'Voir plus',
    oldChallenges: (count: number) => `Anciens défis (${count})`,
    wonBy: (name: string) => `${name} a gagné`,
    youWon: 'Tu as gagné',
    noWinner: 'Personne n’a joué',
    runLine: (words: number, combo: number) => `${words} ${plural(words, 'mot', 'mots')} · série de ${combo}`,
    topWords: 'Mots les plus dits',
    times: (count: number) => `${count} fois`,
    byCategory: 'Par catégorie',
    categoryLine: (runs: number, words: number) =>
      `${runs} ${plural(runs, 'partie', 'parties')} · ${words} ${plural(words, 'mot', 'mots')}`,
    perWord: (points: string) => `${points} pts/mot`,
    secondsPerWord: (seconds: string) => `${seconds} s/mot`,
    passRate: (percent: string) => `${percent} % passés`,
    bestWord: (word: string, points: number) => `Meilleur mot : ${word} · ${points} pts`,
    recapWords: 'Mots dits',
    points: 'pts',
  },

  requests: {
    exists: 'Déjà existant !',
    newsTitle: (count: number) => (count === 1 ? 'Ton mot est entré au dictionnaire !' : `${count} de tes mots sont entrés au dictionnaire !`),
    newsLead: 'Merci ! Tout le monde peut désormais les jouer.',
    newsReveal: '+1 révélation',
    newsOk: 'Super !',
    newsOpen: 'Mes demandes',
    offline: 'Sans serveur, tes propositions attendent sur cet appareil.',
    banned: 'Tes propositions sont suspendues : trop de tes mots ont été refusés par les modérateurs.',
    loadFailed: 'Impossible de charger tes demandes pour l’instant.',
    empty: 'Aucune demande pour l’instant. En partie, un mot inconnu du dictionnaire se propose d’une touche.',
    added: 'Ajoutés grâce à toi',
    noneAdded: 'Aucun encore : un mot entre quand deux à sept modérateurs l’ont validé.',
    /** Sous un mot entré : combien de parties l’ont joué depuis. */
    plays: (count: number): string => (count === 0 ? 'pas encore joué' : count === 1 ? 'joué une fois' : `joué ${count} fois`),
    /** « Ajoutés grâce à toi » se replie sur ses dix derniers. */
    more: (count: number) => `Voir plus (${count})`,
    less: 'Voir moins',
    fresh: 'nouveau',
    locked: 'en cours de modération',
    pending: 'En attente',
    mine: 'ton mot',
    entered: 'entré au dictionnaire',
    queued: 'pas encore envoyé',
  removal: 'retrait proposé',
    rejected: 'Refusées',
    correct: 'Corriger',
    correctLabel: (word: string) => `Corriger « ${word} »`,
    sameLetter: (letter: string) => `Le mot doit toujours commencer par ${letter}.`,
    withdraw: 'Retirer',
    save: 'Enregistrer',
    failed: 'Le serveur n’a pas répondu. Réessaie.',
  },

  moderation: {
    title: 'Modération',
    superTitle: 'Super modérateur',
    lead: 'Tu juges les mots proposés par les joueurs : deux à sept « correct » font entrer un mot, d’autant moins qu’il y a de mots à juger, et deux suffisent dans une langue qui compte peu de juges ; deux « incorrect » le bloquent. Chaque « je ne sais pas » demande deux « correct » de plus, et une demi-voix de plus pour bloquer.',
    superLead: 'Ta voix compte double, mais jamais seule : deux à sept « correct » font entrer un mot, d’autant moins qu’il y a de mots à juger, et ton seul « incorrect » le bloque. Les cas spéciaux n’attendent que les super modérateurs.',
    score: (score: number) => `Exigence : ${score}/100`,
    scoreLead: 'Ton score monte quand les autres modérateurs partagent tes refus, et baisse quand ils refusent un mot que tu as validé.',
    scoreSoon: 'Ton score d’exigence apparaîtra dès qu’un mot que tu as jugé sera tranché.',
    claim: {
      button: (xp: number) => `Récupérer +${xp} XP`,
      pending: (count: number) => `${count} ${plural(count, 'vote tranché', 'votes tranchés')}`,
      title: 'Tes votes tranchés',
      followed: (agreed: number, settled: number) => `${agreed}/${settled} suivis par le verdict`,
      others: (count: number) => `et ${count} ${plural(count, 'autre', 'autres')}`,
      collect: (xp: number) => (xp > 0 ? `Encaisser +${xp} XP` : 'Fermer'),
      skip: 'Tout voir',
      capped: 'plafond',
      notFollowed: 'pas suivi',
      status: {
        add: { accepted: 'entré', rejected: 'refusé' },
        ban: { accepted: 'retiré', rejected: 'gardé' },
      },
    },
    space: {
      title: 'Espace modérateur',
      waiting: (count: number) => plural(count, 'mot attend ta voix', 'mots attendent ta voix'),
      go: 'Lancer une session',
      idleTitle: 'File à jour',
      entered: 'Entrés avec toi',
      blocked: 'Bloqués avec toi',
      confirmed: 'Votes confirmés',
      scoreLabel: 'Exigence',
      rules: 'Comment ça marche',
    },
    impact: {
      played: (plays: number) => `joué ${plural(plays, 'une fois', `${plays} fois`)} cette semaine`,
    },
    rewards: {
      lead: 'Chaque vote que le verdict final confirme te rapporte de l’XP, ajouter ou refuser à égalité. « Je ne sais pas » ne coûte rien.',
    },
    profiles: {
      open: (count: number) => `Profils à juger · ${count}`,
      title: 'Profils à juger',
      lead: 'Ces joueurs voient beaucoup de leurs mots refusés. À toi de dire s’ils peuvent continuer à en proposer.',
      latest: 'Ses derniers mots',
      back: 'Retour à mes demandes',
      auto: 'Banni d’office',
      autoLead: 'Plus de huit mots sur dix refusés : ses propositions ont été suspendues d’office. Tu confirmes le ban ou tu le lèves.',
      banLead: 'Bannir retire ses propositions en attente et l’empêche d’en faire d’autres.',
      ban: 'Bannir',
      keepBan: 'Garder le ban',
      confirmBan: 'Confirmer le ban',
      clear: 'Laisser proposer',
      lift: 'Lever le ban',
      empty: 'Aucun profil à juger. Merci !',
      offline: 'Le serveur ne répond pas. Réessaie dans un instant.',
      failed: 'Le serveur n’a pas répondu. Réessaie.',
      statuses: { accepted: 'Acceptés', rejected: 'Refusés', pending: 'En attente' },
    },
    start: (size: number) => `Lancer une session · ${size} mots`,
    offer: {
      title: 'Deviens modérateur !',
      level: (level: number) => `Niveau ${level} : tu connais le jeu par cœur. Tu nous aides à trier les mots proposés par les joueurs ?`,
      bonus: 'Tu as pris la carte de modérateur : tu nous aides à trier les mots proposés par les joueurs ?',
      words: 'Trois de tes mots sont entrés au dictionnaire : tu as l’œil. Tu nous aides à juger ceux des autres ?',
      friend: (name: string) => `${name} te propose de rejoindre les modérateurs.`,
      how: 'Une session, c’est cinq mots à juger d’un geste : correct, je ne sais pas, incorrect.',
      accept: 'J’en suis !',
      decline: 'Non merci',
      needAccount: 'Il te faut d’abord un compte nommé : tes parties te suivent.',
      createAccount: 'Créer mon compte',
      later: 'Plus tard',
      welcome: 'Bienvenue chez les modérateurs !',
      welcomeLead: 'Tes sessions se lancent depuis « Mes demandes ».',
      superTitle: 'Deviens super modérateur !',
      super: 'Tes refus sont presque toujours partagés par les autres modérateurs : tu as l’œil. Veux-tu devenir super modérateur ? Ta voix comptera double, et tu jugeras les cas spéciaux et les joueurs trop souvent refusés.',
      superWelcome: 'Bienvenue chez les super modérateurs !',
      superWelcomeLead: 'Les cas spéciaux et les profils à juger t’attendent dans « Mes demandes ».',
      open: 'Juger mes premiers mots',
      close: 'Fermer',
      failed: 'Le serveur n’a pas répondu. Réessaie.',
    },
    flag: {
      hint: 'Modérateur : appui long sur un mot pour le signaler.',
      title: 'Signaler ce mot',
      lead: (word: string, category: string) =>
        `« ${word} » n’a pas sa place dans « ${category} » ? Les autres modérateurs le jugeront : deux à sept « correct », d’autant moins qu’il y a de mots à juger, et il quittera la catégorie à la prochaine version.`,
      confirm: 'Signaler',
      close: 'Fermer',
      reasonLabel: 'Motif (facultatif)',
      reasonPlaceholder: 'Ce pays n’existe plus, une faute d’orthographe…',
      said: {
        sent: 'Signalé. Les autres modérateurs le jugeront.',
        accepted: 'Retiré. Le mot quittera la catégorie au prochain dictionnaire livré.',
        rejected: 'Les modérateurs ont gardé le mot.',
        known: 'Ce mot est déjà signalé ou déjà jugé.',
        forbidden: 'Le signalement n’a pas été pris en compte.',
        unreachable: 'Le serveur n’a pas répondu. Réessaie.',
      } satisfies Record<BanOutcome, string> as Record<BanOutcome, string>,
    },
    screen: {
      quit: 'Quitter la session',
      counter: (index: number, total: number) => `Mot ${index} sur ${total}`,
      proposedBy: (count: number) => `proposé par ${count} ${plural(count, 'joueur', 'joueurs')}`,
      proposedByFriends: (names: readonly string[], others: number) =>
        `proposé par ${names.join(', ')}${others > 0 ? ` et ${others} ${others > 1 ? 'autres' : 'autre'}` : ''}`,
      question: 'A-t-il sa place dans cette catégorie ?',
      hint: 'Glisse la carte : à droite ajouter, à gauche refuser, vers le haut je ne sais pas.',
      verdicts: { correct: 'Ajouter', unsure: 'Je ne sais pas', incorrect: 'Refuser', special: 'Cas spécial' },
      // Les compteurs d'une session mélangent les deux sortes de mot : le
      // geste y est nommé pour ce qu'il est, pas pour ce qu'il fait.
      gestures: { correct: 'Pour', unsure: 'Je ne sais pas', incorrect: 'Contre', special: 'Cas spécial' },
      banQuestion: 'Faut-il conserver ce mot ?',
      banHint: 'Glisse la carte : à droite le conserver, à gauche le retirer, vers le haut je ne sais pas.',
      banVerdicts: { correct: 'Conserver', unsure: 'Je ne sais pas', incorrect: 'Retirer', special: 'Cas spécial' },
      banOutcomes: {
        pending: 'Vote compté',
        special: 'Transmis aux super modérateurs',
        accepted: 'Retiré : le mot quittera la catégorie à la prochaine version.',
        rejected: 'Conservé : le mot reste dans la catégorie.',
        gone: 'Réglé entre-temps',
        unreachable: 'Le serveur n’a pas répondu. Réessaie.',
      } satisfies Record<VoteOutcome, string> as Record<VoteOutcome, string>,
      banProposedBy: (count: number) => `signalé par ${count} ${plural(count, 'modérateur', 'modérateurs')}`,
      kinds: { add: 'Ajout', ban: 'Retrait' },
      banReason: (reason: string) => `Motif : ${reason}`,
      respell: 'Corriger l’orthographe',
      respellLead: 'Ta validation comptera, et il faudra un modérateur de plus. Chaque orthographe ajoutée entre comme une forme du mot.',
      respellLabel: 'Les orthographes du mot, la principale d’abord',
      respellConfirm: 'Valider ces orthographes',
      mainSpelling: 'Orthographe principale',
      otherSpelling: 'Autre orthographe',
      addSpelling: 'Ajouter une orthographe',
      dropSpelling: (spelling: string) => `Retirer « ${spelling} »`,
      alsoSpelled: (spellings: readonly string[]) => `Aussi : ${spellings.join(', ')}`,
      spellingErrors: {
        doubled: 'Deux orthographes se lisent pareil.',
        known: 'Une de ces orthographes est déjà au dictionnaire.',
        taken: 'Une de ces orthographes attend déjà dans une autre demande.',
        invalid: 'Une orthographe est vide, en double ou trop longue.',
        unreachable: 'Le serveur n’a pas répondu. Réessaie.',
      },
      specialLead: 'Synonyme, deux orthographes, doute… Seuls les super modérateurs trancheront.',
      specialPlaceholder: 'Pourquoi ? (facultatif)',
      specialConfirm: 'Envoyer aux super modérateurs',
      explain: 'Refuser avec une raison',
      explainBan: 'Conserver avec une raison',
      explainLead: 'Ta raison sera lue par les modérateurs qui jugeront ce mot après toi.',
      explainPlaceholder: 'Pourquoi ?',
      reasonsTitle: 'Avant toi, ils ont écrit :',
      back: 'Retour',
      outcomes: {
        pending: 'Vote compté',
        special: 'Transmis aux super modérateurs',
        accepted: 'Entré au dictionnaire !',
        rejected: 'Bloqué',
        gone: 'Réglé entre-temps',
        unreachable: 'Le serveur n’a pas répondu. Réessaie.',
      } satisfies Record<VoteOutcome, string> as Record<VoteOutcome, string>,
      empty: 'Rien à juger pour l’instant. Reviens plus tard !',
      offline: 'Le serveur ne répond pas. Réessaie dans un instant.',
      done: 'Session terminée',
      judged: (count: number) => `${count} ${plural(count, 'mot jugé', 'mots jugés')}, merci !`,
      entered: (count: number) => `${count} ${plural(count, 'mot entré', 'mots entrés')} au dictionnaire grâce à toi`,
      finish: 'Retour à mes demandes',
      chain: {
        streak: (count: number) => `${count} sessions d’affilée`,
        collected: 'XP encaissée sur la série',
        waiting: (count: number) => `${count} ${plural(count, 'vote attend son verdict', 'votes attendent leur verdict')}`,
        today: 'XP du jour',
        todayCount: (paid: number, cap: number) => `${paid}/${cap} votes`,
        capped: 'Plafond du jour atteint : tes votes comptent toujours, l’XP reprend demain.',
        more: (count: number) => `Encore ${count} ${plural(count, 'mot', 'mots')}`,
      },
    },
  },

  options: {
    theme: 'Thème',
    themes: { system: 'Auto', light: 'Clair', dark: 'Sombre' },
    sound: 'Son',
    sounds: { master: 'Général', effects: 'Effets', keys: 'Clavier', music: 'Musique' },
    soundOff: 'Coupé',
    mute: 'Couper le son',
    unmute: 'Rétablir le son',
    language: 'Langue',
    features: 'Fonctionnalités',
    version: 'Version',
    privacy: 'Confidentialité',
    adPrivacy: 'Choix publicitaires',
    erase: 'Effacer mes données',
    eraseWarning: 'Niveau, records, amis et mots proposés seront perdus.',
    erasing: 'Effacement…',
    eraseAll: 'Tout effacer',
    eraseFailed: 'Le serveur n’a pas répondu, rien n’a été effacé.',
    retry: 'Réessayer',
    erased: 'Données effacées.',
    notifications: 'Notifications',
    push: {
      on: 'Activées : tu es prévenu quand un ami te défie et quand le bilan d’un défi est prêt.',
      off: 'Désactivées : tu ne sauras qu’un ami te défie qu’en ouvrant le jeu.',
      ask: 'Pas encore autorisées : active-les pour être prévenu quand un ami te défie.',
    } satisfies Record<PushState, string> as Record<PushState, string>,
    pushAllow: 'Activer les notifications',
    pushSettings: 'Ouvrir les réglages du téléphone',
    pushAccount: 'Crée un compte pour être prévenu quand un ami te défie.',
  },

  avatar: {
    title: 'Ton avatar',
    owned: (designs: number, allDesigns: number, colours: number, allColours: number) =>
      `${designs} / ${allDesigns} formes · ${colours} / ${allColours} couleurs`,
    lead: 'Les parties, les séries et les niveaux en débloquent d’autres.',
    layers: { ground: 'Fond', shape: 'Forme', accent: 'Accent' },
    lockedColour: (colour: string) => `${colour}, verrouillée`,
    /** Une case que le joueur porte depuis sa première partie : aucun succès ne l'ouvre. */
    offered: 'Forme de départ',
    lockedTile: (item: string) => `${item}, verrouillée`,
    new: 'Nouveau',
    /** L'infobulle d'une case ou d'une couleur : ce qu'elle est, puis ce qu'elle demande. */
    hint: (item: string, how: string) => `${item} · ${how}`,
    idle: 'Touche une case pour savoir comment elle se gagne.',
    save: 'Garder cet avatar',
    /** Sortir de l'éditeur sans enregistrer : l'avant et l'après, puis le choix. */
    keep: { title: 'Garder ce nouvel avatar ?', body: 'Tu l’as composé sans l’enregistrer.', before: 'Avant', after: 'Après', yes: 'Garder', no: 'Laisser tomber' },
    /** Proposée une fois à qui porte encore la tuile de départ avec cinq tuiles ou couleurs gagnées. */
    nudge: { title: 'Ton avatar t’attend', body: (count: number) => `Tu as débloqué ${count} formes et couleurs. Compose ton avatar : il s’affiche dans les classements.`, yes: 'Personnaliser', later: 'Plus tard' },
    back: 'Retour',
    milestone: (milestone: Milestone): string => {
      switch (milestone.stat) {
        case 'level':
          return `niveau ${milestone.at}`
        case 'runs':
          return `${milestone.at} ${plural(milestone.at, 'partie', 'parties')}`
        case 'bestScore':
          return `score de ${milestone.at}`
        case 'wordsFound':
          return `${milestone.at} mots trouvés`
        case 'bestCombo':
          return `série de ${milestone.at}`
        case 'wordsAdded':
          return `${milestone.at} ${plural(milestone.at, 'mot ajouté', 'mots ajoutés')}`
      }
    },
  },

  powers: {
    loadout: {
      kicker: 'Avant la partie',
      title: 'Tes pouvoirs',
      lead: (slots: number): string => (slots > 1 ? 'Touche les deux pouvoirs à emporter.' : 'Touche le pouvoir à emporter.'),
      slot: (index: number) => `Emplacement ${index}`,
      play: 'Jouer',
      playBare: 'Jouer sans pouvoir',
      back: 'Retour',
      hint: 'Entrée pour jouer',
    },
    castChatter: 'Bavardage ! La lettre reste',
doubleSkipFree: 'Passe-passe · passage gratuit',
    chatterLeft: (left: number) => `Bavardage · encore ${left} ${plural(left, 'mot', 'mots')}`,
    chatterLeave: 'Changer',
    giftTitle: 'Nouveau pouvoir !',
    giftLead: 'Trois de tes mots sont entrés au dictionnaire : ce pouvoir est pour toi.',
    giftOk: 'Merci !',
    /** Name and what the power does, by `PowerId`. */
    names: {
      permutation: ['Échange', 'Au lancement, touche un thème pour l’échanger contre un de ta réserve. Deux fois.'],
      joker: ['Tricherie', 'Une fois par partie, écris « Joker » : le jeu écrit un mot juste à ta place.'],
      dodge: ['Esquive', 'Passer ne coûte que 3 secondes au lieu de 5.'],
      magic: ['Magie', 'Trois fois par partie, touche la lettre : un mot du thème, quelle que soit son initiale, répond à la question en cours.'],
      hush: ['Silence', 'Une fois par partie, écris « chut » : le chrono s’arrête jusqu’à ton prochain mot, dix secondes au plus.'],
      dyslexia: ['Dyslexie', 'Plus de tolérance sur les fautes d’orthographe.'],
      divination: ['Divination', 'Tu vois la catégorie et la lettre qui viennent ensuite.'],
      complication: ['Challenge', 'Les mots peu communs valent plus, les rares encore plus.'],
      celerity: ['Célérité', 'Un mot se valide rapidement et tout seul, sans valider. Même avec une faute de frappe.'],
      professor: ['Professeur', 'Les mots suggérés en fin de partie sont (très) rares.'],
      chatter: ['Bavardage', 'Une fois par partie, ajoute « ... » à un mot : la lettre et le thème restent pour trois mots de plus.'],
latecomer: ['Retardataire', 'Valide un mot dans les 10 dernières secondes : +1 seconde, jusqu’à 5 secondes gagnées par partie.'],
'double-skip': ['Passe-passe', 'Après un passage, passe immédiatement sans coût.'],

      flawless: ['Sans faute', 'Tous les six mots validés sans faute de frappe, gagne immédiatement 30 points bonus.'],

    } satisfies Record<PowerId, readonly [string, string]> as Record<PowerId, readonly [name: string, description: string]>,
    /** What the player types to cast a spell; the first is the one the descriptions name. */
    spells: { joker: ['joker'], hush: ['chut'] } satisfies Record<Spell, readonly string[]> as Record<Spell, readonly string[]>,
    title: 'Pouvoirs',
    empty: 'Libre',
    slot: (index: number, name: string | null) => `Pouvoir ${index} : ${name ?? 'libre'}`,
    slotLocked: 'Emplacement verrouillé',
    slotLockedHow: 'Gagne-le en bonus de niveau',
    pickTitle: 'Choisis un pouvoir',
    pickLead: 'Ces deux pouvoirs s’ajoutent à ton choix. Tu peux changer ceux que tu portes quand tu veux, avant une partie.',
    remove: 'Retirer',
    close: 'Fermer',
    worn: 'équipé',
    uses: (count: number) => `${count} ${plural(count, 'fois', 'fois')} par partie`,
    always: 'toute la partie',
    offerTitle: 'Nouveau pouvoir',
    offerLead: 'Un nouveau pouvoir à ajouter à ta collection.',
    joined: 'rejoint tes pouvoirs',
    castJoker: 'Joker ! Valide pour tirer un mot',
    castHush: 'Chut… valide pour arrêter le chrono',
    joker: 'mot du joker',
    hushed: 'Chrono suspendu · respire',
    /** What the game says, typed live, while Silence holds the clock. */
    hushLines: [
      'Okay, ça va ?',
      'Respire, tu gères.',
      'Tout va bien se passer.',
      'T’es pas loin de trouver !',
      'Cool, ce pouvoir, non ?',
      'Prends ton temps, je t’attends.',
      'Le chrono dort. Pas toi.',
      'Un mot, et on repart.',
    ],
    twoLettersOff: 'à deux lettres près…',
    next: 'Ensuite',
    freeLetter: (letter: string, left: number) => `Libérer la lettre ${letter} · encore ${left}`,
    freed: 'Magie : toutes les lettres comptent',
    boost: (factor: number) => `×${factor.toLocaleString('fr-FR')}`,
    auto: 'validé tout seul',
  },

  challenge: {
    title: 'Défis entre amis',
    create: 'Défier des amis',
    createLead: (max: number) =>
      `Jusqu’à ${max} joueurs. Tout le monde joue les mêmes lettres, chacun quand il veut, dans les 24 heures.`,
    noFriends: 'Pas encore d’amis à défier : ajoute-les depuis l’onglet Social.',
    launch: (count: number) => `Lancer le défi · ${count} ${plural(count, 'ami', 'amis')}`,
    pickFirst: 'Choisis au moins un ami',
    full: (max: number) => `${max} au plus`,
    createFailed: 'Le défi n’a pas pu s’ouvrir. Réessaie.',
    by: (name: string) => `Défi de ${name}`,
    mine: 'Ton défi',
    playedCount: (played: number, players: number) => `${played} / ${players} ont joué`,
    hoursLeft: (hours: number) => `encore ${hours} h`,
    status: { 'to-play': 'À jouer', waiting: 'En cours', finished: 'Terminé', missed: 'Manqué' },
    play: 'Jouer',
    view: 'Voir',
    recap: 'Bilan',
    invitePop: {
      title: (name: string) => `${name} te défie !`,
      lead: (players: number, hours: number) =>
        `${players} joueurs, les mêmes lettres pour tous. Encore ${hours} h pour jouer.`,
      later: 'Plus tard',
      play: 'Jouer',
      laterHint: 'Tu pourras aussi le lancer plus tard depuis « Jouer entre amis », sur l’accueil.',
    },
    overPop: {
      title: 'Défi terminé !',
      lead: (name: string) => `Le défi de ${name} est terminé : le bilan t’attend.`,
      later: 'Plus tard',
      open: 'Voir le bilan',
    },
    powersTitle: 'Tes pouvoirs pour ce défi',
    powersLead: (max: number) =>
      `Choisis-en ${max}. Échange reste au vestiaire : tout le monde joue les mêmes thèmes.`,
    powersStart: 'Lancer la partie',
    race: 'La course',
    you: 'Toi',
    sending: 'Envoi de ta partie…',
    pushWaiting: 'Le serveur ne répond pas : ta partie est gardée et rejoindra le défi dès qu’il reviendra.',
    pushFailed: 'Ta partie n’a pas pu rejoindre le défi.',
    provisional: 'Classement provisoire',
    final: 'Classement final',
    rules: 'Un mot que personne d’autre n’a trouvé vaut plus de points !',
    share: 'Partager',
    soon: 'bientôt',
    drumroll: 'Et la victoire revient à…',
    waitingFor: (count: number, hours: number) =>
      `${count} ${plural(count, 'joueur n’a', 'joueurs n’ont')} pas encore joué · clôture dans ${hours} h au plus`,
    notYet: 'pas encore joué',
    raw: (points: string) => `${points} avant bonus`,
    bonus: (percent: number) => `+${percent} %`,
    yourWords: 'Tes mots',
    yourWordsHint: 'Touche un mot pour voir ce que les autres ont mis.',
    nothing: 'rien trouvé',
    shared: (count: number) => `aussi chez ${count}`,
    alone: 'toi seul',
    inviteMore: 'Inviter d’autres amis',
    inviteTitle: 'Inviter au défi',
    inviteSend: (count: number) => `Inviter ${count} ${plural(count, 'ami', 'amis')}`,
    invites: {
      sent: 'Invitation envoyée.',
      full: 'Le défi est complet : trente joueurs au plus.',
      finished: 'Le défi est terminé, trop tard pour inviter.',
      forbidden: 'Seul le chef du défi invite.',
      unreachable: 'Le serveur ne répond pas. Réessaie dans un instant.',
    } satisfies Record<ChallengeInviteOutcome, string> as Record<ChallengeInviteOutcome, string>,
    mostShared: 'Les plus répétés',
    mostUnique: 'Les plus uniques',
    trophiesTitle: 'Trophées',
    trophies: {
      original: ['L’original', (value: number) => `${value} ${plural(value, 'mot que personne d’autre n’a trouvé', 'mots que personne d’autre n’a trouvés')}`],
      rarest: ['Le dénicheur', (_: number, word: string) => `« ${word} », le mot le plus rare`],
      fastest: ['L’éclair', (value: number, word: string) => `« ${word} » en ${seconds(value)} s`],
      slowest: ['La tortue', (value: number, word: string) => `« ${word} » après ${seconds(value)} s de réflexion`],
      streak: ['L’enchaîneur', (value: number) => `une série de ${value}`],
      sheep: ['Le mouton', (value: number) => `${value} ${plural(value, 'mot', 'mots')} en commun avec les autres`],
      skipper: ['Le zappeur', (value: number) => `${value} ${plural(value, 'passe', 'passes')}`],
      typos: ['Les gros doigts', (value: number) => `${value} ${plural(value, 'mot rattrapé', 'mots rattrapés')} à une lettre près`],
    } satisfies Record<TrophyId, Trophy> as Record<TrophyId, Trophy>,
    rematch: 'Revanche',
    joinRematch: 'Rejoindre la revanche',
    rematchFailed: 'La revanche n’a pas pu s’ouvrir. Réessaie.',
    loadFailed: 'Impossible de charger ce défi pour l’instant.',
    xpBonus: (percent: number) => `dont +${percent} % de bonus défi`,
    home: 'Accueil',
    back: 'Retour',
    ignore: 'Ignorer',
    raceTitle: 'La course',
    raceHint: 'Glisse le doigt sur la courbe',
    raceAt: (second: number) => `à ${second} s`,
    reactLabel: 'Réagir',
    reactHint: 'Touche un trophée ou un mot pour réagir.',
    moreStats: 'Plus de stats',
    lessStats: 'Moins de stats',
    setupName: 'Nom du défi',
    setupNamePlaceholder: 'Facultatif',
    setupCategories: 'Catégories',
    setupPowers: 'Pouvoirs autorisés',
    setupNoPowers: 'Tu n’as pas encore de pouvoir.',
  },

  player: {
    open: (name: string) => `Que faire avec ${name} ?`,
    befriend: 'Ajouter en ami',
    challenge: 'Lancer un défi',
    requestSent: 'Demande envoyée. En attente de sa réponse.',
    block: 'Bloquer',
    blockConfirm: 'Bloquer',
    blockWarning: (name: string) =>
      `Bloquer ${name} ? Tu ne recevras plus ses demandes d’ami ni ses défis, et votre amitié prend fin.`,
    blocked: {
      blocked: (name: string) => `${name} est bloqué.`,
      self: () => 'C’est toi !',
      unknown: (name: string) => `Aucun compte ne s’appelle ${name}.`,
      anonymous: () => 'Crée un compte pour bloquer un joueur.',
      unreachable: () => 'Serveur injoignable. Réessaie.',
    } satisfies Record<BlockOutcome, (name: string) => string>,
    close: 'Fermer',
    spy: 'Espionner l’historique',
    spyTitle: (name: string) => `Historique de ${name}`,
    spyMissing: 'Historique introuvable : réservé aux super modérateurs, ou serveur injoignable.',
    spyEmpty: 'Aucune partie enregistrée.',
    spyRun: { day: 'Espionner sa partie du jour', week: 'Espionner sa partie de la semaine', all: 'Espionner sa meilleure partie' } satisfies Record<PeriodId, string>,
    spyRunAd: 'Contre une courte pub',
    spyRunTitle: (name: string) => `La partie de ${name}`,
    spyRunNoAd: 'Pas de pub disponible pour l’instant. Réessaie dans un moment.',
    spyRunMissing: 'Partie introuvable, ou serveur injoignable.',
  },

  ideas: {
    open: 'Boîte à idées',
    title: 'Boîte à idées',
    lead: 'Une idée pour le jeu, une catégorie qui manque, un souci ? Le créateur lit tout.',
    placeholder: 'Ton idée…',
    send: 'Envoyer',
    sent: 'Merci ! Ton idée est partie.',
    failed: 'L’idée n’est pas partie. Vérifie ta connexion et réessaie.',
    close: 'Fermer',
  },

  pushOffer: {
    title: 'Veux-tu activer les notifications ?',
    lead: 'Seulement pour tes défis : un ami qui te défie, quelqu’un qui rejoint ou dépasse ton score, un duel trouvé. Rien d’autre, promis.',
    no: 'Non merci',
    yes: 'Oui, activer',
  },

  namePrompt: {
    title: 'Ton nom de joueur',
    lead: 'Ton compte est prêt grâce à Play Games. Garde ce nom ou choisis-en un autre : c’est lui que le classement affiche et que tes amis cherchent.',
    later: 'Plus tard',
    required: (level: number) => `Tu es niveau ${level} : choisis ton nom de joueur pour continuer. C’est lui qu’affichent les classements et que tes amis cherchent.`,
  },


  feedback: {
    title: 'Ton avis compte !',
    lead: 'Tu as bien joué ces dernières parties. Qu’est-ce qui te plaît, qu’est-ce qui manque, qu’est-ce qui agace ? Le créateur lit tout.',
    placeholder: 'Ce que tu en penses…',
    send: 'Envoyer',
    later: 'Plus tard',
    sent: 'Merci ! Ton avis est parti.',
    failed: 'Ton avis n’est pas parti. Vérifie ta connexion et réessaie.',
  },

  bans: {
    introTitle: 'Nouveau : filtrer une catégorie',
    introLead: 'Une catégorie t’ennuie ? Filtre-la : elle ne sortira plus dans tes parties. Tu peux changer d’avis quand tu veux, ici même.',
    introOk: 'Compris',
    lead: 'Une catégorie filtrée ne sort plus dans tes parties (les défis gardent les leurs). Glisse-la pour la filtrer ou la rétablir.',
    ban: 'Filtrer',
    unban: 'Rétablir',
    banned: 'Filtrée',
    floor: 'Il faut garder au moins six catégories en jeu.',
    max: (count: number) => `${count} catégories filtrées au plus.`,
    limit: 'Tous tes cadenas sont posés. Un bonus de niveau t’en donnera un autre.',
    full: (count: number) => `Tes ${count} cadenas sont posés : rétablis une catégorie pour en filtrer une autre.`,
    lockedTitle: 'Filtrage verrouillé',
    lockedHow: 'Gagne ton premier cadenas avec un bonus de niveau.',
    lockedHowPlus: 'Gagne ton premier cadenas avec un bonus de niveau, ou passe Premium pour en avoir six.',
    chip: (used: number, max: number) => `${used} catégories filtrées sur ${max}`,
  },

  plus: {
    badge: 'Premium',
    premiere: 'Avant-première',
  },

  premium: {
    title: 'Premium',
    menuHint: 'Filtrage, révélations, sans pub…',
  news: {
    title: 'Nouvelles catégories jouables',
    body: (names: string) => `${names} arrivent en avant-première. Premium les ouvre tout de suite : rien à débloquer.`,
    cta: 'Voir mes catégories',
  },
  winTitle: 'Tu es arrivé 1er au défi du moment !',
  winNote: 'On t’offre un abonnement Premium à vie, merci d’avoir participé.',
  winOk: 'Merci !',
    lifetime: 'À vie',
    offered: 'Offert, pour l’aide que tu apportes au jeu.',
    fallbackPrice: '2,50 €',
    buy: (price: string) => `Passer Premium — ${price}`,
    restore: 'Restaurer mes achats',
    later: 'Plus tard',
    loading: 'Un instant…',
    retry: 'Réessayer',
    welcome: 'Bienvenue',
    welcomeNote: 'Premium est à toi, pour toujours. Merci de soutenir le jeu !',
    continue: 'Continuer',
    error: 'L’achat n’a pas abouti. Tu n’as rien payé : réessaie dans un instant.',
    cancelled: 'Achat annulé. Tu peux revenir quand tu veux.',
    locked: 'Réservé à Premium',
    unlimited: 'illimité',
    benefits: {
      filter: (count: number) => `Filtre jusqu’à ${count} catégories`,
      reveal: 'Révélations illimitées',
      premiere: (names: string) => `En avant-première : ${names}`,
      attempt: (count: number) => `${count} tentatives par jour au défi du moment`,
      ads: 'Plus aucune pub',
      indie: 'Tu aides un petit développeur indé',
      lifetime: 'À vie : un seul paiement, pas d’abonnement',
    },
  },

  weekly: weeklyFr,
  ranked: rankedFr,
  duelSync: duelSyncFr,
  openChallenge: openChallengeFr,

  premiumPage: {
    lead: 'Ce que Premium t’a apporté, au-delà des limites gratuites.',
    since: (date: string) => `Premium depuis le ${date}`,
    counters: {
      reveals: 'révélations en plus',
      attempts: 'tentatives en plus au défi du moment',
      filterRuns: 'parties avec plus de filtres',
      premiereRuns: 'parties avec une avant-première',
      adsSkipped: 'pubs que tu n’as pas eu à regarder',
    },
    empty: 'Ça se remplira dès tes prochaines parties.',
    indie: 'Tu aides un petit développeur indé. Merci !',
    forever: 'À vie : un seul paiement, aucun abonnement.',
  },

  peek: {
    title: 'Ce que tu aurais pu écrire',
    reveal: (category: string, letter: string) => `Révéler un mot en ${letter} : ${category}`,
    rule: (count: number) => `${count} révélations par jour, de nouveau demain`,
    chip: (left: number, allowed: number) => `${left} ${left > 1 ? 'révélations restantes' : 'révélation restante'} sur ${allowed}`,
    unlimited: 'Révélations illimitées',
    spent: 'Tu as utilisé tes révélations du jour.',
    ad: (count: number) => `Regarder une pub (+${count})`,
    adBusy: 'Un instant…',
    adFailed: 'Pas de pub pour l’instant. Réessaie un peu plus tard.',
    adTitle: 'Une petite pub ?',
    adBody: (count: number) => `Regarde une pub pour débloquer ${count} révélations : ça aide les développeurs du jeu !`,
    adCta: 'Regarder',
    plusTitle: 'Passer Premium ?',
    plusBody: 'Révélations illimitées, filtres en plus, et trois tentatives au défi du moment.',
    plusAd: (count: number) => `Voir une pub (+${count})`,
    plusCta: 'Devenir Premium',
    later: 'Plus tard',
  },

  currencies: {
    title: 'Tes avantages',
    filters: (used: number, max: number) => `Filtrages : ${used} sur ${max}`,
    filtersLocked: 'Filtrage : pas encore gagné',
    reveals: (left: number, allowed: number) => `Révélations du jour : ${left} sur ${allowed}`,
    revealsPlus: 'Révélations illimitées',
    slots: (count: number, max: number) => `Emplacements de pouvoir : ${count} sur ${max}`,
  hintFilters: 'Le filtrage écarte une catégorie de tes parties solo.',
  hintReveals: 'Au récap, révèle un mot que tu aurais pu écrire.',
  },

  bonus: {
    title: 'Bonus de niveau',
    lead: 'Choisis un avantage : il te reste pour toujours.',
    /** Name and what it gives, by `BonusId`. */
    kinds: {
      filter: ['Un cadenas', 'Filtre une catégorie de plus : elle ne sort plus dans tes parties.'],
      slot: ['Deuxième emplacement', 'Porte deux pouvoirs en même temps.'],
      reveal: ['Une révélation de plus', 'Une révélation en plus chaque jour, pour de bon.'],
      moderator: ['Carte de modérateur', 'Juge les mots que les joueurs proposent et fais grandir le dictionnaire.'],
    } satisfies Record<BonusId, readonly [string, string]> as Record<BonusId, readonly [name: string, description: string]>,
    total: (count: number, max: number) => `${count} sur ${max}`,
    joined: 'rejoint tes avantages',
  },


  premiumThanks: {
    title: 'Bienvenue dans Premium !',
    lead: 'Merci pour ton soutien. Tout est ouvert, pour de bon : bon jeu !',
    ok: 'C’est parti',
  },

  update: {
    title: 'Nouvelle version',
    lead: 'Une version plus récente de Lettre Minute t’attend sur le Play Store.',
    later: 'Plus tard',
    go: 'Mettre à jour',
  },
  broken: {
    title: 'Ça n’a pas chargé',
    lead: 'Cet écran n’a pas pu s’ouvrir, sans doute une coupure de connexion. Ta progression est gardée.',
    reload: 'Recharger',
  },

  tiers: {
    courant: 'courant',
    'peu commun': 'peu commun',
    rare: 'rare',
    'très rare': 'très rare',
  } satisfies Record<RarityTier, string> as Record<RarityTier, string>,

  /** By category id. French reads the catalogue itself, which stays the source of truth. */
  categories: Object.fromEntries(announcedCategories().map((category) => [category.id, [category.label, category.hint]])) as Record<
    string,
    readonly [label: string, hint: string]
  >,

  /** By palette id. */
  colours: Object.fromEntries(PALETTE.map((colour) => [colour.id, colour.label])) as Record<string, string>,

  /** Le duel en direct : le salon, le draft, la partie, le récapitulatif. */
  duel: {
    title: 'Duel',
    leadTitle: 'Duel amical',
    lead: 'Chacun sa réserve de 30 secondes, qui ne coule que pendant son tour. Un mot passe la main, un mot rare rend du temps. Le dernier debout gagne.',
    trait: { fast: 'Rapide', steady: 'Posé', sharp: 'Redoutable' },
    you: 'Toi',
    ready: 'Prêt',
    notReady: 'Pas encore prêt',
    invited: 'Invité',
    readyButton: 'Je suis prêt',
    tableSize: (players: number) => `${players} joueurs`,
    waitingOthers: 'Les autres arrivent…',
    cancel: 'Annuler',
    quit: 'Quitter la table',
    back: 'Retour au bilan',
    errorBack: 'Retour',
    announceTitle: 'Sélection des catégories',
    draftRule: (picks: number, drawn: number) =>
      `Chacun choisit ${picks === 1 ? 'une catégorie' : `${picks} catégories`} à son tour, dix secondes par choix.${
        drawn === 0 ? '' : drawn === 1 ? ' Le sort ajoute la dernière.' : ` Le sort ajoute les ${drawn} dernières.`
      }`,
    lobbyView: 'Retour au salon',
    resumeDraft: 'Reprendre la sélection',
    lobbyNote: 'La sélection continue sans toi. Tu y reviens à ton tour.',
    draftTitle: 'Choisis une catégorie',
    draftTurn: (name: string) => `${name} choisit…`,
    cheerHint: 'Touche une catégorie pour souffler ton idée : elle frémit chez toute la table.',
    cheerAria: (label: string) => `Conseiller ${label}`,
    draftStep: (done: number, total: number) => `Choix ${done} sur ${total}`,
    pickLeft: (seconds: number) => `${seconds} s pour choisir`,
    forced: (label: string) => `${label} : prise d’office`,
    draftDone: 'Le programme est complet',
    drawing: 'Le sort complète le programme',
    drawn: 'Tirée au sort',
    loadFailed: 'Les dictionnaires de ces catégories n’ont pas pu être chargés.',
    whoOpens: 'Qui ouvre ?',
    opensNote: 'Ouvrir, c’est chercher à froid : le sort désigne qui commence.',
    opens: (name: string) => `${name} ouvre`,
    youOpen: 'Tu ouvres',
    out: 'Hors jeu',
    table: 'La table',
    watching: (name: string) => `${name} cherche…`,
    yourTurn: 'À toi !',
    yourTurnHint: 'Un mot valide, et la main passe.',
    inherited: 'Tu peux écrire d’avance : ton mot ne comptera qu’à ton tour.',
    inheritedFrom: (name: string) => `Passé par ${name}`,
    advance: 'd’avance',
    spectating: 'Tu regardes la fin du duel.',
    feedSolved: (name: string, word: string) => `${name} trouve ${word}`,
    feedYouSolved: (word: string) => `Tu trouves ${word}`,
    feedPassed: (name: string) => `${name} passe`,
    feedYouPassed: 'Tu passes',
    feedFailed: 'Toute la table passe : couple neuf',
    feedDead: (name: string) => `${name} tombe`,
    feedYouDead: 'Tu tombes',
    seconds: (seconds: number) => `${seconds > 0 ? '+' : '−'}${String(Math.abs(seconds)).replace('.', ',')} s`,
    standing: (players: number) => `${players} joueurs encore en jeu`,
    overEyebrow: 'Le duel est fini',
    overTitle: (name: string) => `${name} remporte le duel`,
    youWin: 'Tu remportes le duel',
    overLead: (rounds: number) => `Dernier debout après ${rounds} manche${rounds > 1 ? 's' : ''}`,
    recapLine: (words: number, seconds: number) =>
      `${words} mot${words > 1 ? 's' : ''}${seconds > 0 ? ` · ${String(seconds).replace('.', ',')} s gagnée${seconds >= 2 ? 's' : ''}` : ''}`,
    rematch: 'Revanche',
    revenging: 'Revanche',
    rematchTitle: 'Nouveau duel',
    rematchLead: 'La table se reforme : invite qui tu veux, puis déclare-toi prêt.',
    left: (names: string, count: number) => `${names} ${count > 1 ? 'ont' : 'a'} quitté la revanche.`,
    rematchWaiting: 'Une revanche est ouverte : la table se reforme.',
    joinRematch: 'Rejoindre la revanche',
    /** Le tuto du premier lancement : une partie accélérée, un temps après l'autre. */
    tutorial: {
      label: 'Comment ça marche',
      stepLabel: (step: number, total: number) => `Étape ${step} sur ${total}`,
      start: 'Je joue',
      skip: 'Passer',
      again: 'Revoir les règles',
    next: 'Suivant',
      seats: {
        title: 'Forme ta table',
        text: 'Invite jusqu’à trois joueurs ordinateur, puis déclare-toi prêt : le duel part quand toute la table l’est.',
      },
      draft: {
        title: 'Choisissez les catégories',
        text: 'Chacun son tour, dix secondes par choix. Le sort complète la liste et désigne qui ouvre.',
      },
      play: {
        title: 'Le dernier debout gagne',
        text: 'Écris un mot de la lettre demandée : un mot rare rend du temps, un mot courant moins, et passer en coûte. Ta réserve ne coule que pendant ton tour.',
      },
    },
    emptySeat: 'Place libre',
    pendingStamp: 'Invitation envoyée',
    hostStamp: 'Hôte',
    kickHint: 'Appui long sur un joueur pour le retirer de la table.',
    kick: (name: string) => `Expulser ${name}`,
    kickInvite: 'Retirer l’invitation',
    inviteTitle: 'Inviter à la table',
    inviteEmpty: 'Ajoute des amis pour les inviter ici.',
    houseBot: 'Joueur ordinateur',
    friend: 'Ami',
    secondsLeft: (seconds: number) => `${seconds} secondes`,
    saved: 'Sauvé !',
    resumeYou: 'À toi !',
    resumeOf: (name: string) => `À ${name}`,
    connecting: 'La table s’ouvre…',
    gone: 'Cette table n’existe plus.',
    kickedBanner: 'L’hôte t’a retiré de la table.',
    closedBanner: 'La table a été fermée.',
    inviteCard: (host: string) => `${host} t’invite à un duel`,
    invitePlayers: (players: number) => `${players} à la table`,
    joinTable: 'Rejoindre',
    declineTable: 'Non merci',
    chooseTitle: 'Jouer entre amis',
    chooseLead: 'Deux façons de se mesurer : en direct, ou chacun quand il veut.',
    duelCard: 'Duel amical',
    duelCardNote: (seconds: number) => `Chacun son tour, ${seconds} secondes de réserve, le dernier debout gagne.`,
    duelCardPlayers: '2 à 4 joueurs',
    matchCard: 'Duel classé',
    matchCardNote: 'Un joueur de ton niveau, tout de suite',
    matchCardPlayers: '2 joueurs',
    matchTitle: 'Recherche d’un adversaire…',
    matchLead: 'On t’associe à un joueur qui cherche aussi une partie, dans ta langue.',
    matchCancel: 'Annuler',
    matchOffline: 'Le serveur ne répond pas pour l’instant.',
    challengeCard: 'Défi 24h',
    challengeCardNote: 'La même partie pour tous, 24 h pour la jouer.',
    challengeCardPlayers: '2 à 30 joueurs',
    offlineTitle: 'La table en ligne ne s’ouvre pas',
    offlineLead: 'Il faut un compte nommé et le serveur pour jouer avec tes amis. Tu peux jouer tout de suite contre les joueurs ordinateur.',
    cutLead: 'Le serveur ne répond plus. On réessaie : tes coups partiront dès qu’il revient.',
    quitAsk: 'Quitter la table ? Ta réserve continue de couler sans toi, jusqu’à ta mort.',
    playBots: 'Jouer contre les joueurs ordinateur',
    botsCardNote: 'Contre les joueurs ordinateur, tout de suite.',
    signInLead: 'Connecte-toi pour affronter de vrais joueurs : tes amis, un adversaire au hasard, les tables publiques.',
    signInFriend: 'Ton ami t’attend à sa table, pas à celle-ci : connecte-toi pour le rejoindre.',
    signIn: 'Se connecter',
    publicTitle: 'Table publique',
    publicNote: 'Les joueurs qui cherchent un adversaire dans ta langue peuvent s’y asseoir.',
    publicOn: 'Ouverte',
    publicOff: 'Fermée',
    publicChip: 'Table publique',
    xpTitle: 'Ce que le duel te rapporte',
    xpLine: (words: number, points: number, bonus: number) =>
      `${words} mot${words > 1 ? 's' : ''} · ${points} point${points > 1 ? 's' : ''}, + ${bonus} pour le duel joué jusqu’au bout`,
    xpLater: 'Ta récompense de niveau t’attend à la fin de ta prochaine partie.',
  },

  /**
  * L'écran des succès : un nom et une ligne pour chacun. Les quinze publiés
  * sur Play Games reprennent mot pour mot `scripts/play-games-achievements.ts`,
  * pour que la Console et l'écran ne divergent jamais ; les autres sont écrits
  * ici, courts et vivants.
  */
  ach: {
    title: 'Succès',
    earned: 'Obtenu',
    /** La marque portée par les succès publiés sur Play Games. */
    play: 'Play Games',
    count: (value: number, goal: number) => `${value.toLocaleString('fr-FR')} / ${goal.toLocaleString('fr-FR')}`,
/** Ce qu'un succès demande, dit avec son unité : la barre ne montre qu'un nombre. */
howTitle: 'Condition',
how: (goal: Goal): string => {
const at = goal.at.toLocaleString('fr-FR')
switch (goal.stat) {
case 'level':
return `niveau ${at}`
case 'runs':
return `${at} ${plural(goal.at, 'partie jouée', 'parties jouées')}`
case 'bestScore':
return `${at} points en une partie`
case 'wordsFound':
return `${at} mots trouvés`
case 'bestCombo':
return `${at} réponses d’affilée`
case 'wordsAdded':
return `${at} ${plural(goal.at, 'mot au dictionnaire', 'mots au dictionnaire')}`
case 'discoveries':
return `${at} mots jamais écrits avant`
case 'longestWord':
return `un mot de ${at} lettres`
case 'bestSpeed':
return `un mot à ${(goal.at / 10).toLocaleString('fr-FR')} lettres par seconde`
case 'cleanRuns':
return `${at} ${plural(goal.at, 'partie sans passer', 'parties sans passer')}`
case 'duelRounds4':
return `${at} ${plural(goal.at, 'manche à quatre', 'manches à quatre')}`
case 'dailyFirst':
return 'la première place du jour'
case 'wordsReviewed':
return `${at} ${plural(goal.at, 'verdict rendu', 'verdicts rendus')}`
case 'weeklyAttempts':
return `${at} ${plural(goal.at, 'tentative du défi du moment', 'tentatives du défi du moment')}`
case 'challengesFinished':
return `${at} ${plural(goal.at, 'défi entre amis terminé', 'défis entre amis terminés')}`
case 'shortStreak':
return `${at} ${plural(goal.at, 'mot de moins de cinq lettres d’affilée', 'mots de moins de cinq lettres d’affilée')}`
case 'noPassStreak':
return `${at} ${plural(goal.at, 'mot d’affilée sans passer', 'mots d’affilée sans passer')}`
case 'powersUsed':
return `${at} pouvoirs différents`
case 'playedCategories':
return `un mot dans ${at} catégories`
case 'professorWordsPlayed':
return `${at} ${plural(goal.at, 'mot du Professeur repris', 'mots du Professeur repris')}`
case 'peakLeague':
return ['', 'une partie classée', 'la ligue Argent', 'la ligue Or', 'la ligue Platine', 'la ligue Diamant', 'le rang de Maître'][goal.at] ?? ''
}
},
    families: {
      progress: 'Statistiques',
      exploit: 'Défis',
      explore: 'Exploration',
    },
    // Chaque succès du catalogue est nommé ici : le type refuse d’en oublier un.
    ...({
      // Les quinze succès Play Games, dans l'ordre de la Console.
      'level-4': { name: 'Premiers pas', desc: 'Atteins le niveau 4' },
      'runs-10': { name: 'Dix minutes', desc: 'Joue 10 parties' },
      'words-100': { name: 'Cent mots', desc: 'Trouve 100 mots' },
      'combo-10': { name: 'En série', desc: 'Enchaîne 10 réponses d’affilée' },
      'discoveries-15': { name: 'Explorateur', desc: 'Sois le premier de la semaine à écrire 15 mots' },
      'added-10': { name: 'Au dictionnaire', desc: 'Fais entrer 10 mots dans le dictionnaire du jeu' },
      'level-10': { name: 'Habitué', desc: 'Atteins le niveau 10' },
      'runs-100': { name: 'Cent parties', desc: 'Joue 100 parties' },
      'words-1000': { name: 'Mille mots', desc: 'Trouve 1000 mots' },
      'level-20': { name: 'Vieux routier', desc: 'Atteins le niveau 20' },
      'combo-24': { name: 'Inarrêtable', desc: 'Enchaîne 24 réponses d’affilée' },
      'score-666': { name: 'Trois six', desc: 'Marque 666 points en une partie' },
      'runs-400': { name: 'Inépuisable', desc: 'Joue 400 parties' },
      'words-2000': { name: 'Dictionnaire vivant', desc: 'Trouve 2000 mots' },
      'level-35': { name: 'Maître de la minute', desc: 'Atteins le niveau 35' },
      // Les pistes que la grille ne compte pas : le défi du moment, les défis
      // entre amis, la modération, les mots courts d’affilée et la suite sans
      // passer. Chacune a sa tuile, et son nom ici.
      'weekly-5': { name: 'Assidu', desc: 'Joue le défi du moment cinq fois' },
      'weekly-30': { name: 'Pilier du moment', desc: 'Joue le défi du moment trente fois' },
      'friends-5': { name: 'Entre amis', desc: 'Termine cinq défis entre amis' },
      'friends-25': { name: 'Toujours partant', desc: 'Termine vingt-cinq défis entre amis' },
      'moderation-10': { name: 'Coup d’œil', desc: 'Rends cinquante verdicts en modération' },
      'moderation-30': { name: 'Œil de lynx', desc: 'Rends cent cinquante verdicts en modération' },
      'moderation-60': { name: 'Le tribunal', desc: 'Rends trois cents verdicts en modération' },
      'short-streak-10': { name: 'Petits mots', desc: 'Sors dix mots de moins de cinq lettres d’affilée' },
      'no-pass-50': { name: 'Marathon', desc: 'Trouve cinquante mots d’affilée sans passer une question' },
      'reviews-10': { name: 'Juste arbitre', desc: 'Rends dix verdicts en modération' },
      'word-long-10': { name: 'Mot fleuve', desc: 'Trouve un mot de dix lettres' },
      'word-long-15': { name: 'Mot interminable', desc: 'Trouve un mot de quinze lettres' },
      'speed-25': { name: 'Réflexe vif', desc: 'Trouve un mot à plus de 2,5 lettres par seconde' },
      'speed-35': { name: 'Réflexe éclair', desc: 'Trouve un mot à plus de 3,5 lettres par seconde' },
      'clean-run-10': { name: 'Impeccable', desc: 'Finis dix parties sans passer une question' },
      'powers-7': { name: 'Bricoleur', desc: 'Sers sept pouvoirs différents' },
      'powers-all': { name: 'Tous les pouvoirs', desc: 'Sers les quatorze pouvoirs' },
      'categories-12': { name: 'Grand voyageur', desc: 'Trouve un mot dans douze catégories' },
      'professor-word': { name: 'Élève', desc: 'Joue un mot proposé par le Professeur' },
      'league-bronze': { name: 'Au pied de la pyramide', desc: 'Joue une partie classée' },
      'league-silver': { name: 'Reflets d’argent', desc: 'Atteins la ligue Argent' },
      'league-gold': { name: 'Le trésor', desc: 'Atteins la ligue Or' },
      'league-platinum': { name: 'La ruche', desc: 'Atteins la ligue Platine' },
      'league-diamond': { name: 'Pierre précieuse', desc: 'Atteins la ligue Diamant' },
      'league-master': { name: 'Étoile filante', desc: 'Deviens Maître au classement' },
    } satisfies Record<NamedAchievementId, { name: string; desc: string }>),
  },
}

export type Messages = typeof fr
