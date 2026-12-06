// Films every clip the game's videos need, in one go:
//   capture/                 portal build, English, 9:16 — cut by render.mjs into
//                            the CrazyGames videos (crazygames/assets/video-*.mp4)
//   capture-landscape/       portal build, English, 16:9 — Y8's gameplay video
//   capture-app-fr/          app build (« Lettre Minute »), French, 9:16 — Reels, Shorts, TikTok
//   capture-app-fr-landscape/ app build, French, 16:9 — the Play listing's promo video
//
//   npm run film [-- --skip-build] [-- --no-render]
//
// The app's build is made without a server (`VITE_SUPABASE_*` emptied, which
// Vite lets the shell's environment do over .env.local): a filmed run is never
// pushed, never counted by the crowd, and deals the same from its seed.
import { execFileSync, spawn } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../..')
const APP_DIST = '.cache/dist-film'
const skipBuild = process.argv.includes('--skip-build')
const render = !process.argv.includes('--no-render')
const run = (command, args, env = {}) =>
  execFileSync(command, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } })
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

if (!skipBuild) {
  run('npm', ['run', 'crazygames:build'])
  run('npx', ['vite', 'build', '--outDir', APP_DIST, '--emptyOutDir'], { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' })
}
run('npm', ['--prefix', 'crazygames/video', 'install', '--no-audit', '--no-fund'])

const servers = [
  spawn('node', ['crazygames/harness.mjs'], { cwd: ROOT, env: { ...process.env, PORT: '5747' }, stdio: 'ignore' }),
  spawn('node', ['crazygames/harness.mjs'], { cwd: ROOT, env: { ...process.env, PORT: '5748', DIST: APP_DIST }, stdio: 'ignore' }),
]
try {
  await sleep(1500)
  const takes = [
    ['http://localhost:5747'],
    ['http://localhost:5747', '--landscape'],
    ['http://localhost:5748', '--app', '--lang=fr'],
    ['http://localhost:5748', '--app', '--lang=fr', '--landscape'],
  ]
  for (const take of takes) {
    console.log(`\n▶ ${take.join(' ')}`)
    // A Chrome left on the capture's profile (a take killed half-way) keeps
    // its port: the next take would drive it and record no frame. One retry.
    for (let attempt = 1; ; attempt++) {
      try {
        execFileSync('pkill', ['-f', 'crazygames-video-chrome'])
      } catch {
        /* none left */
      }
      try {
        run('node', ['crazygames/video/capture.mjs', ...take])
        break
      } catch (error) {
        if (attempt === 2) throw error
      }
    }
  }
  if (render) run('node', ['crazygames/video/render.mjs'])
} finally {
  for (const server of servers) server.kill()
}
