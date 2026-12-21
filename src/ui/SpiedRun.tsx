import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PeriodId } from '../domain/leaderboards'
import { useT } from '../i18n'
import type { SpiedRun } from '../lib/cloud'
import type { RewardedResult } from '../platform/host'
import { Avatar } from './Avatar'
import { RunRecap, type RecapActions } from './StatsPage'
import { useBackDismiss } from './useBackDismiss'

/**
 * What anyone needs to read the run that puts a player on a best-run board
 * (`spyRun`); the debug board swaps in stand-ins, the ad included.
 */
export interface SpyRunActions {
  load(player: string, period: PeriodId): Promise<SpiedRun | null>
  recap: RecapActions
  /** Premium: the run opens without an ad. */
  free: boolean
  prepareAd(): void
  showAd(): Promise<RewardedResult>
}

/** That run's summary over everything, as a run of one's own reads in the history. */
export function SpiedRunView({ player, period, actions, onClose }: { player: string; period: PeriodId; actions: SpyRunActions; onClose(): void }) {
  const t = useT()
  // `undefined` while it comes, `null` for nothing to show.
  const [spied, setSpied] = useState<SpiedRun | null | undefined>(undefined)
  const load = actions.load

  useEffect(() => {
    let live = true
    load(player, period).then((found) => live && setSpied(found))
    return () => {
      live = false
    }
  }, [load, player, period])

  // La carte de signalement se pose sur `body`, où cette vue la couvrirait.
  useEffect(() => {
    document.body.dataset.spy = 'open'
    return () => {
      delete document.body.dataset.spy
    }
  }, [])
  useBackDismiss(onClose)

  return createPortal(
    <div className="spy-history" data-no-swipe role="dialog" aria-modal="true" aria-labelledby="spied-run-title">
      <div className="spy-history-page stack">
        <header className="spy-history-head">
          <button type="button" className="btn btn--quiet btn--muted" onClick={onClose}>
            ← {t.player.close}
          </button>
          <div className="spy-history-who">
            {spied && <Avatar choice={spied.avatar} size="sm" />}
            <h2 id="spied-run-title">{t.player.spyRunTitle(spied?.name ?? player)}</h2>
          </div>
        </header>
        {spied === undefined ? (
          <p className="note">{t.loading}</p>
        ) : spied === null ? (
          <p className="note note--warn">{t.player.spyRunMissing}</p>
        ) : (
          <RunRecap run={spied.run} actions={actions.recap} />
        )}
      </div>
    </div>,
    document.body,
  )
}
