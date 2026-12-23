import '@fontsource-variable/jost/index.css'

/**
 * The page a shared link or the invitation mail opens (invite.html), outside
 * the game: it says who invites and how to get the game. Android is on the
 * Play Store for everyone now, so one button leads there, straight to the
 * game's page: the testers' group and the « become a tester » step it needed
 * while the game was a closed test are gone.
 */

interface PageText {
  appName: string
  lead: readonly [string, string]
  leadAnonymous: string
  /** A run that plays itself beside the way in: letter, category, the word typed, its points. */
  demo: {
    caption: string
    score: string
    rounds: readonly (readonly [letter: string, category: string, word: string, points: number])[]
  }
  android: string
  install: string
  /**
  * Under the step to take next, since it leaves for a page of Google's own:
  * what to do there, and to come back to this tab.
   */
   hints: { install: string }
  /** A quiet line under the steps: the game on the portal, for everyone not on Android. */
  iphone: readonly [string, string]
  /** The big button of a challenge's page, on the visitor's own device. */
  play: string
  /** The three devices a challenge is played on, the portal's two never called the web version. */
  devices: { android: string; iphone: string; computer: string }
  /** What the buttons leave on the clipboard, for the app to read at its first launch. */
  clip(inviter: string, code: string): string
  /** An open challenge's link (`?d=`, 0133). */
  challenge: {
    lead: readonly [string, string]
    leadAnonymous: string
    score(points: number): string
    accept: string
    clip(code: string): string
    /** The standings under the buttons (0135): who has played, and how high. */
    board: string
    anonymous: string
    more(count: number): string
    /** Full or over: the way in stays, the game then offers a challenge of one's own. */
    full: string
    finished: string
  }
}

const TEXTS: Record<string, PageText> = {
  fr: {
    appName: 'Lettre Minute',
    lead: ['', ' t’invite à jouer.'],
    leadAnonymous: 'Viens jouer à Lettre Minute.',
    demo: {
      caption: 'Une lettre, une catégorie, 60 secondes',
      score: 'Score',
      rounds: [['P', 'Pays', 'Pérou', 12], ['C', 'Mammifères', 'Chameau', 18], ['B', 'Couleurs', 'Bleu', 6], ['M', 'Métiers', 'Médecin', 9]],
    },
    android: 'Sur Android',
    install: 'Installer le jeu',
    hints: {
      install: 'Installe le jeu depuis le Play Store, puis ouvre-le.',
    },
    iphone: ['Tu as un iPhone ? ', 'Clique ici'],
    play: 'Jouer',
    devices: { android: 'Android', iphone: 'iPhone', computer: 'Ordinateur' },
    clip: (inviter, code) => `Invitation Lettre Minute${inviter ? ` de ${inviter}` : ''} : ${code}`,
    challenge: {
      lead: ['', ' te défie.'],
      leadAnonymous: 'Un défi t’attend.',
      score: (points) => `${points} pts à battre en 60 secondes`,
      accept: 'Relever le défi',
      clip: (code) => `Défi Lettre Minute : ${code}`,
      board: 'Classement',
      anonymous: 'Anonyme',
      more: (count) => `${count} de plus`,
      full: 'Ce défi est complet : ouvre le jeu et lance le tien.',
      finished: 'Ce défi est terminé : ouvre le jeu et lance le tien.',
    },
  },
  en: {
    appName: 'Letter Minute',
    lead: ['', ' invites you to play.'],
    leadAnonymous: 'Come play Letter Minute.',
    demo: {
      caption: 'One letter, one category, 60 seconds',
      score: 'Score',
      rounds: [['P', 'Countries', 'Peru', 12], ['C', 'Mammals', 'Camel', 18], ['B', 'Colours', 'Blue', 6], ['D', 'Jobs', 'Doctor', 9]],
    },
    android: 'On Android',
    install: 'Install the game',
    hints: {
      install: 'Install the game from the Play Store, then open it.',
    },
    iphone: ['Got an iPhone? ', 'Tap here'],
    play: 'Play',
    devices: { android: 'Android', iphone: 'iPhone', computer: 'Computer' },
    clip: (inviter, code) => `Letter Minute invitation${inviter ? ` from ${inviter}` : ''}: ${code}`,
    challenge: {
      lead: ['', ' challenges you.'],
      leadAnonymous: 'A challenge awaits you.',
      score: (points) => `${points} pts to beat in 60 seconds`,
      accept: 'Take up the challenge',
      clip: (code) => `Letter Minute challenge: ${code}`,
      board: 'Standings',
      anonymous: 'Anonymous',
      more: (count) => `${count} more`,
      full: 'This challenge is full: open the game and start your own.',
      finished: 'This challenge is over: open the game and start your own.',
    },
  },
  de: {
    appName: 'Letter Minute',
    lead: ['', ' lädt dich zum Spielen ein.'],
    leadAnonymous: 'Spiel Letter Minute.',
    demo: {
      caption: 'Ein Buchstabe, eine Kategorie, 60 Sekunden',
      score: 'Punkte',
      rounds: [['P', 'Länder', 'Peru', 12], ['K', 'Säugetiere', 'Kamel', 18], ['B', 'Farben', 'Blau', 6], ['A', 'Berufe', 'Arzt', 9]],
    },
    android: 'Auf Android',
    install: 'Spiel installieren',
    hints: {
      install: 'Installiere das Spiel aus dem Play Store und öffne es.',
    },
    iphone: ['Du hast ein iPhone? ', 'Hier tippen'],
    play: 'Spielen',
    devices: { android: 'Android', iphone: 'iPhone', computer: 'Computer' },
    clip: (inviter, code) => `Letter-Minute-Einladung${inviter ? ` von ${inviter}` : ''}: ${code}`,
    challenge: {
      lead: ['', ' fordert dich heraus.'],
      leadAnonymous: 'Eine Herausforderung wartet auf dich.',
      score: (points) => `${points} Pkt. in 60 Sekunden zu schlagen`,
      accept: 'Herausforderung annehmen',
      clip: (code) => `Letter-Minute-Herausforderung: ${code}`,
      board: 'Rangliste',
      anonymous: 'Anonym',
      more: (count) => `${count} weitere`,
      full: 'Diese Herausforderung ist voll: Öffne das Spiel und starte deine eigene.',
      finished: 'Diese Herausforderung ist vorbei: Öffne das Spiel und starte deine eigene.',
    },
  },
  es: {
    appName: 'Letra Minuto',
    lead: ['', ' te invita a jugar.'],
    leadAnonymous: 'Ven a jugar a Letra Minuto.',
    demo: {
      caption: 'Una letra, una categoría, 60 segundos',
      score: 'Puntos',
      rounds: [['P', 'Países', 'Perú', 12], ['C', 'Mamíferos', 'Camello', 18], ['A', 'Colores', 'Azul', 6], ['M', 'Oficios', 'Médico', 9]],
    },
    android: 'En Android',
    install: 'Instalar el juego',
    hints: {
      install: 'Instala el juego desde Play Store y ábrelo.',
    },
    iphone: ['¿Tienes un iPhone? ', 'Pulsa aquí'],
    play: 'Jugar',
    devices: { android: 'Android', iphone: 'iPhone', computer: 'Ordenador' },
    clip: (inviter, code) => `Invitación a Letra Minuto${inviter ? ` de ${inviter}` : ''}: ${code}`,
    challenge: {
      lead: ['', ' te reta.'],
      leadAnonymous: 'Un reto te espera.',
      score: (points) => `${points} pts que superar en 60 segundos`,
      accept: 'Aceptar el reto',
      clip: (code) => `Reto de Letra Minuto: ${code}`,
      board: 'Clasificación',
      anonymous: 'Anónimo',
      more: (count) => `${count} más`,
      full: 'Este reto está completo: abre el juego y lanza el tuyo.',
      finished: 'Este reto ha terminado: abre el juego y lanza el tuyo.',
    },
  },
  it: {
    appName: 'Lettera Minuto',
    lead: ['', ' ti invita a giocare.'],
    leadAnonymous: 'Vieni a giocare a Lettera Minuto.',
    demo: {
      caption: 'Una lettera, una categoria, 60 secondi',
      score: 'Punti',
      rounds: [['P', 'Paesi', 'Perù', 12], ['C', 'Mammiferi', 'Cammello', 18], ['B', 'Colori', 'Blu', 6], ['M', 'Mestieri', 'Medico', 9]],
    },
    android: 'Su Android',
    install: 'Installa il gioco',
    hints: {
      install: 'Installa il gioco dal Play Store, poi aprilo.',
    },
    iphone: ['Hai un iPhone? ', 'Tocca qui'],
    play: 'Gioca',
    devices: { android: 'Android', iphone: 'iPhone', computer: 'Computer' },
    clip: (inviter, code) => `Invito a Lettera Minuto${inviter ? ` di ${inviter}` : ''}: ${code}`,
    challenge: {
      lead: ['', ' ti sfida.'],
      leadAnonymous: 'Una sfida ti aspetta.',
      score: (points) => `${points} pt da battere in 60 secondi`,
      accept: 'Accetta la sfida',
      clip: (code) => `Sfida a Lettera Minuto: ${code}`,
      board: 'Classifica',
      anonymous: 'Anonimo',
      more: (count) => `altri ${count}`,
      full: 'Questa sfida è al completo: apri il gioco e lancia la tua.',
      finished: 'Questa sfida è finita: apri il gioco e lancia la tua.',
    },
  },
  nl: {
    appName: 'Letter Minuut',
    lead: ['', ' nodigt je uit om te spelen.'],
    leadAnonymous: 'Kom Letter Minuut spelen.',
    demo: {
      caption: 'Eén letter, één categorie, 60 seconden',
      score: 'Score',
      rounds: [['P', 'Landen', 'Peru', 12], ['K', 'Zoogdieren', 'Kameel', 18], ['B', 'Kleuren', 'Blauw', 6], ['D', 'Beroepen', 'Dokter', 9]],
    },
    android: 'Op Android',
    install: 'Spel installeren',
    hints: {
      install: 'Installeer het spel via de Play Store en open het.',
    },
    iphone: ['Heb je een iPhone? ', 'Tik hier'],
    play: 'Spelen',
    devices: { android: 'Android', iphone: 'iPhone', computer: 'Computer' },
    clip: (inviter, code) => `Uitnodiging voor Letter Minuut${inviter ? ` van ${inviter}` : ''}: ${code}`,
    challenge: {
      lead: ['', ' daagt je uit.'],
      leadAnonymous: 'Er wacht een uitdaging op je.',
      score: (points) => `${points} ptn te verslaan in 60 seconden`,
      accept: 'Uitdaging aangaan',
      clip: (code) => `Letter Minuut-uitdaging: ${code}`,
      board: 'Stand',
      anonymous: 'Anoniem',
      more: (count) => `nog ${count}`,
      full: 'Deze uitdaging is vol: open het spel en start je eigen.',
      finished: 'Deze uitdaging is voorbij: open het spel en start je eigen.',
    },
  },
  pt: {
    appName: 'Letra Minuto',
    lead: ['', ' convida você para jogar.'],
    leadAnonymous: 'Venha jogar Letra Minuto.',
    demo: {
      caption: 'Uma letra, uma categoria, 60 segundos',
      score: 'Pontos',
      rounds: [['P', 'Países', 'Peru', 12], ['C', 'Mamíferos', 'Camelo', 18], ['A', 'Cores', 'Azul', 6], ['M', 'Profissões', 'Médico', 9]],
    },
    android: 'No Android',
    install: 'Instalar o jogo',
    hints: {
      install: 'Instale o jogo pela Play Store e abra.',
    },
    iphone: ['Tem um iPhone? ', 'Toque aqui'],
    play: 'Jogar',
    devices: { android: 'Android', iphone: 'iPhone', computer: 'Computador' },
    clip: (inviter, code) => `Convite para Letra Minuto${inviter ? ` de ${inviter}` : ''}: ${code}`,
    challenge: {
      lead: ['', ' desafia você.'],
      leadAnonymous: 'Um desafio espera por você.',
      score: (points) => `${points} pts para bater em 60 segundos`,
      accept: 'Aceitar o desafio',
      clip: (code) => `Desafio Letra Minuto: ${code}`,
      board: 'Classificação',
      anonymous: 'Anónimo',
      more: (count) => `mais ${count}`,
      full: 'Este desafio está completo: abra o jogo e lance o seu.',
      finished: 'Este desafio terminou: abra o jogo e lance o seu.',
    },
  },
}

const STORE_URL = 'https://play.google.com/store/apps/details?id=fr.lettreminute.app'

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const lang = navigator.languages.map((tag) => tag.slice(0, 2)).find((tag) => tag in TEXTS) ?? 'en'
const t = TEXTS[lang]!
const query = new URLSearchParams(location.search)
// A name typed by the inviter, shown back to a stranger: short, and escaped.
const inviter = (query.get('from') ?? '').trim().slice(0, 24)
// The inviter's code (`my_invite_code`, 0034) travels on to the game by every
// way in: Play's install referrer, the web version's address, the clipboard.
// Whichever arrives, the account made next befriends the inviter.
const ref = /^[0-9a-f]{12}$/.test(query.get('ref') ?? '') ? query.get('ref')! : null

// An open challenge's code (0133): the page offers both ways to it — Android,
// the app or the store that installs it; anything else, the game on the
// portal, which hands the code to the game as its own invitation does. The
// web version is never offered: it is only for debugging.
const challengeCode = /^[A-HJ-NP-Z2-9]{6}$/.test((query.get('d') ?? '').toUpperCase()) ? query.get('d')!.toUpperCase() : null
const android = /Android/i.test(navigator.userAgent)
// iPadOS presents itself as a Mac; its touch screen gives it away.
const iphone = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
type Device = 'android' | 'iphone' | 'computer'
const device: Device = android ? 'android' : iphone ? 'iphone' : 'computer'
const PORTAL_URL = 'https://www.crazygames.com/game/letter-minute'

/** The portal's game; with a challenge or an inviter to carry, in the form of its own invitation link (`czy_invite_params`). */
function portalHref(params: string | null): string {
  return params ? `${PORTAL_URL}?czy_invite=true&czy_invite_params=${encodeURIComponent(params)}` : PORTAL_URL
}

const storeUrl = ref ? `${STORE_URL}&referrer=${encodeURIComponent(`ref=${ref}`)}` : STORE_URL

// The home poster's first row, its menu tile given back its quarter disc: the
// same shapes as src/ui/paths.tsx, drawn without React.
const POSTER: readonly [shape: string, tint: string, ground: string, motion: string][] = [
  ['<path d="M0 0H100A100 100 0 0 1 0 100Z"/>', 'yellow', 'blue', 'turn'],
  ['<circle cx="50" cy="50" r="50"/>', 'red', 'paper', 'pulse'],
  ['<rect width="100" height="20"/><rect y="40" width="100" height="20"/><rect y="80" width="100" height="20"/>', 'ink', 'pink', ''],
  ['<path d="M0 100V50A50 50 0 0 1 100 50V100Z"/>', 'green', 'yellow', 'turn'],
  ['<path d="M50 0L100 100H0Z"/>', 'blue', 'paper', 'turn'],
]
const poster = POSTER.map(
  ([shape, tint, ground, motion], index) =>
    `<span class="tile" style="background:var(--${ground});--i:${index}"><span class="motion${motion ? ` motion-${motion}` : ''}"><svg viewBox="0 0 100 100" fill="currentColor" style="color:var(--${tint})">${shape}</svg></span></span>`,
).join('')

// Steps already taken, kept on this browser: each opens in a tab of its own
// so this page stays underneath, and the next step is the one to press when
// the invitee comes back — from a mail app, going back leaves the page.
const DONE_KEY = 'invite-steps'
function loadDone(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}
function markDone(id: string) {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify([...loadDone(), id]))
  } catch {
    // A step shown again costs a tap.
  }
}

const STEPS = [{ id: 'install', href: storeUrl, label: t.install } as const]

function androidSteps(): string {
  const done = loadDone()
  const next = STEPS.find((step) => !done.has(step.id))?.id
  return `<section class="steps">
      <p class="label">${escapeHtml(t.android)}</p>
      ${STEPS.map(
        (step) =>
          `<a class="btn${step.id === next ? ' btn--main' : ''}${done.has(step.id) ? ' btn--done' : ''}" href="${step.href}" target="_blank" rel="noopener" data-step="${step.id}">${escapeHtml(step.label)}</a>${
            step.id === next ? `<p class="hint">${escapeHtml(t.hints[step.id])}</p>` : ''
          }`,
      ).join('')}
    </section>`
}

/**
 * Android tries the app, and falls back to the store, its referrer carrying the
 * code into the first launch; from another device, the store page itself.
 */
function androidHref(code: string): string {
  const store = `${STORE_URL}&referrer=${encodeURIComponent(`defi=${code}`)}`
  return android
    ? `intent://defi/${code}#Intent;scheme=lettreminute;package=fr.lettreminute.app;S.browser_fallback_url=${encodeURIComponent(store)};end`
    : store
}

// Each device's mark, drawn flat in the page's ink: Android's robot, an apple, a screen.
const DEVICE_MARKS: Record<Device, string> = {
  android:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 6.3 5.8 3.9a.4.4 0 0 1 .7-.4l1.4 2.4A9 9 0 0 1 12 5c1.5 0 2.9.3 4.1.9l1.4-2.4a.4.4 0 0 1 .7.4l-1.4 2.4A7.6 7.6 0 0 1 20.5 12h-17a7.6 7.6 0 0 1 3.7-5.7ZM8.5 9.2a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm7 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM3.5 13h17v7a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 20Z"/></svg>',
  iphone:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.6 2.5c.1 1.2-.4 2.4-1.1 3.2-.8.9-1.9 1.5-3 1.4-.1-1.2.4-2.4 1.1-3.1.8-.9 2-1.5 3-1.5Zm3.6 15c-.5 1.1-.8 1.6-1.4 2.6-.9 1.4-2.2 3.1-3.8 3.1-1.4 0-1.8-.9-3.7-.9s-2.3.9-3.7.9c-1.6 0-2.8-1.6-3.7-3C.4 16.3.1 11.6 1.7 9.1c1.1-1.8 2.9-2.8 4.6-2.8s2.8.9 4.3.9c1.4 0 2.2-.9 4.3-.9 1.5 0 3.1.8 4.2 2.2-3.7 2-3.1 7.3.1 9Z"/></svg>',
  computer:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7v2h3v2H7v-2h3v-2H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm1 2v9h16V6Z"/></svg>',
}

/** The way in on each device; without a challenge, the store's page and the portal's. */
const deviceHref = (code: string | null, on: Device) =>
  on === 'android' ? (code ? androidHref(code) : storeUrl) : portalHref(code && `defi=${code}`)

/**
 * The way into a challenge, or into the game from the site's front page: one big « Jouer » on the device the visitor holds,
 * its mark beside it, and the two other devices below it, smaller.
 */
function playChoices(code: string | null): string {
  const carried = code ? ` data-challenge="${code}"` : ''
  const others = (['android', 'iphone', 'computer'] as const).filter((on) => on !== device)
  return `<section class="play">
    <a class="btn btn--main btn--play" href="${deviceHref(code, device)}"${carried}>
      <span class="device-mark">${DEVICE_MARKS[device]}</span>${escapeHtml(t.play)}
    </a>
    <div class="play-others">${others
      .map(
        (on) =>
          `<a class="btn btn--small" href="${deviceHref(code, on)}"${carried}><span class="device-mark">${DEVICE_MARKS[on]}</span>${escapeHtml(t.devices[on])}</a>`,
      )
      .join('')}</div>
  </section>`
}

interface Preview {
  owner_name?: string
  owner_score?: number | null
  best_score?: number | null
  played?: number
  players?: number
  capacity?: number
  finished?: boolean
}

/** Who challenges, and how high: read under the public key, as anyone may (`challenge_preview`). */
async function readPublic<T>(name: string, code: string): Promise<T | null> {
  const url: string | undefined = import.meta.env.VITE_SUPABASE_URL
  const key: string | undefined = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return null
  try {
    const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_code: code }),
    })
    return response.ok ? ((await response.json()) as T | null) : null
  } catch {
    return null
  }
}

const fetchPreview = (code: string) => readPublic<Preview>('challenge_preview', code)

interface Board {
  played: number
  players: { rank: number; name: string | null; score: number }[]
}

/** The standings as they stand, settled as in the game, no word given away (`challenge_board`, 0135). */
const fetchBoard = (code: string) => readPublic<Board>('challenge_board', code)

// The podium alone: the game has the full standings, the page only shows who leads.
const BOARD_ROWS = 3

function boardHtml(board: Board | null): string {
  if (!board || board.players.length === 0) return ''
  const rows = board.players.slice(0, BOARD_ROWS)
  return `<section class="board">
    <p class="label">${escapeHtml(t.challenge.board)}</p>
    <ol>${rows
      .map(
        (row) =>
          `<li${row.rank === 1 ? ' class="board-lead"' : ''}><span class="board-rank">${row.rank}</span><span class="board-name">${escapeHtml((row.name ?? t.challenge.anonymous).slice(0, 24))}</span><span class="board-score">${row.score}</span></li>`,
      )
      .join('')}</ol>
    ${board.played > rows.length ? `<p class="hint">${escapeHtml(t.challenge.more(board.played - rows.length))}</p>` : ''}
  </section>`
}

/** The score to beat climbs into place, as in the game; at once where motion is reduced. */
function countUp(line: Element | null, points: number | null): void {
  if (!line || points === null || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const start = performance.now()
  const step = (now: number) => {
    const progress = Math.min(1, (now - start) / 900)
    line.textContent = t.challenge.score(Math.round(points * (1 - (1 - progress) ** 3)))
    if (progress < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

function challengePage(code: string, preview: Preview | null, board: Board | null = null): string {
  const owner = (preview?.owner_name ?? '').trim().slice(0, 24)
  const named = owner && owner !== 'Anonyme'
  const points = preview?.owner_score ?? preview?.best_score ?? null
  const full = !preview?.finished && (preview?.players ?? 0) >= (preview?.capacity ?? Infinity)
  const closed = preview?.finished ? t.challenge.finished : full ? t.challenge.full : null
  // The way in, on the first screen, above the standings.
  const buttons = playChoices(code)
  return `
  <div class="poster" aria-hidden="true">${poster}</div>
  <header class="head">
    <p class="brand">${escapeHtml(t.appName)}</p>
    <h1>${named ? `${escapeHtml(t.challenge.lead[0])}<span>${escapeHtml(owner)}</span>${escapeHtml(t.challenge.lead[1])}` : escapeHtml(t.challenge.leadAnonymous)}</h1>
    ${closed ? `<p class="challenge-closed">${escapeHtml(closed)}</p>` : points !== null ? `<p class="challenge-score">${escapeHtml(t.challenge.score(points))}</p>` : ''}
  </header>
  ${buttons}
  ${demoHtml()}
  ${boardHtml(board)}
`
}

/**
 * A run playing itself, so that a stranger sees the game before choosing:
 * a letter, a category, a word typed and paid, the next one. The markup is
 * the run's last state, which is what reduced motion keeps.
 */
function demoHtml(): string {
  const [letter, category] = t.demo.rounds[0]!
  return `<section class="demo" aria-label="${escapeHtml(t.demo.caption)}">
    <p class="label">${escapeHtml(t.demo.caption)}</p>
    <div class="demo-card" aria-hidden="true">
      <div class="demo-top">
        <span class="demo-letter">${escapeHtml(letter)}</span>
        <span class="demo-category">${escapeHtml(category)}</span>
        <span class="demo-clock">1:00</span>
      </div>
      <span class="demo-bar"><span></span></span>
      <span class="demo-field"><span class="demo-typed"></span><span class="demo-caret"></span></span>
      <ul class="demo-found"></ul>
      <p class="demo-score"><small>${escapeHtml(t.demo.score)}</small><b>0</b></p>
    </div>
  </section>`
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** Plays the demo in a loop while it is on screen; at once to its end where motion is reduced. */
function playDemo(root: ParentNode): void {
  const card = root.querySelector<HTMLElement>('.demo-card')
  if (!card) return
  const letter = card.querySelector('.demo-letter')!
  const category = card.querySelector('.demo-category')!
  const clock = card.querySelector('.demo-clock')!
  const bar = card.querySelector<HTMLElement>('.demo-bar span')!
  const typed = card.querySelector('.demo-typed')!
  const field = card.querySelector('.demo-field')!
  const found = card.querySelector('.demo-found')!
  const score = card.querySelector('.demo-score b')!
  const chip = (word: string, points: number) => {
    const item = document.createElement('li')
    item.innerHTML = `${escapeHtml(word)}<b>+${points}</b>`
    found.append(item)
  }
  const rounds = t.demo.rounds
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const [lastLetter, lastCategory] = rounds[rounds.length - 1]!
    letter.textContent = lastLetter
    category.textContent = lastCategory
    clock.textContent = '0:21'
    for (const [, , word, points] of rounds) chip(word, points)
    score.textContent = String(rounds.reduce((sum, round) => sum + round[3], 0))
    card.classList.add('demo-card--still')
    return
  }
  // One loop of the demo stands for one minute of a run: the clock runs down as it plays.
  const LOOP = 9600
  let started = performance.now()
  const tick = () => {
    if (!card.isConnected) return
    const spent = Math.min(1, (performance.now() - started) / LOOP)
    const left = 60 - Math.floor(spent * 40)
    clock.textContent = left === 60 ? '1:00' : `0:${String(left).padStart(2, '0')}`
    bar.style.transform = `scaleX(${left / 60})`
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  void (async () => {
    while (card.isConnected) {
      started = performance.now()
      found.innerHTML = ''
      score.textContent = '0'
      let total = 0
      for (const [nextLetter, nextCategory, word, points] of rounds) {
        letter.textContent = nextLetter
        category.textContent = nextCategory
        letter.classList.remove('demo-flip')
        void (letter as HTMLElement).offsetWidth
        letter.classList.add('demo-flip')
        typed.textContent = ''
        await wait(520)
        for (const char of word) {
          typed.textContent += char
          await wait(115)
        }
        await wait(260)
        field.classList.add('demo-field--ok')
        chip(word, points)
        total += points
        score.textContent = String(total)
        await wait(560)
        field.classList.remove('demo-field--ok')
      }
      await wait(Math.max(400, LOOP - (performance.now() - started)))
    }
  })()
}

document.documentElement.lang = lang
if (challengeCode) {
  const page = document.getElementById('invite')!
  page.innerHTML = challengePage(challengeCode, null)
  playDemo(page)
  void fetchPreview(challengeCode).then(async (preview) => {
    if (!preview) return
    page.innerHTML = challengePage(challengeCode, preview, await fetchBoard(challengeCode))
    playDemo(page)
    countUp(page.querySelector('.challenge-score'), preview.owner_score ?? preview.best_score ?? null)
  })
  // The code on the clipboard too: an install that went round the store's link still finds it.
  page.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-challenge]')
    if (!link || !navigator.clipboard) return
    void navigator.clipboard.writeText(t.challenge.clip(`LM-D-${challengeCode}`)).catch(() => {})
  })
} else if (!inviter && !ref) {
  // Nobody invites: the front page of minute.fongue.net (scripts/site-layout.ts).
  const page = document.getElementById('invite')!
  document.title = t.appName
  page.innerHTML = `
    <div class="poster" aria-hidden="true">${poster}</div>
    <header class="head">
      <p class="brand">${escapeHtml(t.appName)}</p>
      <h1>${escapeHtml(t.leadAnonymous)}</h1>
    </header>
    ${playChoices(null)}
    ${demoHtml()}
  `
  playDemo(page)
} else {
  document.title = inviter ? `${inviter}${t.lead[1].replace(/\.$/, '')} · ${t.appName}` : t.appName
  document.getElementById('invite')!.innerHTML = `
    <div class="poster" aria-hidden="true">${poster}</div>
    <header class="head">
      <p class="brand">${escapeHtml(t.appName)}</p>
      <h1>${inviter ? `${escapeHtml(t.lead[0])}<span>${escapeHtml(inviter)}</span>${escapeHtml(t.lead[1])}` : escapeHtml(t.leadAnonymous)}</h1>
    </header>
    <div class="way">
      <div id="steps">${androidSteps()}</div>
      <p class="other">${escapeHtml(t.iphone[0])}<a href="${portalHref(ref && `ref=${ref}`)}">${escapeHtml(t.iphone[1])}</a></p>
    </div>
    ${demoHtml()}
  `
  playDemo(document.getElementById('invite')!)

  const refreshSteps = () => (document.getElementById('steps')!.innerHTML = androidSteps())
  window.addEventListener('pageshow', refreshSteps)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refreshSteps())

  // Every way off the page leaves the code on the clipboard as well: the app
  // reads it at its first launch, whatever route its install took.
  document.getElementById('invite')!.addEventListener('click', (event) => {
    const link = (event.target as Element).closest('a')
    if (!link) return
    if (link.dataset.step) {
      markDone(link.dataset.step)
      // Marked now, drawn once the new tab has taken over: this page is what
      // the invitee comes back to.
      setTimeout(refreshSteps, 500)
    }
    if (!ref || !navigator.clipboard) return
    const text = t.clip(inviter, `LM-${ref}`)
    if (link.target === '_blank') {
      void navigator.clipboard.writeText(text).catch(() => {})
      return
    }
    event.preventDefault()
    const go = () => (window.location.href = link.href)
    navigator.clipboard.writeText(text).then(go, go)
  })
}
