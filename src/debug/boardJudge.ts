/**
 * Un juge de planche : des dictionnaires inventés, une douzaine de mots par
 * lettre, pour qu'une partie tire ses couples sans charger les vrais.
 */
import { NO_USAGE } from '../domain/rarity'
import type { Judge } from '../domain/run'
import { buildWordPack, commonWord, findWord, lettersWithEnough, type WordPack } from '../domain/words'

export const PLAY_IDS = ['animaux', 'pays', 'couleurs', 'metiers', 'sports']

function boardPack(id: string): WordPack {
  return buildWordPack(
    id,
    'ABCDEFGHILMNOPRST'.split('').flatMap((letter) => Array.from({ length: 12 }, (_, i) => [`${letter}${id}${i}`, 50, 1] as const)),
  )
}

const boardPacks = new Map(PLAY_IDS.map((id) => [id, boardPack(id)]))
export const BOARD_JUDGE: Judge = {
  find: (id, word) => (boardPacks.get(id) ? findWord(boardPacks.get(id)!, word) : null),
  usage: () => NO_USAGE,
  known: () => 12,
  letters: (id) => (boardPacks.get(id) ? lettersWithEnough(boardPacks.get(id)!, 12) : []),
  common: (id, letter, played) => (boardPacks.get(id) ? commonWord(boardPacks.get(id)!, letter, played) : null),
}

