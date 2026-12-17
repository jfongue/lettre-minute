import { edgeSeconds, originUrl, siteLocation } from './site'

export interface Env {
  /** Where GitHub Pages serves the site without its custom domain. */
  ORIGIN: string
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
    const url = new URL(request.url)
    const response = await fetch(originUrl(env.ORIGIN, url), {
      method: request.method,
      headers: { accept: request.headers.get('accept') ?? '*/*', 'accept-encoding': request.headers.get('accept-encoding') ?? '' },
      redirect: 'manual',
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': edgeSeconds(200), '404': edgeSeconds(404), '300-399': 0, '500-599': 0 } },
    })
    const out = new Response(response.body, response)
    const location = siteLocation(env.ORIGIN, url, response.headers.get('location'))
    if (location) out.headers.set('location', location)
    return out
  },
} satisfies ExportedHandler<Env>
