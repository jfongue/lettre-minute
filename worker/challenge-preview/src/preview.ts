/**
 * What a chat app's crawler reads behind a challenge's link: an Open Graph
 * page per code, its title naming who challenges and the score to beat, its
 * picture drawn for that challenge (card.ts). A person never sees it: they go
 * on to the invitation page (`invite.html?d=…`), which sends each device its
 * own way. Pure, so that the main suite tests it without the Worker.
 */

/** `challenge_preview` (0131) as the public REST endpoint returns it; only what the preview reads. */
export interface Preview {
  code: string
  owner_name?: string | null
  lang?: string | null
  category_ids?: string[] | null
  owner_score?: number | null
  best_score?: number | null
  played?: number | null
  finished?: boolean | null
}

export interface PageText {
  /** « <owner> te défie » around the name. */
  lead: readonly [string, string]
  leadAnonymous: string
  /** The points to beat, already formatted, then « en 60 secondes ». */
  toBeat(points: string): string
  pts: string
  inSeconds: string
  players(count: number): string
  finished: string
  /** When the code leads to nothing: the game's own pitch. */
  pitch: string
}

// The invitation page's words (src/invite.ts), split for a title and a picture.
export const TEXTS: Record<string, PageText> = {
  fr: {
    lead: ['', ' te défie'],
    leadAnonymous: 'Un défi t’attend',
    toBeat: (points) => `${points} pts à battre`,
    pts: 'pts',
    inSeconds: 'à battre en 60 secondes',
    players: (count) => (count > 1 ? `${count} joueurs l’ont déjà relevé` : 'Sois le premier à le relever'),
    finished: 'Ce défi est terminé.',
    pitch: 'Une lettre, une catégorie, une minute.',
  },
  en: {
    lead: ['', ' challenges you'],
    leadAnonymous: 'A challenge awaits you',
    toBeat: (points) => `${points} pts to beat`,
    pts: 'pts',
    inSeconds: 'to beat in 60 seconds',
    players: (count) => (count > 1 ? `${count} players have taken it up` : 'Be the first to take it up'),
    finished: 'This challenge is over.',
    pitch: 'One letter, one category, one minute.',
  },
  de: {
    lead: ['', ' fordert dich heraus'],
    leadAnonymous: 'Eine Herausforderung wartet auf dich',
    toBeat: (points) => `${points} Pkt. zu schlagen`,
    pts: 'Pkt.',
    inSeconds: 'in 60 Sekunden zu schlagen',
    players: (count) => (count > 1 ? `${count} Spieler haben sie schon angenommen` : 'Nimm sie als Erster an'),
    finished: 'Diese Herausforderung ist vorbei.',
    pitch: 'Ein Buchstabe, eine Kategorie, eine Minute.',
  },
  es: {
    lead: ['', ' te reta'],
    leadAnonymous: 'Un reto te espera',
    toBeat: (points) => `${points} pts que superar`,
    pts: 'pts',
    inSeconds: 'que superar en 60 segundos',
    players: (count) => (count > 1 ? `${count} jugadores ya lo han aceptado` : 'Sé el primero en aceptarlo'),
    finished: 'Este reto ha terminado.',
    pitch: 'Una letra, una categoría, un minuto.',
  },
  it: {
    lead: ['', ' ti sfida'],
    leadAnonymous: 'Una sfida ti aspetta',
    toBeat: (points) => `${points} pt da battere`,
    pts: 'pt',
    inSeconds: 'da battere in 60 secondi',
    players: (count) => (count > 1 ? `${count} giocatori l’hanno già accettata` : 'Sii il primo ad accettarla'),
    finished: 'Questa sfida è finita.',
    pitch: 'Una lettera, una categoria, un minuto.',
  },
  nl: {
    lead: ['', ' daagt je uit'],
    leadAnonymous: 'Er wacht een uitdaging op je',
    toBeat: (points) => `${points} ptn te verslaan`,
    pts: 'ptn',
    inSeconds: 'te verslaan in 60 seconden',
    players: (count) => (count > 1 ? `${count} spelers gingen je al voor` : 'Wees de eerste'),
    finished: 'Deze uitdaging is voorbij.',
    pitch: 'Eén letter, één categorie, één minuut.',
  },
  pt: {
    lead: ['', ' desafia você'],
    leadAnonymous: 'Um desafio espera por você',
    toBeat: (points) => `${points} pts para bater`,
    pts: 'pts',
    inSeconds: 'para bater em 60 segundos',
    players: (count) => (count > 1 ? `${count} jogadores já aceitaram` : 'Seja o primeiro a aceitar'),
    finished: 'Este desafio terminou.',
    pitch: 'Uma letra, uma categoria, um minuto.',
  },
}

const CODE = /^[A-HJ-NP-Z2-9]{6}$/

/** The code a link carries: `/defi/CODE`, `/d/CODE`, `/CODE`, `?d=` or `?defi=`; `.png` marks the picture. */
export function routeOf(url: URL): { code: string; image: boolean } | null {
  const path = /^\/(?:(?:defi|d)\/)?([A-Za-z0-9]{6})(\.png)?\/?$/.exec(url.pathname)
  const raw = path?.[1] ?? url.searchParams.get('d') ?? url.searchParams.get('defi') ?? ''
  const code = raw.trim().toUpperCase()
  return CODE.test(code) ? { code, image: Boolean(path?.[2]) } : null
}

// The link-preview robots of the chat apps a challenge is sent through; iMessage
// borrows Facebook's and Twitter's names. Anything else is a person.
const CRAWLERS =
  /facebookexternalhit|facebookcatalog|meta-externalagent|WhatsApp|Discordbot|Twitterbot|Slackbot|TelegramBot|LinkedInBot|SkypeUriPreview|redditbot|Pinterest|vkShare|Viber|Line\/|KakaoTalk|Snapchat|Embedly|Iframely|Google-InspectionTool|Googlebot|bingbot|Applebot|DuckDuckBot|Mastodon|Bluesky/i

export function isCrawler(userAgent: string | null): boolean {
  return Boolean(userAgent && CRAWLERS.test(userAgent))
}

export function textOf(lang: string | null | undefined): PageText {
  return TEXTS[lang ?? ''] ?? TEXTS.fr!
}

/** The owner's name as the game would show it to a stranger; null for an anonymous one. */
export function ownerOf(preview: Preview): string | null {
  const owner = (preview.owner_name ?? '').trim().slice(0, 24)
  return owner && owner !== 'Anonyme' ? owner : null
}

/** As the invitation page: the owner's score, else the best one; null before anyone has played. */
export function pointsOf(preview: Preview): number | null {
  return preview.owner_score ?? preview.best_score ?? null
}

export function formatPoints(points: number, lang: string | null | undefined): string {
  try {
    return points.toLocaleString(lang ?? 'fr')
  } catch {
    return String(points)
  }
}

export function titleOf(preview: Preview, appName: string): string {
  const t = textOf(preview.lang)
  const owner = ownerOf(preview)
  const head = owner ? `${t.lead[0]}${owner}${t.lead[1]}` : t.leadAnonymous
  const points = pointsOf(preview)
  if (points === null) return `${head} · ${appName}`
  return `${head} · ${t.toBeat(formatPoints(points, preview.lang))}`
}

export function descriptionOf(preview: Preview, categories: readonly string[]): string {
  const t = textOf(preview.lang)
  if (preview.finished) return t.finished
  const lineup = categories.join(' · ')
  return lineup ? `${lineup} — ${t.players(preview.played ?? 0)}` : t.players(preview.played ?? 0)
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Where a person goes: the invitation page, which knows each device's way in. */
export function inviteUrl(base: string, code: string): string {
  return `${base}${base.includes('?') ? '&' : '?'}d=${code}`
}

export interface Page {
  title: string
  description: string
  /** The link itself, as the crawler should keep it. */
  url: string
  image: string
  lang: string
  appName: string
  /** Where the page's own link leads, for the odd crawler that shows the body. */
  invite: string
}

/** The page the crawler reads: tags only, and a link on for anything that renders it. */
export function ogPage(page: Page): string {
  const e = escapeHtml
  return `<!doctype html>
<html lang="${e(page.lang)}">
<head>
<meta charset="utf-8">
<title>${e(page.title)}</title>
<meta name="description" content="${e(page.description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${e(page.appName)}">
<meta property="og:title" content="${e(page.title)}">
<meta property="og:description" content="${e(page.description)}">
<meta property="og:url" content="${e(page.url)}">
<meta property="og:image" content="${e(page.image)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${e(page.title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${e(page.title)}">
<meta name="twitter:description" content="${e(page.description)}">
<meta name="twitter:image" content="${e(page.image)}">
</head>
<body><p><a href="${e(page.invite)}">${e(page.title)}</a></p></body>
</html>
`
}
