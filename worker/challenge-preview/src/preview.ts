/**
 * What a chat app's crawler reads behind a challenge's link: an Open Graph
 * page whose title invites to play with the one who shared it, « Viens jouer
 * à Lettre Minute avec Jérémy », under the game's own picture. Nothing is
 * asked of the game's server: the name and the language ride in the link
 * (`?de=…&l=…`, challengeUrl in src/state/challengeLink.ts), so a link sent to
 * a thousand chats costs Supabase nothing. A person never sees this page: they
 * go on to the invitation page (`invite.html?d=…`), which sends each device
 * its own way. Pure, so that the main suite tests it without the Worker.
 */

export interface PageText {
  /** The game's name in this language. */
  appName: string
  invite(appName: string, from: string): string
  inviteAlone(appName: string): string
  description: string
}

// The game's own names (src/i18n/*.ts, appName); CrazyGames calls it Letter Minute everywhere.
export const TEXTS: Record<string, PageText> = {
  fr: {
    appName: 'Lettre Minute',
    invite: (app, from) => `Viens jouer à ${app} avec ${from}`,
    inviteAlone: (app) => `Viens jouer à ${app}`,
    description: 'Une lettre, une catégorie, une minute. Relève le défi et vois qui finit premier.',
  },
  en: {
    appName: 'Letter Minute',
    invite: (app, from) => `Come play ${app} with ${from}`,
    inviteAlone: (app) => `Come play ${app}`,
    description: 'One letter, one category, one minute. Take up the challenge and see who comes out on top.',
  },
  de: {
    appName: 'Letter Minute',
    invite: (app, from) => `Spiel ${app} mit ${from}`,
    inviteAlone: (app) => `Spiel ${app}`,
    description: 'Ein Buchstabe, eine Kategorie, eine Minute. Nimm die Herausforderung an und sieh, wer gewinnt.',
  },
  es: {
    appName: 'Letra Minuto',
    invite: (app, from) => `Ven a jugar a ${app} con ${from}`,
    inviteAlone: (app) => `Ven a jugar a ${app}`,
    description: 'Una letra, una categoría, un minuto. Acepta el reto y mira quién queda primero.',
  },
  it: {
    appName: 'Lettera Minuto',
    invite: (app, from) => `Vieni a giocare a ${app} con ${from}`,
    inviteAlone: (app) => `Vieni a giocare a ${app}`,
    description: 'Una lettera, una categoria, un minuto. Accetta la sfida e scopri chi arriva primo.',
  },
  nl: {
    appName: 'Letter Minuut',
    invite: (app, from) => `Kom ${app} spelen met ${from}`,
    inviteAlone: (app) => `Kom ${app} spelen`,
    description: 'Eén letter, één categorie, één minuut. Ga de uitdaging aan en zie wie er wint.',
  },
  pt: {
    appName: 'Letra Minuto',
    invite: (app, from) => `Vem jogar ${app} com ${from}`,
    inviteAlone: (app) => `Vem jogar ${app}`,
    description: 'Uma letra, uma categoria, um minuto. Aceite o desafio e veja quem fica em primeiro.',
  },
}

const CODE = /^[A-HJ-NP-Z2-9]{6}$/

/** The code a link carries: `/defi/CODE`, `/d/CODE`, `/CODE`, `?d=` or `?defi=`. */
export function routeOf(url: URL): { code: string } | null {
  const path = /^\/(?:(?:defi|d)\/)?([A-Za-z0-9]{6})\/?$/.exec(url.pathname)
  const raw = path?.[1] ?? url.searchParams.get('d') ?? url.searchParams.get('defi') ?? ''
  const code = raw.trim().toUpperCase()
  return CODE.test(code) ? { code } : null
}

// The link-preview robots of the chat apps a challenge is sent through; iMessage
// borrows Facebook's and Twitter's names. Anything else is a person.
const CRAWLERS =
  /facebookexternalhit|facebookcatalog|meta-externalagent|WhatsApp|Discordbot|Twitterbot|Slackbot|TelegramBot|LinkedInBot|SkypeUriPreview|redditbot|Pinterest|vkShare|Viber|Line\/|KakaoTalk|Snapchat|Embedly|Iframely|Google-InspectionTool|Googlebot|bingbot|Applebot|DuckDuckBot|Mastodon|Bluesky/i

export function isCrawler(userAgent: string | null): boolean {
  return Boolean(userAgent && CRAWLERS.test(userAgent))
}

export function textOf(lang: string | null | undefined): PageText {
  return TEXTS[lang ?? ''] ?? TEXTS.en!
}

/** The sharer's name as the link gives it, trimmed as the game trims it (sharerName); null without one. */
export function fromOf(url: URL): string | null {
  const from = (url.searchParams.get('de') ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24).trim()
  return from && from !== 'Anonyme' ? from : null
}

export function langOf(url: URL): string {
  const lang = url.searchParams.get('l') ?? ''
  return TEXTS[lang] ? lang : 'en'
}

export function titleOf(url: URL): string {
  const t = textOf(langOf(url))
  const from = fromOf(url)
  return from ? t.invite(t.appName, from) : t.inviteAlone(t.appName)
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** The picture under the title, in the challenge's language (public/invite/, npm run render:invite-card). */
export function cardPath(lang: string): string {
  return `invite/card-${TEXTS[lang] ? lang : 'en'}.png`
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
