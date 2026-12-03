import type { WeeklyMessages } from './weekly.fr'

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)
// One formatter, not one per call: the endurance clock asks ten times a second.
const secondsFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 })
const seconds = (value: number) => secondsFormat.format(value)

function ordinal(rank: number): string {
  const tens = rank % 100
  if (tens >= 11 && tens <= 13) return `${rank}th`
  return `${rank}${['th', 'st', 'nd', 'rd'][rank % 10] ?? 'th'}`
}

export const weeklyEn: WeeklyMessages = {
  title: 'Challenge of the moment',
  duration: (days, hours, minutes) =>
    days > 0 ? `${days} d ${hours} h` : hours > 0 ? `${hours} h ${minutes} min` : `${Math.max(1, minutes)} min`,
  ends: (left) => `Ends in ${left}`,
  closed: 'This challenge is over',
  unitSeconds: 's',
  unitPoints: 'points',
  survival: 'Survival time',
  noFinish: 'Did not finish',
  you: 'you',
  card: {
    play: 'Play',
    attempts: (left) => (left > 0 ? `${left} ${plural(left, 'attempt', 'attempts')} today` : 'No attempts left today'),
  },
  /** Une spécialité de plusieurs catégories : son nom, et ce qu'elle joue. */
  groups: { nature: { name: 'Nature', rule: 'Mammals, sea creatures, birds and reptiles, plants: the whole run is played on these four categories.' } },
  rules: {
    solo: 'Today’s run, the same for everyone.',
    endurance: 'You start with thirty seconds, and every word gives time back. Last as long as you can.',
    delayed: 'The answer you owe is the one to the previous question.',
    reversed: 'A word that ends with this letter. A country ending in M? Vietnam!',
    race: 'Find ten words as fast as you can: the clock counts up and stops at the tenth.',
    specialist: 'One category for the whole run: only the letter changes.',
  },
  screen: {
    back: 'Back',
    best: 'My best',
    rank: 'My rank',
    rankOf: (rank, players) => `${ordinal(rank)} of ${players}`,
    noBest: 'Not played yet',
    introLeft: (left) => `${left} ${plural(left, 'attempt', 'attempts')} in the challenge of the moment`,
    allUsed: 'You have played all of today’s attempts. They come back at midnight.',
    slot: { used: 'Played', free: 'Available', ad: 'With an ad', plus: 'With Premium', locked: 'Premium' },
    confirmTitle: (n) => `Start attempt ${n}?`,
    confirmBody: 'One attempt will be used, even if you leave halfway.',
    confirmGo: 'Let’s go',
    confirmCancel: 'Cancel',
    watchAd: 'Watch an ad for one more attempt',
    adBusy: 'The ad is on its way…',
    adFailed: 'No ad right now, try again in a moment.',
    goPremium: 'Go Premium: 3 attempts a day',
    tutorial: 'See the tutorial again',
    results: 'This challenge’s ranking',
    refused: 'No attempts left for today.',
    offline: 'Offline: your attempts are counted on this device.',
    loading: 'The challenge is loading…',
  },
  intro: {
    kicker: 'This challenge',
    next: 'Got it',
    try: 'Try it first',
    skip: 'Skip',
    endurance: {
      steps: [
        ['30 s', 'You start with thirty seconds on the clock.'],
        ['+2 to 4 s', 'Every valid word gives time back: the rarer it is, the more it gives.'],
        ['As long as it holds', 'The run lasts until the clock reaches zero.'],
      ],
      table: 'What a word gives back',
      score: 'Your score is your survival time: the ranking counts seconds.',
    },
    delayed: {
      steps: [
        ['A then B', 'You see a question and submit it empty: the clock starts.'],
        ['Delayed', 'On every question, you answer the one before.'],
        ['Sixty seconds', 'Looking at the question to fill again costs three seconds.'],
      ],
      score: 'Your score is counted in points, like a solo run.',
    },
    reversed: {
      steps: [
        ['Backwards', 'The letter rules the end of the word, not its start.'],
        ['A word that ends with this letter.', 'A country ending in M? Vietnam!'],
        ['Sixty seconds', 'The rest is a run like any other.'],
      ],
      score: 'Your score is counted in points, like a solo run.',
    },
    race: {
      steps: [
        ['10 words', 'Ten right words, on the questions as they come.'],
        ['The clock counts up', 'It starts at zero and stops at your tenth word.'],
        ['Skipping costs 5 s', 'Each skipped question adds five seconds. After three minutes, the race stops without a finish.'],
      ],
      score: 'Your score is your time: the fastest wins.',
    },
    specialist: {
      steps: [
        ['One category', 'The whole run is played on the same category, announced in advance.'],
        ['Every letter', 'Only the letter changes from one question to the next, never the same one twice in a row.'],
        ['Sixty seconds', 'The rest is a run like any other.'],
      ],
      score: 'Your score is counted in points, like a solo run.',
    },
    specialistGroup: {
      steps: [
        ['One theme', 'The whole run is played on several categories of the same theme, announced in advance.'],
        ['The category changes', 'Each question moves to another category of the theme, with a new letter.'],
        ['Sixty seconds', 'The rest is a run like any other.'],
      ],
      score: 'Your score is counted in points, like a solo run.',
    },
  },
  run: {
    survival: 'Survival',
    bonus: (value) => `+${seconds(value)} s`,
  },
  done: {
    record: 'New record!',
    noRecord: 'No record this time',
    yours: 'This attempt',
    best: 'Your record',
    rank: 'Provisional rank',
    left: (left) => (left > 0 ? `You have ${left} ${plural(left, 'attempt', 'attempts')} left today` : 'No attempts left today'),
    again: 'Back to the challenge',
    saving: 'Sending your attempt…',
    notSent: 'Your attempt could not be sent. It will not count in the ranking.',
    words: (count) => `${count} ${plural(count, 'word', 'words')}`,
  },
  results: {
    title: 'Ranking',
    provisional: 'Provisional: the challenge goes on',
    final: 'Final result',
    podium: 'The podium',
    mine: 'My place',
    board: 'All players',
    trophies: 'This challenge’s trophies',
    trophiesHint: 'One trophy per player, never two. Tap to react.',
    noTrophies: 'Trophies are decided once enough players have played.',
    empty: 'Nobody has played this challenge yet: the honour is yours.',
    loadFailed: 'Could not load the ranking right now.',
    retry: 'Try again',
    attempts: (count) => `${count} ${plural(count, 'attempt', 'attempts')}`,
    players: (count) => `${count} ${plural(count, 'player', 'players')}`,
    more: 'Show more players',
    react: 'React',
    reactOnly: 'Only those who played this challenge can react.',
    back: 'Back',
    play: 'Play',
  },
  trophy: {
    'weekly-rarest': ['The finder', (_, word) => `“${word}”, the rarest word of the challenge`],
    'weekly-original': ['The original', (value) => `${value} ${plural(value, 'word nobody else wrote', 'words nobody else wrote')}`],
    'weekly-climber': ['The climber', (value, _, unit) => `+${seconds(value)} ${unit} between their first attempt and their best`],
    'weekly-streak': ['The streaker', (value) => `a streak of ${value} words`],
    'weekly-fastest': ['The flash', (value, word) => `“${word}” in ${seconds(value)} s`],
    'weekly-persistent': ['The stubborn', (value) => `${value} attempts on the challenge`],
    'weekly-longest': ['The long word', (value, word) => `“${word}”, ${value} letters`],
    'weekly-sheep': ['The sheep', (value) => `${value} ${plural(value, 'word', 'words')} in common with the crowd`],
  },
  recap: {
    kicker: 'Challenge of the moment',
    title: 'The challenge is over',
    curve: 'Your record, attempt after attempt',
    rankCurve: 'Your rank, day after day',
    rankDays: ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as readonly string[],
    attempt: (n) => `A${n}`,
    finalRank: 'Final rank',
    rankOf: (rank, players) => `${ordinal(rank)} of ${players}`,
    best: 'Your best',
    attempts: (count) => `${count} ${plural(count, 'attempt', 'attempts')}`,
    trophy: 'Your trophy',
    newOpen: 'The new challenge is open',
    go: 'See the new challenge',
    results: 'See the results',
    later: 'Later',
    loading: 'The recap is on its way…',
  },
}
