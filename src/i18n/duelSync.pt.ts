import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncPt: DuelSyncMessages = {
  lead: 'Todos jogam a mesma partida, no mesmo segundo. Vence a maior pontuação.',
  cardNote: 'Todos ao mesmo tempo na mesma partida: vence a maior pontuação.',
  cardPlayers: 'De 2 a 8 jogadores',
  cardGuest: 'Entre na sua conta para jogar com seus amigos.',
  powersTitle: 'Seus poderes',
  powersLead: (slots: number) => (slots > 1 ? 'Toque nos dois poderes que vai levar.' : 'Toque no poder que vai levar.'),
  powersNone: 'Ainda sem poderes: eles vêm quando você sobe de nível.',
  powerClosed: (name: string) => `${name} · fechado no duelo`,
  voteTitle: 'Vote nas categorias',
  voteLead: (votes: number, kept: number) => `Marque até ${votes}. As ${kept} mais votadas formam a partida.`,
  voteLeft: (seconds: number) => `${seconds} s`,
  votes: (count: number) => `${count} ${plural(count, 'voto', 'votos')}`,
  revealTitle: 'Em jogo',
  sameGame: 'Mesmas letras e mesmas categorias para todos. Cada um no seu ritmo.',
  loading: 'As palavras estão chegando…',
  waitingTitle: 'Sua partida acabou',
  waitingLead: (points: string) => `${points} pontos. Esperando os outros…`,
  playing: 'ainda jogando',
  finished: 'terminou',
  recapEyebrow: 'O resumo',
  round: (index: number, total: number) => `Par ${index} de ${total}`,
  passed: 'pulou',
  nothing: 'nada',
  sameWord: 'mesma palavra',
  faster: 'Toque para acelerar',
  toPodium: 'Ver o pódio',
  podiumEyebrow: 'Resultado',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'palavra', 'palavras')} · ${points} pts`,
  tie: 'Empate!',
  approx: 'por uma letra',
  hushed: 'relógio parado',
  outdated: 'Um jogador da mesa precisa atualizar o Lettre Minute para jogar o duelo.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['Primeiro, a votação', 'Cada um marca suas categorias favoritas. As mais votadas formam a partida.'],
    ['Mesma partida, mesmo segundo', 'Todos recebem as mesmas letras e as mesmas categorias, na mesma ordem. Seus poderes vão com você.'],
    ['Vence a maior pontuação', 'Durante a partida, você vê a pontuação dos outros subir. No fim, o resumo mostra quem respondeu o quê.'],
  ],
}
