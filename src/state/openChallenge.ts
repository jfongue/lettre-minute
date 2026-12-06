import type { AvatarChoice } from '../domain/avatar'
import { challengeWordsOf } from '../domain/challenge'
import type { Run } from '../domain/run'
import type { ChallengeDetail, ChallengePreview } from '../lib/cloud'

/**
 * An open challenge played by a portal's guest, who has no account to sit in
 * it (0133): the run is played from the preview — seed, lineup, rules — and
 * its result waits on the device until the guest signs in, when it joins the
 * challenge and is sent. Until then, the board shows the guest alone.
 */
export const GUEST_ID = 'guest'

export function guestDetail(preview: ChallengePreview, avatar: AvatarChoice, run: Run | null): ChallengeDetail {
  return {
    id: preview.id,
    ownerName: preview.ownerName,
    owned: false,
    lang: preview.lang,
    seed: preview.seed,
    categoryIds: preview.categoryIds,
    createdAt: 0,
    expiresAt: preview.expiresAt,
    finished: false,
    nextId: null,
    powersAllowed: preview.powersAllowed,
    tuning: preview.tuning,
    name: preview.name,
    open: true,
    code: preview.code,
    reactions: [],
    players: [
      {
        playerId: GUEST_ID,
        name: '',
        avatar,
        me: true,
        bot: false,
        anonymous: true,
        playing: false,
        playedAt: run ? Date.now() : null,
        score: run?.score ?? 0,
        skips: run?.skips ?? 0,
        bestCombo: run?.bestCombo ?? 0,
        words: run ? challengeWordsOf(run) : [],
      },
    ],
  }
}
