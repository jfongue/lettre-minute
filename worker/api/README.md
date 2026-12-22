# La façade Supabase (Cloudflare Worker)

Phase 1 de [`docs/cloudflare-migration.md`](../../docs/cloudflare-migration.md) :
un Worker posé devant Supabase, qui répond comme lui — mêmes chemins, mêmes
corps, mêmes codes — et soulage la base de ce qui la martèle. Tout ce qu'il ne
sert pas lui-même passe tel quel au projet (`SUPABASE_URL`) : `/auth/v1`,
`/functions/v1`, `/realtime/v1` (WebSocket compris) et le reste de
`/rest/v1`.

## Ce qu'il sert lui-même

| Requête | Réponse |
|---|---|
| `GET game_config`, `feature_flags` | cache de bord, 5 min |
| `GET word_popularity` (refait toutes les heures, 0142) | 30 min |
| `GET prompt_stats`, `dictionary_words?source=eq.community` | 10 min |
| `POST rpc/leaderboard_board` (`board_cache`, refait toutes les 5 min) | 1 min |
| `POST rpc/duel_sync` d'un joueur connecté | Durable Object `DuelTable` de la table |
| `POST rpc/duel_seen` | passé à Supabase par le même objet, qui note la présence |
| `POST rpc/duel_*` avec `p_table` (coups, prêt, départ…) | passé à Supabase, puis l'objet de la table relit |

**Le cache** ne prend que des lectures qui répondent pareil à tous ceux d'un
rôle (`anon` ou `authenticated`, lu dans le JWT et rangé dans la clé, avec
les en-têtes PostgREST et le corps). Une lecture qui dépend de `auth.uid()`
n'y entre jamais : `leaderboard_stat`, `challenge_preview`, `weekly_board`,
`duel_ladder` passent au serveur. Le Cache API ne garde rien sur
`*.workers.dev` : la façade a besoin de son propre nom (`api.fongue.net`).

**Le duel** (`src/duelCache.ts`, tests à côté) : chaque joueur relit sa table
toutes les 450 ms, et `duel_sync` recompte à chaque fois la population du
classement et le rang de chaque place. L'objet de la table garde une relecture
complète (toutes les 5 s, ou dès qu'un changement l'exige) et ne demande entre
deux que `duel_pulse` (0169), qui ne lit que des clés primaires, au plus toutes
les 250 ms quel que soit le nombre de joueurs. Ce qu'un client reçoit reste ce
que `duel_sync` lui aurait rendu : le docstring de `duelCache.ts` dit comment
(sièges, invitations de l'hôte seul, horloge du serveur, présence). Sans 0160
sur le serveur, l'objet partage seulement la relecture complète, 400 ms.

**L'adresse du joueur** part vers Supabase dans `X-Forwarded-For` : sans elle,
les limites de l'Auth par adresse (connexions anonymes, OTP) compteraient tout
le monde sous quelques adresses Cloudflare. À vérifier au premier déploiement
(voir plus bas).

## Vérifier sans déployer

```bash
cd worker/api && npm install
npm run check                 # tsc + build à blanc
npx vitest run worker         # depuis la racine : routes et table de duel
npx wrangler dev --port 8799  # la façade en local, devant le vrai projet
```

Un serveur de dev du jeu peut passer par elle :
`VITE_SUPABASE_URL=http://localhost:8799 VITE_SUPABASE_SESSION_REF=facade-test npx vite --port 5399`.

## Déployer (à faire par Jérémy, dans l'ordre)

1. Appliquer 0160 (`supabase db push --linked --yes`, une fois la 0159 déjà
   en base — branche `db-health` — dans `main`, sans quoi le CLI refuse) — sans elle la façade
   marche, mais n'allège le duel que de moitié environ.
2. `npx wrangler login`, puis `npm run deploy` : le Worker prend
   `api.fongue.net` en *Custom Domain* (DNS et certificat créés par le
   déploiement), et l'objet `DuelTable` est créé par la migration `v1`.
3. Vérifier : `curl https://api.fongue.net/healthz`, puis les lectures du
   tableau ci-dessus contre celles du projet (mêmes corps).
4. **Les limites de l'Auth** : sur une connexion anonyme passée par la façade,
   vérifier dans les journaux Auth de Supabase que l'adresse vue est celle du
   joueur. Sinon, relever les plafonds (Authentication → Rate Limits) avant
   toute bascule.
5. Bascule : voir « Comment les clients y arrivent » dans
   `docs/cloudflare-migration.md` — `backend.json` ne suffit pas aujourd'hui.

Retour arrière : les clients qui suivent `backend.json` reviennent au projet
quand il redit `{}`, au lancement suivant ; ceux dont le build porte
l'adresse de la façade ont besoin d'un nouveau build, ou que la façade ne fasse
plus que relayer (`routeOf` qui rend toujours `proxy`).
