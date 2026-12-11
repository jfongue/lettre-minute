/**
 * What a push says, in the language of the phone it goes to. Kept here rather
 * than in `src/i18n/`: the function runs on the server, apart from the game's
 * bundle. The wording follows `challenge.invitePop`, `challenge.overPop` and
 * `duel.inviteCard`.
 *
 * `duel_cancel` has no wording: it says nothing, it only takes a notification
 * back down (`sendSilent`, `fcm.ts`), and the phone's language is still the one
 * the invitation was written in.
 */

export type PushKind = 'invite' | 'recap' | 'duel' | 'duel_cancel' | 'match' | 'joined' | 'passed' | 'pool'
export type SpokenKind = Exclude<PushKind, 'duel_cancel'>

interface Wording {
  invite: (owner: string, players: number) => { title: string; body: string }
  recap: (owner: string) => { title: string; body: string }
  duel: (owner: string, players: number) => { title: string; body: string }
  /** The ranked queue found an opponent while the app was closed: a minute to come back. */
  match: (opponent: string) => { title: string; body: string }
  /** The first player to take up an open challenge, told to its owner (0133); `player` is empty for an anonymous one. */
  joined: (player: string, score: number) => { title: string; body: string }
  /** Someone just finished above the player in an open challenge. */
  passed: (player: string, score: number) => { title: string; body: string }
  /** Someone played the grid the player was waiting on (0152); `outcome` is 1 won, 0 drawn, -1 lost. */
  pool: (player: string, outcome: number) => { title: string; body: string }
}

const WORDING: Record<string, Wording> = {
  fr: {
    invite: (owner, players) => ({ title: `${owner} te défie !`, body: `${players} joueurs, les mêmes lettres pour tous. 24 h pour jouer.` }),
    recap: (owner) => ({ title: 'Défi terminé !', body: `Le défi de ${owner} est terminé : le bilan t’attend.` }),
    duel: (owner, players) => ({ title: `${owner} t’invite à un duel`, body: `${players} à la table. Rejoins-les tant qu’il reste une place.` }),
    match: (opponent) => ({ title: 'Adversaire trouvé !', body: `${opponent || 'Un joueur'} t’attend pour un duel classé. Une minute pour accepter.` }),
    joined: (player, score) => ({ title: `${player || 'Quelqu’un'} a relevé ton défi !`, body: `${score} pts. Viens voir le classement.` }),
    passed: (player, score) => ({ title: `${player || 'Quelqu’un'} t’a dépassé !`, body: `${score} pts sur le défi : le classement a bougé.` }),
    pool: (player, outcome) => ({
      title: outcome > 0 ? 'Duel classé gagné !' : outcome < 0 ? 'Duel classé perdu' : 'Duel classé : égalité',
      body: `${player || 'Un joueur'} a joué ta grille. Viens voir ton rang.`,
    }),
  },
  en: {
    invite: (owner, players) => ({ title: `${owner} challenges you!`, body: `${players} players, the same letters for all. 24 h to play.` }),
    recap: (owner) => ({ title: 'Challenge over!', body: `${owner}’s challenge is over: the results are in.` }),
    duel: (owner, players) => ({ title: `${owner} invites you to a duel`, body: `${players} at the table. Join while there is room.` }),
    match: (opponent) => ({ title: 'Opponent found!', body: `${opponent || 'A player'} is waiting for a ranked duel. One minute to accept.` }),
    joined: (player, score) => ({ title: `${player || 'Someone'} took up your challenge!`, body: `${score} pts. Come see the standings.` }),
    passed: (player, score) => ({ title: `${player || 'Someone'} just passed you!`, body: `${score} pts in the challenge: the standings moved.` }),
    pool: (player, outcome) => ({
      title: outcome > 0 ? 'Ranked duel won!' : outcome < 0 ? 'Ranked duel lost' : 'Ranked duel: a draw',
      body: `${player || 'A player'} played your grid. Come and see your rank.`,
    }),
  },
  es: {
    invite: (owner, players) => ({ title: `¡${owner} te reta!`, body: `${players} jugadores, las mismas letras para todos. 24 h para jugar.` }),
    recap: (owner) => ({ title: '¡Reto terminado!', body: `El reto de ${owner} ha terminado: los resultados te esperan.` }),
    duel: (owner, players) => ({ title: `${owner} te invita a un duelo`, body: `${players} en la mesa. Entra mientras quede sitio.` }),
    match: (opponent) => ({ title: '¡Rival encontrado!', body: `${opponent || 'Un jugador'} te espera para un duelo clasificatorio. Un minuto para aceptar.` }),
    joined: (player, score) => ({ title: `¡${player || 'Alguien'} aceptó tu reto!`, body: `${score} pts. Ven a ver la clasificación.` }),
    passed: (player, score) => ({ title: `¡${player || 'Alguien'} te ha adelantado!`, body: `${score} pts en el reto: la clasificación se ha movido.` }),
    pool: (player, outcome) => ({
      title: outcome > 0 ? '¡Duelo clasificatorio ganado!' : outcome < 0 ? 'Duelo clasificatorio perdido' : 'Duelo clasificatorio: empate',
      body: `${player || 'Un jugador'} ha jugado tu tablero. Ven a ver tu rango.`,
    }),
  },
  de: {
    invite: (owner, players) => ({ title: `${owner} fordert dich heraus!`, body: `${players} Spieler, dieselben Buchstaben für alle. 24 Std. zum Spielen.` }),
    recap: (owner) => ({ title: 'Duell beendet!', body: `Das Duell von ${owner} ist vorbei: das Ergebnis wartet.` }),
    duel: (owner, players) => ({ title: `${owner} lädt dich zu einem Duell ein`, body: `${players} am Tisch. Komm dazu, solange Platz ist.` }),
    match: (opponent) => ({ title: 'Gegner gefunden!', body: `${opponent || 'Ein Spieler'} wartet auf ein gewertetes Duell. Eine Minute zum Annehmen.` }),
    joined: (player, score) => ({ title: `${player || 'Jemand'} hat deine Herausforderung angenommen!`, body: `${score} Pkt. Schau dir die Rangliste an.` }),
    passed: (player, score) => ({ title: `${player || 'Jemand'} hat dich überholt!`, body: `${score} Pkt. in der Herausforderung: die Rangliste hat sich bewegt.` }),
    pool: (player, outcome) => ({
      title: outcome > 0 ? 'Ranglisten-Duell gewonnen!' : outcome < 0 ? 'Ranglisten-Duell verloren' : 'Ranglisten-Duell: unentschieden',
      body: `${player || 'Ein Spieler'} hat dein Raster gespielt. Sieh dir deinen Rang an.`,
    }),
  },
  it: {
    invite: (owner, players) => ({ title: `${owner} ti sfida!`, body: `${players} giocatori, le stesse lettere per tutti. 24 h per giocare.` }),
    recap: (owner) => ({ title: 'Sfida finita!', body: `La sfida di ${owner} è finita: i risultati ti aspettano.` }),
    duel: (owner, players) => ({ title: `${owner} ti invita a un duello`, body: `${players} al tavolo. Entra finché c’è posto.` }),
    match: (opponent) => ({ title: 'Avversario trovato!', body: `${opponent || 'Un giocatore'} ti aspetta per un duello classificato. Un minuto per accettare.` }),
    joined: (player, score) => ({ title: `${player || 'Qualcuno'} ha accettato la tua sfida!`, body: `${score} pt. Vieni a vedere la classifica.` }),
    passed: (player, score) => ({ title: `${player || 'Qualcuno'} ti ha superato!`, body: `${score} pt nella sfida: la classifica è cambiata.` }),
    pool: (player, outcome) => ({
      title: outcome > 0 ? 'Duello classificato vinto!' : outcome < 0 ? 'Duello classificato perso' : 'Duello classificato: pareggio',
      body: `${player || 'Un giocatore'} ha giocato la tua griglia. Vieni a vedere il tuo grado.`,
    }),
  },
  nl: {
    invite: (owner, players) => ({ title: `${owner} daagt je uit!`, body: `${players} spelers, dezelfde letters voor iedereen. 24 u om te spelen.` }),
    recap: (owner) => ({ title: 'Uitdaging afgelopen!', body: `De uitdaging van ${owner} is afgelopen: de uitslag wacht.` }),
    duel: (owner, players) => ({ title: `${owner} nodigt je uit voor een duel`, body: `${players} aan tafel. Kom erbij zolang er plaats is.` }),
    match: (opponent) => ({ title: 'Tegenstander gevonden!', body: `${opponent || 'Een speler'} wacht op een ranked duel. Eén minuut om te accepteren.` }),
    joined: (player, score) => ({ title: `${player || 'Iemand'} gaat je uitdaging aan!`, body: `${score} ptn. Kom de stand bekijken.` }),
    passed: (player, score) => ({ title: `${player || 'Iemand'} is je voorbij!`, body: `${score} ptn in de uitdaging: de stand is veranderd.` }),
    pool: (player, outcome) => ({
      title: outcome > 0 ? 'Rangduel gewonnen!' : outcome < 0 ? 'Rangduel verloren' : 'Rangduel: gelijkspel',
      body: `${player || 'Een speler'} heeft je rooster gespeeld. Kom je rang bekijken.`,
    }),
  },
  pt: {
    invite: (owner, players) => ({ title: `${owner} desafia-te!`, body: `${players} jogadores, as mesmas letras para todos. 24 h para jogar.` }),
    recap: (owner) => ({ title: 'Desafio terminado!', body: `O desafio de ${owner} terminou: os resultados esperam-te.` }),
    duel: (owner, players) => ({ title: `${owner} convida-te para um duelo`, body: `${players} à mesa. Entra enquanto há lugar.` }),
    match: (opponent) => ({ title: 'Adversário encontrado!', body: `${opponent || 'Um jogador'} espera-te para um duelo ranqueado. Um minuto para aceitar.` }),
    joined: (player, score) => ({ title: `${player || 'Alguém'} aceitou o teu desafio!`, body: `${score} pts. Vem ver a classificação.` }),
    passed: (player, score) => ({ title: `${player || 'Alguém'} passou-te à frente!`, body: `${score} pts no desafio: a classificação mexeu.` }),
    pool: (player, outcome) => ({
      title: outcome > 0 ? 'Duelo ranqueado ganho!' : outcome < 0 ? 'Duelo ranqueado perdido' : 'Duelo ranqueado: empate',
      body: `${player || 'Um jogador'} jogou a tua grade. Vem ver o teu escalão.`,
    }),
  },
}

export function pushText(kind: SpokenKind, lang: string, owner: string, players: number, score = 0): { title: string; body: string } {
  const wording = WORDING[lang] ?? WORDING.fr!
  if (kind === 'joined') return wording.joined(owner, score)
  if (kind === 'passed') return wording.passed(owner, score)
  if (kind === 'invite') return wording.invite(owner, players)
  if (kind === 'duel') return wording.duel(owner, players)
  if (kind === 'match') return wording.match(owner)
  if (kind === 'pool') return wording.pool(owner, score)
  return wording.recap(owner)
}
