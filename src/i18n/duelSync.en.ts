import type { DuelSyncMessages } from './duelSync.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const duelSyncEn: DuelSyncMessages = {
  lead: 'Everyone plays the same game, at the same second. The highest score wins.',
  cardNote: 'Everyone at once on the same game: the highest score wins.',
  cardPlayers: '2 to 8 players',
  cardGuest: 'Sign in to play with your friends.',
  powersTitle: 'Your powers',
  powersLead: (slots: number) => (slots > 1 ? 'Tap the two powers to bring.' : 'Tap the power to bring.'),
  powersNone: 'No powers yet: you earn them by levelling up.',
  powerClosed: (name: string) => `${name} · off in duels`,
  voteTitle: 'Vote for the categories',
  voteLead: (votes: number, kept: number) => `Tick up to ${votes}. The ${kept} with the most votes make the game.`,
  voteLeft: (seconds: number) => `${seconds}s`,
  votes: (count: number) => `${count} ${plural(count, 'vote', 'votes')}`,
  revealTitle: 'Coming up',
  sameGame: 'Same letters and same categories for everyone. Each at their own pace.',
  loading: 'Fetching the words…',
  waitingTitle: 'Your game is over',
  waitingLead: (points: string) => `${points} points. Waiting for the others…`,
  playing: 'still playing',
  finished: 'done',
  recapEyebrow: 'The recap',
  round: (index: number, total: number) => `Pair ${index} of ${total}`,
  passed: 'skipped',
  nothing: 'nothing',
  sameWord: 'same word',
  faster: 'Tap to speed up',
  toPodium: 'See the podium',
  podiumEyebrow: 'Result',
  scoreLine: (words: number, points: string) => `${words} ${plural(words, 'word', 'words')} · ${points} pts`,
  tie: 'It’s a tie!',
  approx: 'one letter off',
  hushed: 'clock frozen',
  outdated: 'A player at this table needs to update Lettre Minute to play duels.',
  /** Les trois temps des règles : le vote, la même partie, le score. */
  tutorial: [
    ['First, a vote', 'Everyone ticks their favourite categories. The ones with the most votes make the game.'],
    ['Same game, same second', 'Everyone gets the same letters and the same categories, in the same order. Your powers come with you.'],
    ['Highest score wins', 'During the game you watch the others’ scores climb. At the end, the recap shows who answered what.'],
  ],
}
