/**
 * Checks the CrazyGames build the way a release needs it, in one command and
 * one line per step: build, the harness on a free port, then check and flows
 * (and sweep on demand), each logged to a file instead of the terminal.
 * Agents used to run these by hand — a harness already on 5747 from another
 * tree, a seven-minute script run twice to count and then filter its output.
 *
 *   npm run crazygames:verify                 build, check, flows   (~10 min)
 *   npm run crazygames:verify -- --quick      build, check          (~3 min)
 *   npm run crazygames:verify -- --sweep      build, check, flows, sweep
 *   npm run crazygames:verify -- --no-build   reuse dist-crazygames/
 *
 * Logs: .cache/crazygames-verify/<port>-<step>.log, the tail of a failing one
 * printed. Exits 1 on the first failure. Not a release: crazygames:build
 * still guards the branch (release-status.ts).
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, openSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

const args = process.argv.slice(2)
const LOGS = '.cache/crazygames-verify'
mkdirSync(LOGS, { recursive: true })

const free = (port: number): Promise<boolean> => new Promise((done) => {
  const server = createServer().once('error', () => done(false)).listen(port, () => server.close(() => done(true)))
})
let port = 5747
while (!(await free(port))) port += 1
const base = `http://localhost:${port}`
// Each tree gets its own DevTools ports too, away from the defaults (9433, 9460).
const cdp = 9500 + (port - 5747) * 10

const node = process.execPath
const steps: { name: string; command: string[]; env?: Record<string, string> }[] = [
  ...(args.includes('--no-build') ? [] : [{ name: 'build', command: [node, '--experimental-strip-types', 'scripts/crazygames-build.ts'] }]),
  { name: 'check', command: [node, 'crazygames/check.mjs', base], env: { CDP_PORT: String(cdp) } },
  ...(args.includes('--quick') ? [] : [{ name: 'flows', command: [node, 'crazygames/flows.mjs', base, `--port=${cdp + 1}`] }]),
  ...(args.includes('--sweep') ? [{ name: 'sweep', command: [node, 'crazygames/sweep.mjs', base] }] : []),
]

function run(name: string, command: string[], env: Record<string, string> = {}): { child: ChildProcess; log: string } {
  const log = join(LOGS, `${port}-${name}.log`)
  const out = openSync(log, 'w')
  const child = spawn(command[0], command.slice(1), { stdio: ['ignore', out, out], env: { ...process.env, ...env } })
  return { child, log }
}

let harness: ChildProcess | undefined
const stop = () => harness?.kill()
process.on('exit', stop)
process.on('SIGINT', () => process.exit(130))

async function startHarness() {
  harness = run('harness', [node, 'crazygames/harness.mjs'], { PORT: String(port) }).child
  for (let tries = 0; tries < 50; tries += 1) {
    if (await fetch(base).then((response) => response.ok, () => false)) return
    await new Promise((done) => setTimeout(done, 200))
  }
  throw new Error(`le harnais ne répond pas sur ${base}`)
}

for (const step of steps) {
  if (step.name !== 'build' && !harness) await startHarness()
  const started = Date.now()
  const { child, log } = run(step.name, step.command, step.env)
  const code: number = await new Promise((done) => child.on('exit', (exit) => done(exit ?? 1)))
  const seconds = Math.round((Date.now() - started) / 1000)
  if (code !== 0) {
    console.log(`FAIL ${step.name.padEnd(6)} ${seconds} s  ${log}`)
    console.log(readFileSync(log, 'utf8').trimEnd().split('\n').slice(-25).join('\n'))
    process.exit(1)
  }
  console.log(`ok   ${step.name.padEnd(6)} ${seconds} s  ${log}`)
}
// A live child keeps node waiting: without this the 'exit' handler never runs.
stop()
console.log(`CrazyGames vérifié (${steps.map((step) => step.name).join(', ')}) sur ${base}`)
