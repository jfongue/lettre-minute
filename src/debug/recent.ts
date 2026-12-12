/*
 * Écrit par `npm run debug:recent` : les planches touchées depuis la dernière
 * version livrée (1.10.4). Le fichier est commité — la planche et le
 * build n'ont pas besoin de git — et se régénère avant de livrer.
 * NEW_SCENARIOS : les planches que la 1.10.4 n'avait pas.
 */
export const RECENT_SCENARIOS: readonly string[] = ['requests-moderator-score', 'requests-moderator-rewards', 'requests-moderator-empty', 'requests-player', 'requests-banned']
export const NEW_SINCE = '1.10.4'
export const NEW_SCENARIOS: readonly string[] = ['ranked-hub', 'ranked-hub-refused']
