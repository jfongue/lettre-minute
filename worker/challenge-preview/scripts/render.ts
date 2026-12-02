// Draws a sample card to out/card.png with Node, to look at the layout
// without a Worker: npm run render [-- fr|en|…] [anonymous] [noscore].
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import satori, { init } from 'satori/standalone'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { renderCard, type Font } from '../src/card.ts'

const here = new URL('..', import.meta.url)
const [lang = 'fr', ...flags] = process.argv.slice(2)
await init(await readFile(new URL('node_modules/satori/yoga.wasm', here)))
await initWasm(await readFile(new URL('node_modules/@resvg/resvg-wasm/index_bg.wasm', here)))
const fonts: Font[] = []
for (const weight of [500, 700] as const)
  for (const subset of ['latin', 'latin-ext'])
    fonts.push({ name: subset === 'latin' ? 'Jost' : 'Jost Ext', weight, style: 'normal', data: (await readFile(new URL(`fonts/jost-${subset}-${weight}-normal.woff`, here))).buffer as ArrayBuffer })
const png = await renderCard(
  {
    appName: lang === 'fr' ? ['Lettre', 'Minute'] : ['Letter', 'Minute'],
    lead: lang === 'fr' ? ['', ' te défie'] : ['', ' challenges you'],
    owner: flags.includes('anonymous') ? null : 'Jérémy Łukasz',
    leadAnonymous: lang === 'fr' ? 'Un défi t’attend' : 'A challenge awaits you',
    points: flags.includes('noscore') ? null : (12345).toLocaleString(lang),
    pts: 'pts',
    inSeconds: lang === 'fr' ? 'à battre en 60 secondes' : 'to beat in 60 seconds',
    categories: ['Pays', 'Mammifères', 'Couleurs', 'Grandes villes', 'Petit objet', 'Métiers'],
    footer: lang === 'fr' ? '12 joueurs l’ont déjà relevé' : '12 players have taken it up',
  },
  fonts,
  satori as never,
  Resvg as never,
)
await mkdir(new URL('out/', here), { recursive: true })
await writeFile(new URL('out/card.png', here), png)
console.log(`out/card.png, ${png.length} bytes`)
