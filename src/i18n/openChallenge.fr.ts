import type { JoinOutcome } from '../lib/cloud'

const plural = (count: number, one: string, many: string) => (count > 1 ? many : one)

/**
 * Le défi ouvert (0133) : la carte d'invitation d'un lien, le défi lancé d'un
 * bilan, les liens et l'image à partager, le classement à trente et le nom
 * qu'un anonyme gagne à afficher. Écrit à part de `fr.ts` — qui le reprend
 * sous `openChallenge` — pour que ses sept langues tiennent dans un seul chantier.
 */
export const openChallengeFr = {
  inviteTitle: (name: string) => `${name} te défie !`,
  inviteTitleAnonymous: 'Un défi t’attend !',
  toBeat: (points: string) => `${points} pts à battre`,
  first: 'Personne ne l’a encore joué : ouvre le bal.',
  seats: (players: number, hours: number) => `${players} ${plural(players, 'joueur', 'joueurs')} · encore ${hours} h`,
  language: (language: string) => `Défi en ${language} : la partie se joue dans cette langue.`,
  accept: 'Relever le défi',
  later: 'Plus tard',
  close: 'Fermer',
  joins: {
    finished: 'Ce défi est terminé.',
    full: 'Ce défi est complet.',
    unknown: 'Ce lien ne mène à aucun défi.',
    forbidden: 'Connecte-toi pour relever ce défi.',
    unreachable: 'Le serveur ne répond pas. Réessaie dans un instant.',
  } satisfies Record<Exclude<JoinOutcome, 'joined' | 'already'>, string> as Record<Exclude<JoinOutcome, 'joined' | 'already'>, string>,
  own: 'Lancer mon propre défi',
  ownLead: 'Lance le tien sur les mêmes catégories : tu joues tout de suite, puis tu partages ton lien.',
  fromRun: 'Défier mes amis',
  newsEyebrow: 'Nouveau',
  newsTitle: 'Défie tes proches et déterminez le meilleur de votre groupe.',
  fromRunFailed: 'Le défi n’a pas pu s’ouvrir. Réessaie.',
  orLink: 'Personne à cocher ? Lance le défi seul : tu pourras ensuite inviter des amis et partager son lien, jusqu’à trente joueurs.',
  launchLink: 'Lancer sans ami',
  shareResult: 'Partager mon résultat',
  shareChallenge: 'Partager mon défi',
  sharing: 'Préparation…',
  copied: 'Copié : colle-le où tu veux.',
  shareFailed: 'Le partage n’a pas pu s’ouvrir.',
  message: (points: string, link: string) => `J’ai fait ${points} pts à Lettre Minute. Tu fais mieux en 60 secondes ? ${link}`,
  messageFresh: (link: string) => `Je te défie à Lettre Minute : une lettre, une catégorie, 60 secondes. ${link}`,
  messageRun: (points: string) => `${points} pts à Lettre Minute. Une lettre, une catégorie, 60 secondes : tu fais mieux ?`,
  messageOver: (place: string, points: string) => `Défi terminé : ${place} avec ${points} pts à Lettre Minute. Lance le tien : une lettre, une catégorie, 60 secondes.`,
  arrivals: (count: number, ago: string) => `${count} ${plural(count, 'joueur', 'joueurs')} · dernier ${ago}`,
  ago: (minutes: number) =>
    minutes < 1 ? 'à l’instant' : minutes < 60 ? `il y a ${minutes} min` : `il y a ${Math.floor(minutes / 60)} h`,
  fresh: 'nouveau',
  hidden: (count: number) => `${count} de plus`,
  anonymous: 'Anonyme',
  you: 'C’est toi',
  signIn: 'Connecte-toi pour afficher ton nom',
  signInScore: 'Connecte-toi pour inscrire ton score',
  guestLead: 'Ton score n’est pas encore au classement du défi : il n’y entre qu’une fois connecté.',
  guestFailed: 'Ton score n’a pas pu rejoindre le défi.',
  tally: (count: number) => `×${count}`,
  silent: (count: number) => `${count} ${plural(count, 'n’a rien trouvé', 'n’ont rien trouvé')}`,
  sheet: {
    ready: 'Ton défi est prêt',
    title: 'Envoie-le, joue quand tu veux',
    invite: 'Inviter dans le défi',
    link: 'Lien du défi',
    copy: 'Copier',
    qr: 'QR code',
    friends: 'Mes amis',
    more: 'Autres…',
    lobby: 'Voir le salon',
    play: 'Jouer',
    qrTitle: 'Scanne pour jouer',
    close: 'Fermer',
    apps: { whatsapp: 'WhatsApp', messenger: 'Messenger', sms: 'SMS', telegram: 'Telegram', discord: 'Discord' },
  },
  lobby: {
    leads: (name: string, points: string) => `${name} mène avec ${points}`,
    youLead: (points: string) => `Tu mènes avec ${points}`,
    nobody: 'Personne n’a encore joué',
    playing: 'en partie',
    yourTurn: 'à toi de jouer',
    joined: (name: string) => `${name} vient de rejoindre`,
    someone: 'Quelqu’un vient de rejoindre',
    playMine: 'Jouer ma partie',
    shareAria: 'Inviter',
    moreWaiting: (count: number) => `et ${count} ${plural(count, 'autre', 'autres')}`,
  },
  card: {
    points: 'pts',
    rank: (rank: number, count: number) => `${rank}${rank === 1 ? 'er' : 'e'} sur ${count}`,
    words: (count: number) => `${count} ${plural(count, 'mot', 'mots')}`,
    record: 'Nouveau record',
    rare: (word: string) => `« ${word} », un mot rare`,
    call: 'Bats-moi',
    challengeCall: 'Relève le défi',
    over: 'Défi terminé',
    startCall: 'Lance ton défi',
    tagline: 'Une lettre · une catégorie · 60 secondes',
  },
}

export type OpenChallengeMessages = typeof openChallengeFr
