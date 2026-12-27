/// <reference types="vitest/config" />
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import playgamaBridge from '@playgama/bridge/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin, type PluginOption } from 'vite'
import { configDefaults } from 'vitest/config'
import { INVITE_LANGS, invitePageIn } from './scripts/invite-pages.ts'

// The version the Play Store knows, shown under the options.
const appVersion = /versionName "([^"]+)"/.exec(readFileSync('android/app/build.gradle', 'utf8'))?.[1] ?? 'dev'

// The commit a bundle was built from, readable in the debug board and on the
// document (data-build): the portal serves the build it has reviewed, not the
// one just uploaded, and « ça ne va toujours pas » has to be answerable without
// opening the portal — the page itself says which commit it runs.
const buildStamp = (() => {
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  try {
    return `${git('rev-parse', '--short', 'HEAD')} · ${git('show', '-s', '--format=%cs', 'HEAD')}`
  } catch {
    return 'dev'
  }
})()

// `vite build --mode crazygames` (npm run crazygames:build): the portal's own
// page, relative paths, no public/ folder (privacy pages, invite art), and
// every outside service blanked whatever .env.local says but the server, for
// the leaderboards, and the privacy page it calls for — the game runs on the
// device, its progress kept by the portal's SDK (crazygames/README.md).
const CRAZYGAMES_BLANKS = [
  'VITE_ADMOB_INTERSTITIAL_ID',
  'VITE_PUSH_ENABLED',
  'VITE_GOOGLE_WEB_CLIENT_ID',
]

// `vite build --mode y8` (npm run y8:build): the CrazyGames page behind Y8's
// SDK (y8/README.md). Y8 refuses any link off its page, the privacy page's
// included, and the portal's leaderboard key is the portal's alone.
const Y8_BLANKS = [...CRAZYGAMES_BLANKS, 'VITE_PRIVACY_URL', 'VITE_CRAZYGAMES_LEADERBOARD_KEY']

// Playgama's review refuses links off its page too, but its signed-in players
// have an account: the build carries the policy itself, links undone.
const PLAYGAMA_PRIVACY = './confidentialite.html'

function privacyPages(): Plugin {
  return {
    name: 'lettre-minute-privacy-pages',
    generateBundle() {
      for (const fileName of readdirSync('public').filter((name) => /^confidentialite(\.\w\w)?\.html$/.test(name)))
        this.emitFile({ type: 'asset', fileName, source: readFileSync(`public/${fileName}`, 'utf8').replace(/<p[^>]*><a href="confidentialite.*<\/a><\/p>/, '').replace(/<a\b[^>]*>|<\/a>/g, '') })
    },
  }
}

// The web portals' builds: one page each, relative paths, no public/ folder.
const PORTAL_BLANKS: Record<string, string[]> = { crazygames: CRAZYGAMES_BLANKS, playgama: CRAZYGAMES_BLANKS, y8: Y8_BLANKS }
// Playgama's Bridge is carried by the build and loaded first: nothing to preload.
const PORTAL_SDKS: Record<string, string | null> = {
  playgama: null,
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
  y8: 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js',
}

// The phone's plugins that pull code into a browser bundle even though only
// the Android shell calls them (src/lib/native.ts guards every call by
// `native` or a blanked variable): on CrazyGames they are no-ops, and the
// social-login providers alone weighed 40 kB of the first download.
const PHONE_ONLY_PLUGINS = ['@capgo/capacitor-social-login', '@capgo/native-purchases', '@capacitor-community/admob']
const PHONE_STUB = '\0phone-plugin-stub'

function portalLoad(sdk: string | null): Plugin {
  return {
    name: 'lettre-minute-portal-load',
    enforce: 'pre',
    resolveId: (source) => (PHONE_ONLY_PLUGINS.includes(source) ? PHONE_STUB : null),
    load: (id) =>
      id === PHONE_STUB
        ? `const plugin = new Proxy({}, { get: () => () => Promise.reject(new Error('phone only')) })
const names = new Proxy({}, { get: (_, key) => String(key) })
export { plugin as SocialLogin, plugin as NativePurchases, plugin as AdMob }
export { names as PURCHASE_TYPE, names as AdmobConsentStatus, names as InterstitialAdPluginEvents, names as RewardAdPluginEvents }`
        : null,
    // The SDK is asked for with the bundle, not once the bundle has run: the
    // portal's player waits on the slowest of them.
    transformIndexHtml: {
      order: 'post',
      handler: () => (sdk ? [{ tag: 'link', attrs: { rel: 'preload', as: 'script', href: sdk }, injectTo: 'head' as const }] : []),
    },
  }
}

// The main font is asked for with the bundle too: found only once the CSS is
// parsed, it arrived after the first paint and the home title swapped and reflowed.
function fontPreload(): Plugin {
  return {
    name: 'lettre-minute-font-preload',
    transformIndexHtml: {
      order: 'post',
      handler: (_html, context) => {
        const font = Object.keys(context.bundle ?? {}).find((name) => /jost-latin-wght-normal-.*\.woff2$/.test(name))
        return font ? [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: `./${font}` }, injectTo: 'head' as const }] : []
      },
    },
  }
}

// invite.html once more per language (invite.en.html…): a chat app's crawler
// runs no script, so a challenge's link picks the page whose tags are in its language.
function invitePages(): Plugin {
  return {
    name: 'lettre-minute-invite-pages',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['invite.html']
        if (page?.type !== 'asset') return
        for (const lang of INVITE_LANGS)
          this.emitFile({ type: 'asset', fileName: `invite.${lang}.html`, source: invitePageIn(String(page.source), lang) })
      },
    },
  }
}

// `vite build --mode playgama` (npm run playgama:build): the CrazyGames page
// behind Playgama's Bridge, which the build carries and loads first, as
// Playgama requires (playgama/README.md). Same blanks as CrazyGames.
function plugins(mode: string): PluginOption[] {
  if (mode === 'playgama') return [portalLoad(null), fontPreload(), playgamaBridge({ mode: 'local' }), privacyPages(), react()]
  if (mode in PORTAL_BLANKS) return [portalLoad(PORTAL_SDKS[mode] ?? null), fontPreload(), react()]
  return [fontPreload(), invitePages(), react()]
}

// Since 18 December 2026 the game's database lives on db.fongue.net
// (docs/self-hosting.md): a build carrying the hosted project's address has a
// new player's first launch write where nobody reads any more, and a build on
// any other address without the session's project signs every player out
// (src/lib/supabase.ts). Neither ever leaves the machine.
const HOSTED_PROJECT = 'zyasesfwzcglvijglffq'

function checkServer(mode: string): void {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  const url = env.VITE_SUPABASE_URL
  if (!url) return
  if (new URL(url).hostname === `${HOSTED_PROJECT}.supabase.co`)
    throw new Error(`VITE_SUPABASE_URL vise encore le projet hébergé : https://db.fongue.net dans .env.local.`)
  if (env.VITE_SUPABASE_SESSION_REF !== HOSTED_PROJECT)
    throw new Error(`VITE_SUPABASE_SESSION_REF=${HOSTED_PROJECT} manque à .env.local : sans elle, chaque joueur serait déconnecté.`)
}

export default defineConfig(({ mode, command }) => ({
  ...(command === 'build' ? (checkServer(mode), {}) : {}),
  plugins: plugins(mode),
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
    'import.meta.env.VITE_BUILD': JSON.stringify(buildStamp),
    // The host the build is for (src/platform/index.ts), a literal the
    // minifier folds: the other hosts' code never reaches the bundle.
    'import.meta.env.VITE_PLATFORM': JSON.stringify(mode in PORTAL_BLANKS ? mode : 'app'),
    ...(mode in PORTAL_BLANKS ? Object.fromEntries(PORTAL_BLANKS[mode].map((name) => [`import.meta.env.${name}`, '""'])) : {}),
    ...(mode === 'playgama' ? { 'import.meta.env.VITE_PRIVACY_URL': JSON.stringify(PLAYGAMA_PRIVACY) } : {}),
  },
  // Vite does not read PORT on its own; honouring it lets a harness or a second
  // checkout run the dev server on a port it picked.
  // 5199 plutôt que 5173 : le port par défaut de Vite est déjà celui d'un autre
  // projet du même poste, et les deux serveurs doivent pouvoir tourner ensemble.
  server: { port: Number(process.env.PORT) || 5199 },
  // The dictionaries are data chunks, loaded only when a category is played:
  // a 600 kB "animaux" chunk is the point, not an accident of bundling.
  // google.html is where the browser's Google popup lands (`googleIdToken`),
  // invite.html the page a shared invitation opens (src/invite.ts).
  build:
    mode in PORTAL_BLANKS
      ? { chunkSizeWarningLimit: 1000, outDir: `dist-${mode}`, rollupOptions: { input: [`${mode}.html`] } }
      : { chunkSizeWarningLimit: 1000, rollupOptions: { input: ['index.html', 'google.html', 'invite.html', 'duel.html'] } },
  // Playgama reads its Bridge config next to the page: playgama/public/ holds it.
  ...(mode in PORTAL_BLANKS ? { base: './', publicDir: mode === 'playgama' ? 'playgama/public' : (false as const) } : {}),
  // Agent worktrees and scratch checkouts live inside the repo: without this,
  // `vitest run` also runs their copies of the suite (267 of 307 test files).
  test: { setupFiles: ['src/i18n/test-setup.ts'], exclude: [...configDefaults.exclude, '.claude/**', '.cache/**'] },
}))
