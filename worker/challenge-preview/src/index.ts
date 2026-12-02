import satori, { init as initSatori } from 'satori/standalone'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import yoga from 'satori/yoga.wasm'
import resvg from '@resvg/resvg-wasm/index_bg.wasm'
import latin500 from '../fonts/jost-latin-500-normal.woff'
import latin700 from '../fonts/jost-latin-700-normal.woff'
import ext500 from '../fonts/jost-latin-ext-500-normal.woff'
import ext700 from '../fonts/jost-latin-ext-700-normal.woff'
import NAMES from './names.json'
import { renderCard, type Font } from './card'
import {
  descriptionOf,
  formatPoints,
  inviteUrl,
  isCrawler,
  ogPage,
  ownerOf,
  pointsOf,
  routeOf,
  textOf,
  titleOf,
  type Preview,
} from './preview'

export interface Env {
  /** The game's Supabase project, as the app's VITE_SUPABASE_URL. */
  SUPABASE_URL: string
  /** Its public key: `challenge_preview` is granted to `anon`. */
  SUPABASE_ANON_KEY: string
  /** The invitation page people are sent on to. */
  INVITE_URL: string
}

// The game's names for its categories and itself, per language (names.json,
// kept to the game's i18n by names.test.ts): a challenge is played, and so
// previewed, in its creator's language.
const MESSAGES: Record<string, { appName: readonly [string, string]; categories: Record<string, string> }> =
  NAMES as never

const FONTS: Font[] = [
  { name: 'Jost', data: latin500, weight: 500, style: 'normal' },
  { name: 'Jost', data: latin700, weight: 700, style: 'normal' },
  { name: 'Jost Ext', data: ext500, weight: 500, style: 'normal' },
  { name: 'Jost Ext', data: ext700, weight: 700, style: 'normal' },
]

// Started once per isolate, on the first picture asked for.
let started: Promise<unknown> | null = null
function start(): Promise<unknown> {
  started ??= Promise.all([initSatori(yoga), initWasm(resvg)])
  return started
}

// Short: a score climbs and a crawler asks again; a few minutes stale costs nothing.
const PAGE_SECONDS = 300
const IMAGE_SECONDS = 3600

async function fetchPreview(env: Env, code: string): Promise<Preview | null> {
  try {
    const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/challenge_preview`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_code: code }),
    })
    return response.ok ? ((await response.json()) as Preview | null) : null
  } catch {
    return null
  }
}

function labelsOf(preview: Preview): string[] {
  const messages = MESSAGES[preview.lang ?? ''] ?? MESSAGES.fr!
  return (preview.category_ids ?? []).map((id) => messages.categories[id] ?? id)
}

async function page(env: Env, url: URL, code: string): Promise<Response> {
  const preview = await fetchPreview(env, code)
  const lang = MESSAGES[preview?.lang ?? ''] ? preview!.lang! : 'fr'
  const messages = MESSAGES[lang]!
  const appName = `${messages.appName[0]} ${messages.appName[1]}`
  const invite = inviteUrl(env.INVITE_URL, code)
  // A code that leads nowhere still gets the game's own card.
  const image = preview
    ? `${url.origin}/defi/${code}.png?v=${pointsOf(preview) ?? 0}-${preview.played ?? 0}`
    : new URL('invite-card.png', env.INVITE_URL).toString()
  const html = ogPage({
    title: preview ? titleOf(preview, appName) : appName,
    description: preview ? descriptionOf(preview, labelsOf(preview)) : textOf(lang).pitch,
    url: `${url.origin}/defi/${code}`,
    image,
    lang,
    appName,
    invite,
  })
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': `public, max-age=${PAGE_SECONDS}` },
  })
}

async function picture(env: Env, code: string): Promise<Response> {
  const preview = await fetchPreview(env, code)
  if (!preview) return new Response('Not found', { status: 404 })
  const lang = MESSAGES[preview.lang ?? ''] ? preview.lang! : 'fr'
  const t = textOf(lang)
  const points = pointsOf(preview)
  await start()
  const png = await renderCard(
    {
      appName: MESSAGES[lang]!.appName,
      lead: t.lead,
      owner: ownerOf(preview),
      leadAnonymous: t.leadAnonymous,
      points: points === null ? null : formatPoints(points, lang),
      pts: t.pts,
      inSeconds: t.inSeconds,
      categories: labelsOf(preview),
      footer: preview.finished ? t.finished : t.players(preview.played ?? 0),
    },
    FONTS,
    satori as never,
    Resvg as never,
  )
  return new Response(png, {
    headers: { 'content-type': 'image/png', 'cache-control': `public, max-age=${IMAGE_SECONDS}` },
  })
}

export default {
  async fetch(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const route = routeOf(url)
    if (!route) return Response.redirect(env.INVITE_URL.replace(/invite\.html$/, ''), 302)
    // A person goes straight on: the invitation page sends each device its own way.
    if (!route.image && !isCrawler(request.headers.get('user-agent'))) {
      return Response.redirect(inviteUrl(env.INVITE_URL, route.code), 302)
    }
    const cache = caches.default
    const key = new Request(url.toString(), { method: 'GET' })
    const kept = await cache.match(key)
    if (kept) return kept
    const response = route.image ? await picture(env, route.code) : await page(env, url, route.code)
    if (response.ok) context.waitUntil(cache.put(key, response.clone()))
    return response
  },
}
