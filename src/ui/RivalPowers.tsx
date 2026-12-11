import type { PowerId } from '../domain/powers'
import { useT } from '../i18n'
import { PowerBadge } from './PowerIcon'

/**
 * Les pouvoirs qu'un adversaire de file classée a joués (0155) : leurs
 * icônes en petit, nommées pour un lecteur d'écran. Rien quand il n'en a
 * joué aucun, ou qu'une version d'avant les a tus.
 */
export function RivalPowers({ name, powers }: { name: string; powers: readonly PowerId[] }) {
  const t = useT()
  if (powers.length === 0) return null
  const label = t.ranked.poolTheirPowers(name, powers.map((id) => t.powers.names[id][0]).join(', '))
  return (
    <span className="rival-powers" role="img" aria-label={label} title={label}>
      {powers.map((id) => (
        <PowerBadge key={id} id={id} className="rival-powers__badge" />
      ))}
    </span>
  )
}
