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
  category: string
  /** Around the letter, set in red: the game's own way of asking. */
  find: readonly [string, string]
  android: string
  install: string
  /**
  * Under the step to take next, since it leaves for a page of Google's own:
  * what to do there, and to come back to this tab.
   */
   hints: { install: string }
  /** A quiet line under the steps: the game on the portal, for everyone not on Android. */
  iphone: readonly [string, string]
  /** The button to the portal's game, beside Android's: never called the web version. */
  other: string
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
  }
}

const TEXTS: Record<string, PageText> = {
  fr: {
    appName: 'Lettre Minute',
    lead: ['', ' t’invite à jouer.'],
    leadAnonymous: 'Viens jouer à Lettre Minute.',
    category: 'Couleurs',
    find: ['Trouve une couleur en ', ''],
    android: 'Sur Android',
    install: 'Installer le jeu',
    hints: {
      install: 'Installe le jeu depuis le Play Store, puis ouvre-le.',
    },
    iphone: ['Tu as un iPhone ? ', 'Clique ici'],
    other: 'Sur iPhone ou ordinateur',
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
    },
  },
  en: {
    appName: 'Letter Minute',
    lead: ['', ' invites you to play.'],
    leadAnonymous: 'Come play Letter Minute.',
    category: 'Colours',
    find: ['Find a colour starting with ', ''],
    android: 'On Android',
    install: 'Install the game',
    hints: {
      install: 'Install the game from the Play Store, then open it.',
    },
    iphone: ['Got an iPhone? ', 'Tap here'],
    other: 'On iPhone or computer',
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
    },
  },
  de: {
    appName: 'Letter Minute',
    lead: ['', ' lädt dich zum Spielen ein.'],
    leadAnonymous: 'Spiel Letter Minute.',
    category: 'Farben',
    find: ['Finde eine Farbe mit ', ''],
    android: 'Auf Android',
    install: 'Spiel installieren',
    hints: {
      install: 'Installiere das Spiel aus dem Play Store und öffne es.',
    },
    iphone: ['Du hast ein iPhone? ', 'Hier tippen'],
    other: 'Auf iPhone oder Computer',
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
    },
  },
  es: {
    appName: 'Letra Minuto',
    lead: ['', ' te invita a jugar.'],
    leadAnonymous: 'Ven a jugar a Letra Minuto.',
    category: 'Colores',
    find: ['Encuentra un color con ', ''],
    android: 'En Android',
    install: 'Instalar el juego',
    hints: {
      install: 'Instala el juego desde Play Store y ábrelo.',
    },
    iphone: ['¿Tienes un iPhone? ', 'Pulsa aquí'],
    other: 'En iPhone u ordenador',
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
    },
  },
  it: {
    appName: 'Lettera Minuto',
    lead: ['', ' ti invita a giocare.'],
    leadAnonymous: 'Vieni a giocare a Lettera Minuto.',
    category: 'Colori',
    find: ['Trova un colore con la ', ''],
    android: 'Su Android',
    install: 'Installa il gioco',
    hints: {
      install: 'Installa il gioco dal Play Store, poi aprilo.',
    },
    iphone: ['Hai un iPhone? ', 'Tocca qui'],
    other: 'Su iPhone o computer',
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
    },
  },
  nl: {
    appName: 'Letter Minuut',
    lead: ['', ' nodigt je uit om te spelen.'],
    leadAnonymous: 'Kom Letter Minuut spelen.',
    category: 'Kleuren',
    find: ['Vind een kleur met een ', ''],
    android: 'Op Android',
    install: 'Spel installeren',
    hints: {
      install: 'Installeer het spel via de Play Store en open het.',
    },
    iphone: ['Heb je een iPhone? ', 'Tik hier'],
    other: 'Op iPhone of computer',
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
    },
  },
  pt: {
    appName: 'Letra Minuto',
    lead: ['', ' convida você para jogar.'],
    leadAnonymous: 'Venha jogar Letra Minuto.',
    category: 'Cores',
    find: ['Encontra uma cor com ', ''],
    android: 'No Android',
    install: 'Instalar o jogo',
    hints: {
      install: 'Instale o jogo pela Play Store e abra.',
    },
    iphone: ['Tem um iPhone? ', 'Toque aqui'],
    other: 'No iPhone ou computador',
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
    },
  },
}

const STORE_URL = 'https://play.google.com/store/apps/details?id=fr.lettreminute.app'

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const lang = navigator.languages.map((tag) => tag.slice(0, 2)).find((tag) => tag in TEXTS) ?? 'fr'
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
const PORTAL_URL = 'https://www.crazygames.com/game/letter-minute'

/** The portal's game; with a code, in the form of its own invitation link (`czy_invite_params`). */
function portalHref(code: string | null): string {
  return code ? `${PORTAL_URL}?czy_invite=true&czy_invite_params=${encodeURIComponent(`defi=${code}`)}` : PORTAL_URL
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

// The visitor's own device first, as the main button.
const androidButton = (code: string, main: boolean) =>
  `<a class="btn${main ? ' btn--main' : ''}" href="${androidHref(code)}" data-challenge="${code}">${escapeHtml(t.android)}</a>`
const portalButton = (code: string, main: boolean) =>
  `<a class="btn${main ? ' btn--main' : ''}" href="${portalHref(code)}" data-challenge="${code}">${escapeHtml(t.other)}</a>`

interface Preview {
  category_ids?: string[]
  owner_name?: string
  owner_score?: number | null
  best_score?: number | null
  played?: number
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

// Only the visitor's language is fetched, and only for a challenge's link.
const MESSAGES: Record<string, () => Promise<{ categories: Record<string, readonly [string, string]> }>> = {
  fr: () => import('./i18n/fr').then((module) => module.fr),
  en: () => import('./i18n/en').then((module) => module.en),
  de: () => import('./i18n/de').then((module) => module.de),
  es: () => import('./i18n/es').then((module) => module.es),
  it: () => import('./i18n/it').then((module) => module.it),
  nl: () => import('./i18n/nl').then((module) => module.nl),
  pt: () => import('./i18n/pt').then((module) => module.pt),
}

/** The challenge's categories as the game names them in the visitor's language; ids where it cannot. */
async function categoryLabels(ids: readonly string[]): Promise<string[]> {
  try {
    const messages = await MESSAGES[lang]!()
    return ids.map((id) => messages.categories[id]?.[0] ?? id)
  } catch {
    return [...ids]
  }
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

function challengePage(code: string, preview: Preview | null, categories: readonly string[] = [], board: Board | null = null): string {
  const owner = (preview?.owner_name ?? '').trim().slice(0, 24)
  const named = owner && owner !== 'Anonyme'
  const points = preview?.owner_score ?? preview?.best_score ?? null
  // The way in, on the first screen and again under the standings: whoever
  // read down to them has made up their mind.
  const buttons = (android ? [androidButton(code, true), portalButton(code, false)] : [portalButton(code, true), androidButton(code, false)]).join('')
  return `
  <div class="poster" aria-hidden="true">${poster}</div>
  <p class="brand">${escapeHtml(t.appName)}</p>
  <h1>${named ? `${escapeHtml(t.challenge.lead[0])}<span>${escapeHtml(owner)}</span>${escapeHtml(t.challenge.lead[1])}` : escapeHtml(t.challenge.leadAnonymous)}</h1>
  ${points !== null ? `<p class="challenge-score">${escapeHtml(t.challenge.score(points))}</p>` : ''}
  <section class="steps steps--single">${buttons}</section>
  ${categories.length > 0 ? `<p class="lineup">${categories.map((label) => `<span>${escapeHtml(label)}</span>`).join('')}</p>` : ''}
  ${boardHtml(board)}
  ${board && board.players.length > 0 ? `<section class="steps steps--single">${buttons}</section>` : ''}
`
}

document.documentElement.lang = lang
if (challengeCode) {
  const page = document.getElementById('invite')!
  page.innerHTML = challengePage(challengeCode, null)
  void fetchPreview(challengeCode).then(async (preview) => {
    if (!preview) return
    const [labels, board] = await Promise.all([categoryLabels(preview.category_ids ?? []), fetchBoard(challengeCode)])
    page.innerHTML = challengePage(challengeCode, preview, labels, board)
    countUp(page.querySelector('.challenge-score'), preview.owner_score ?? preview.best_score ?? null)
  })
  // The code on the clipboard too: an install that went round the store's link still finds it.
  page.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-challenge]')
    if (!link || !navigator.clipboard) return
    void navigator.clipboard.writeText(t.challenge.clip(`LM-D-${challengeCode}`)).catch(() => {})
  })
} else {
  document.title = inviter ? `${inviter}${t.lead[1].replace(/\.$/, '')} · ${t.appName}` : t.appName
  document.getElementById('invite')!.innerHTML = `
    <div class="poster" aria-hidden="true">${poster}</div>
    <p class="brand">${escapeHtml(t.appName)}</p>
    <h1>${inviter ? `${escapeHtml(t.lead[0])}<span>${escapeHtml(inviter)}</span>${escapeHtml(t.lead[1])}` : escapeHtml(t.leadAnonymous)}</h1>
    <div class="round" aria-hidden="true">
      <span class="letter">R</span>
      <span><small>${escapeHtml(t.category)}</small><b>${escapeHtml(t.find[0])}<em>R</em>${escapeHtml(t.find[1])}</b></span>
    </div>
    <div id="steps">${androidSteps()}</div>
    <p class="other">${escapeHtml(t.iphone[0])}<a href="${portalHref(null)}">${escapeHtml(t.iphone[1])}</a></p>
  `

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
