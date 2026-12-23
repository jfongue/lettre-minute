// Capacitor's own hook (`capacitor:copy:after`), run after dist/ is copied into
// the app. dist/ is the website's too: its other pages have no use in the app,
// which opens the policy and the invitations at their web address.
import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const SITE_ONLY = [/^(duel|google|invite)(\.\w+)?\.html$/, /^confidentialite(\.\w+)?\.html$/, /^invite$/, /^invite-card\.png$/, /^backend\.json$/]

if (process.env.CAPACITOR_PLATFORM_NAME === 'android') {
  const assets = join(import.meta.dirname, '../android/app/src/main/assets/public')
  const dropped = readdirSync(assets).filter((name) => SITE_ONLY.some((page) => page.test(name)))
  for (const name of dropped) rmSync(join(assets, name), { recursive: true })
  console.log(`android: ${dropped.length} site-only files left out`)
}
