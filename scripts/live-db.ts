import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * The game's database as its owner reads it, over SSH: since 18 December 2026
 * it lives on our own server (docs/self-hosting.md), and `supabase db query
 * --linked` still answers, without a word, from the hosted project left behind.
 */
const HOST = process.env.LM_DB_HOST ?? 'root@89.234.181.125'
const KEY = process.env.LM_DB_KEY ?? join(homedir(), '.ssh', 'lettre-minute')

function psql(sql: string): string {
  return execFileSync(
    'ssh',
    [
      '-i', KEY, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15',
      // The firewall refuses a seventh connection in thirty seconds: the
      // several reads of one import share theirs.
      '-o', 'ControlMaster=auto', '-o', 'ControlPath=/tmp/lm-%C', '-o', 'ControlPersist=60',
      HOST, 'docker exec -i supabase-db psql -U postgres -v ON_ERROR_STOP=1 -qtA',
    ],
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 120_000, maxBuffer: 256 * 1024 * 1024 },
  )
}

/** The rows of one `select`. */
export function liveRows<T>(select: string): T[] {
  return JSON.parse(psql(`select coalesce(json_agg(q), '[]') from (${select}\n) q;`)) as T[]
}

/** Statements whose answer nobody reads. */
export function liveExec(sql: string): void {
  psql(sql)
}
