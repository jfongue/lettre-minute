import { compactWord } from './text'

/**
 * Words the dictionaries accept but the game does not put forward by itself:
 * the offer's cards, the hidden answers and the Professor show words to a
 * general audience, and « Strip club » or « Porn star » ranked among them. The seven languages share one
 * list, so a word that is harmless in another one (« tit », « troia ») stays out.
 */
const UNSEEMLY = new Set(
  `
  strip club, brothel, whorehouse, knock-shop, bikini bar, porn shop, sex shop, sexshop, sexy-shop
  porn star, prostitute, whore, call girl, callgirl, escort girl, escort boy, stripper, lap dancer, dominatrix
  sex worker, pornographer, nude model, erotic photography model, swinger, strip poker
  bordel, lupanar, bar à putes, prostitué, prostituée, strip-teaseur, strip-teaseuse, dominatrice, pornographe, travailleur du sexe
  hure, nutte, domina, stripperin, prostituierte, prostituierter, zuhälter, pornodarstellerin, sexarbeiter, sexarbeiterin, erotikmodel
  puta, puta callejera, prostituta, prostituto, casa de putas, puterío, actor porno, actriz porno, pornógrafo, pornógrafa
  sexoservidor, sexoservidora, trabajador sexual, trabajadora sexual, trabalhador sexual
  puttana, meretrice, meretriz, hoer, hoertje, prostituee, pornograaf
  penis, human penis, cat penis, menselijke penis, penis des menschen, pénis humain, pene, pene humano, pene umano, pénis humano
  vagina, human vagina, vagina des menschen, menselijke vagina, vagin, vagin humain, vagina humana, vagina umana
  vulva, vulve, clitoris, clitoride, scrotum, escroto, scroto, anus, boob, pussy lips, sexe, cul, culo, cu, zizi
  `
    .split(/[,\n]/)
    .map(compactWord)
    .filter(Boolean),
)

export function isUnseemly(word: string): boolean {
  return UNSEEMLY.has(compactWord(word))
}
