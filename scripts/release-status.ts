/**
 * Says what is delivered where, so no one rebuilds the history from git each
 * time (« tu as bien tout pris ? »): for each platform its last tag and what
 * main holds since, then the branches main does not have yet and the trees
 * that carry them.
 *
 *   npm run release:status
 *   node --experimental-strip-types scripts/release-status.ts --guard
 *
 * --guard is the first step of every build that leaves the machine
 * (crazygames:build, android:release): it refuses a HEAD that main is not an
 * ancestor of — the 1.7.x CrazyGames build left from a branch ten commits
 * behind main. RELEASE_ANY_BRANCH=1 lets a deliberate build through.
 */
import { execFileSync } from 'node:child_process'

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const lines = (text: string) => (text ? text.split('\n') : [])

if (process.argv.includes('--guard')) {
  let ok = true
  try {
    git('merge-base', '--is-ancestor', 'main', 'HEAD')
  } catch {
    ok = false
  }
  if (!ok && process.env.RELEASE_ANY_BRANCH !== '1') {
    const missing = lines(git('log', '--oneline', 'HEAD..main'))
    console.error(`Refusé : ${missing.length} commit(s) de main manquent à HEAD (${git('rev-parse', '--abbrev-ref', 'HEAD')}) :`)
    for (const line of missing.slice(0, 10)) console.error(`  ${line.slice(0, 120)}`)
    console.error('Fusionner main d\'abord ; RELEASE_ANY_BRANCH=1 pour construire quand même.')
    process.exit(1)
  }
  process.exit(0)
}

const short = (subject: string) => (subject.length > 100 ? `${subject.slice(0, 99)}…` : subject)

console.log(`HEAD  ${git('rev-parse', '--abbrev-ref', 'HEAD')} ${git('rev-parse', '--short', 'HEAD')}`)
try {
  const [behind, ahead] = git('rev-list', '--left-right', '--count', 'origin/main...main').split(/\s+/)
  console.log(`main  ${ahead} commit(s) pas encore poussé(s), ${behind} de retard sur origin/main`)
} catch {
  console.log('main  origin/main introuvable')
}

console.log('\nDernière livraison par plateforme')
for (const platform of ['android', 'crazygames', 'reddit']) {
  const tag = lines(git('tag', '--list', `${platform}-v*`, '--sort=-v:refname'))[0]
  if (!tag) {
    console.log(`  ${platform.padEnd(11)} aucun tag`)
    continue
  }
  const since = lines(git('log', '--format=%s', `${tag}..main`))
  const date = git('log', '-1', '--format=%cs', tag)
  console.log(`  ${platform.padEnd(11)} ${tag.padEnd(20)} ${date}  main a ${since.length} commit(s) de plus`)
}

console.log('\nBranches pas encore dans main')
const worktrees = new Map<string, string>()
let path = ''
for (const line of lines(git('worktree', 'list', '--porcelain'))) {
  if (line.startsWith('worktree ')) path = line.slice('worktree '.length)
  if (line.startsWith('branch refs/heads/')) worktrees.set(line.slice('branch refs/heads/'.length), path)
}
for (const line of lines(git('branch', '--no-merged', 'main', '--sort=-committerdate', '--format=%(refname:short)\t%(committerdate:short)\t%(contents:subject)'))) {
  const [branch, date, subject] = line.split('\t')
  // git cherry: a commit already picked onto main is not missing from it.
  const cherry = lines(git('cherry', 'main', branch))
  const missing = cherry.filter((line) => line.startsWith('+')).length
  const ahead = missing === 0 ? 'déjà dans main (cherry-pick)' : `+${missing}${missing < cherry.length ? ` (${cherry.length - missing} déjà repris)` : ''}`
  const tree = worktrees.get(branch)
  console.log(`  ${branch}  ${date}  ${ahead}${tree ? `  [${tree.replace(process.env.HOME ?? '', '~')}]` : ''}`)
  console.log(`      ${short(subject)}`)
}
