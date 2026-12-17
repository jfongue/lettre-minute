# Migration de Supabase vers Cloudflare — plan

État au 2026-12-17 : la phase 1 est écrite (`worker/api/`, migration 0158),
ni déployée ni appliquée. Ce document dit l'ordre et les décisions.

## Comment les clients y arrivent : `backend.json` est cassé

`BACKEND_CONFIG_URL` (`src/lib/backend.ts`) vise
`https://jfongue.github.io/lettre-minute/backend.json`. Depuis que le site a
son domaine, GitHub Pages répond par un **301 vers `minute.fongue.net` sans
`Access-Control-Allow-Origin`** : un navigateur, une WebView Capacitor
(`https://localhost`) ou l'iframe d'un portail refusent de suivre la
redirection, et la lecture échoue en silence (vu dans la console le
2026-12-17 ; `minute.fongue.net/backend.json` répond, lui, avec `*`). **Aucun
client livré ne peut donc suivre un changement de serveur aujourd'hui.** Deux
issues :

1. **Pour les clients livrés** : servir `jfongue.github.io/lettre-minute/`
   sans redirection — retirer le domaine personnalisé de GitHub Pages et servir
   `minute.fongue.net` par Cloudflare (Pages, ou un Worker qui relaie
   `jfongue.github.io/lettre-minute`), puisque `fongue.net` y est déjà. Les
   liens `minute.fongue.net/invite.html` continuent de marcher.
2. **Pour les builds à venir** : `BACKEND_CONFIG_URL` vers
   `https://minute.fongue.net/backend.json`, et l'adresse de la façade écrite
   au build (`VITE_SUPABASE_URL=https://api.fongue.net`, la clé de session
   gardée par `VITE_SUPABASE_SESSION_REF`).

Les APK d'avant le 2026-11-25 (`f096ec5f`) ne lisent jamais `backend.json` :
ils parlent à Supabase directement pour toujours. La façade reste juste avec
eux, la relecture du duel passant par `duel_pulse` toutes les 250 ms.

## Ce que le jeu demande aujourd'hui à Supabase

| Brique | Volume | Ce qui en dépend |
|---|---|---|
| Postgres | 142 migrations, ~21 900 lignes de SQL, 66 tables, ~300 fonctions (`plpgsql` et `sql`), 64 fichiers de tests SQL | tout : classements, modération, duel, Elo, files classées, défis |
| `auth.uid()` dans le SQL | **729 appels**, 91 références à `auth.users` | chaque RPC et chaque politique RLS |
| PostgREST | 122 `.rpc()` et 23 `.from()` dans `src/lib/cloud.ts` | le client, **y compris les versions déjà livrées** |
| Auth (GoTrue) | anonyme, mot de passe, OTP de récupération, jeton Google (`signInWithIdToken`), magic link (CrazyGames, Playgama), refresh | session stockée sous `sb-<projet>-auth-token` |
| Realtime | Broadcast privé `duel:<table>`, `duel-invites:<joueur>` | le duel, avec relevé en filet |
| pg_cron | ~12 tâches (classements toutes les 5 min, robots maison, pushs, popularité, invitations…) | caches `board_cache`, `word_popularity_cache` |
| pg_net + Vault | appels sortants vers les fonctions Edge | pushs, invitations |
| Fonctions Edge (Deno) | 8, ~740 lignes : `push`, `invite` (Gmail SMTP par nodemailer), `ideas` (Resend), `premium-*`, `crazygames-auth`, `playgama-auth` | |

Le point le plus lourd n'est pas la base, c'est **le contrat avec les clients
livrés** : les APK installés, les builds CrazyGames/Playgama/Y8 parlent
PostgREST (`/rest/v1/rpc/…`) et GoTrue (`/auth/v1/…`). `backend.json` permet
de changer l'**adresse** sans build (`src/lib/backend.ts`), pas le
**protocole**. Toute cible doit donc répondre comme Supabase sur ces
chemins-là, au moins le temps que les anciennes versions disparaissent.

## Décision à prendre : où vit la base

Cloudflare n'a pas de Postgres managé. Deux voies :

**A. D1 (SQLite) partout** — tout Cloudflare, mais il faut réécrire en
TypeScript les ~300 fonctions et les 729 `auth.uid()`, abandonner RLS, refaire
les 64 tests SQL, et vivre avec un seul écrivain par base (le duel et les
classements écrivent beaucoup). Des mois de travail et une régression quasi
certaine sur les règles doublées (`ranked.ts` ↔ SQL, `pool.ts` ↔ SQL).

**B. Postgres hors Supabase derrière Hyperdrive (recommandé)** — Workers,
Durable Objects, KV, Queues et Cron Triggers chez Cloudflare ; la base reste
Postgres (Neon ou PlanetScale Postgres, tous deux branchés sur Hyperdrive),
**le SQL ne change presque pas**. On garde les migrations, les tests, les
règles en SQL décrites dans `CLAUDE.md`. Ce qu'on quitte : les limites de
Supabase (compute, budget disque/IO, connexions, Realtime), pas Postgres.

La suite du plan suit **B**. Si la limite qui gêne vraiment est le prix ou
le budget IO de la base elle-même, le gros du gain vient de toute façon de
la phase 1 (sortir de la base ce qui la martèle), quelle que soit la voie.

## Architecture cible

```
clients (APK, portails, web)
   │  https://api.fongue.net   ← backend.json pointe ici
   ▼
Worker « api »  (façade compatible Supabase)
   ├─ /auth/v1/*      → module auth (JWT HS256, même secret que Supabase)
   ├─ /rest/v1/rpc/*  → Hyperdrive → Postgres, par transaction :
   │                    set local role authenticated;
   │                    set_config('request.jwt.claims', …)  ← auth.uid() inchangé
   ├─ /rest/v1/<table> → même chose, sous-ensemble PostgREST utilisé (23 appels)
   ├─ classements, game_config, features → cache KV / Cache API (lus sans base)
   └─ duel_sync, duel_*  → Durable Object par table
Durable Object « DuelTable »  : journal de coups en mémoire + WebSocket,
                                écrit en base à chaque coup (ou par lot)
Queues  : push_outbox → Worker « push » (FCM), invitations e-mail
Cron Triggers : remplacent pg_cron (appellent les mêmes fonctions SQL)
Workers : premium-*, crazygames-auth, playgama-auth, ideas, invite (portés depuis Deno)
```

Le principe : **la façade reproduit exactement ce que PostgREST fait**
(rôle `authenticated`/`anon`, claims JWT en GUC), donc les 729 `auth.uid()` et
toutes les politiques RLS marchent tels quels. Il suffit d'un schéma `auth`
minimal dans la nouvelle base : `auth.users` (copie), `auth.uid()`,
`auth.jwt()`, `auth.role()` lisant `request.jwt.claims`.

## Phases

### Phase 0 — Préparer (sans rien couper)

1. Compte Cloudflare : plan Workers Paid (Durable Objects, Queues, Hyperdrive).
   `fongue.net` y est déjà ; réserver `api.fongue.net`.
2. Créer la base Postgres cible (Neon ou PlanetScale Postgres, région UE la
   plus proche de l'instance Supabase actuelle), et sa config Hyperdrive.
3. Dossier `worker/api/` (wrangler, TypeScript, tests vitest avec
   `@cloudflare/vitest-pool-workers`) à côté de `worker/challenge-preview/`.
4. Lister les extensions réellement utilisées (`pgcrypto`, `pg_net`, `vault`,
   `pg_cron`) et ce qui les remplace (ci-dessous).
5. Récupérer le **JWT secret** du projet Supabase (Settings → API) : la façade
   signera et vérifiera avec lui, donc les sessions en cours restent valides.

### Phase 1 — Soulager la base sans migrer (gain immédiat) — écrite

Fait dans `worker/api/` (son README dit le détail et le déploiement) : relais
de tout vers Supabase, cache de bord des lectures de lancement, et un Durable
Object par table de duel qui sert `duel_sync` depuis une copie tenue par
`duel_pulse` (0158). Vérifié en local : 33 tests, l'app jouée à travers la
façade (connexion anonyme, profil, classements, popularité), réponses en cache
identiques octet pour octet à celles du projet. Reste : appliquer 0158,
déployer, réparer `backend.json` (ci-dessus), puis basculer.

Le plan initial :

Faisable pendant que Supabase reste la base, Hyperdrive pointant d'abord
sur Supabase :

1. **Duel sur Durable Objects** : `duel_sync` est l'appel le plus fréquent du
   serveur (CLAUDE.md, 0126). Un DO par table garde le journal en mémoire,
   pousse les coups en WebSocket et ne touche la base qu'à l'écriture. Les
   anciens clients qui relèvent `duel_sync` toutes les 450 ms sont servis par
   le DO via la façade, sans requête SQL. Fin de Realtime Supabase.
2. **Lectures chaudes en cache edge** : `board_cache`, `word_popularity_cache`,
   `game_config`, `feature_flags`, `challenge_preview` → KV ou Cache API,
   rafraîchis par les Cron Triggers qui les recalculent.
3. Bascule de ces seuls chemins par `backend.json` vers la façade, qui
   **proxifie tout le reste tel quel vers Supabase** (`/rest/v1`, `/auth/v1`).
   Retour arrière : remettre `{}` dans `backend.json`.

### Phase 2 — Façade complète

1. **Auth** dans le Worker, compatible GoTrue sur les seuls points appelés :
   `signup` anonyme, `token?grant_type=password|refresh_token|id_token`,
   `verify` (OTP recovery, magic link), `recover`, `user` (GET/PUT), `logout`.
   Mots de passe : les hash bcrypt d'`auth.users` s'importent tels quels.
   Refresh tokens : importer `auth.refresh_tokens` pour que personne ne soit
   déconnecté. Mails (OTP, récupération) : Resend, déjà utilisé.
2. **RPC** : un seul gestionnaire générique `/rest/v1/rpc/:name` (POST JSON →
   `select * from public.:name(…)` avec arguments nommés), liste blanche des
   fonctions exposées tirée de `cloud.ts` ; même forme d'erreur que PostgREST
   (`code`, `message`, `PGRST202`…) car `cloud.ts` lit ces codes.
3. **Tables** : les 23 `.from()` — implémenter seulement les filtres
   PostgREST qu'ils utilisent (`eq`, `in`, `order`, `limit`, `select`, `Prefer`).
4. **Fonctions Edge → Workers** : `premium-*`, `crazygames-auth`,
   `playgama-auth`, `ideas` sont du `fetch` pur. `invite` envoie par SMTP
   Gmail (nodemailer) : sur Workers, passer à Resend ou à l'envoi d'e-mails
   Cloudflare. `push` (FCM) consomme une Queue.
5. **pg_cron → Cron Triggers**, **pg_net/Vault → Queues + secrets Workers**.
   Les fonctions SQL appelées par les tâches ne changent pas.
6. Tests : rejouer la suite `supabase/tests/` contre la nouvelle base, plus des
   tests de contrat façade ↔ `cloud.ts` (mêmes réponses que Supabase sur un
   échantillon d'appels enregistrés).

### Phase 3 — Bascule des données

1. Réplication logique Supabase → nouvelle base (publication sur `public` et
   les tables `auth` utiles) pour arriver à jour sans longue coupure ; sinon
   `pg_dump`/`pg_restore` dans une fenêtre creuse (~10 min de maintenance).
2. Couper les Cron Triggers et pg_cron des deux côtés, attendre la fin de la
   réplication, pointer Hyperdrive sur la nouvelle base, relancer les crons.
3. Les parties jouées pendant la coupure ne sont pas perdues : `pushRun` les
   garde sur l'appareil et les renvoie (`flushUnsentRuns`).
4. Garder Supabase en lecture seule un mois comme filet de retour.

### Phase 4 — Clients neufs et nettoyage

1. Nouvelle version de chaque plateforme : URL `api.fongue.net` écrite au
   build, WebSocket du DO au lieu de `realtime-js` (le bundle s'allège encore).
   `VITE_SUPABASE_SESSION_REF` reste la même pour ne déconnecter personne.
2. Plus tard, quand les vieilles versions ont disparu (relevé par la colonne
   `platform` et `X-Client-Info`), la façade peut abandonner la forme
   PostgREST pour une API à elle.
3. Mettre à jour `CLAUDE.md`, `supabase/README.md`, `docs/cloud.md`,
   `CLAUDE.local.md` (commandes `supabase db …` → `psql`/wrangler).
4. Résilier Supabase.

## Plateformes

- **Android** : la seule à suivre `backend.json` dès la phase 1 ; les APK
  livrés basculent au lancement suivant.
- **CrazyGames, Playgama, Y8** : vérifier qu'ils lisent bien `backend.json`
  (leurs « variables externes vidées au build ») ; sinon ils ne passent à la
  façade qu'avec une nouvelle version soumise au portail, et la phase 3 doit
  attendre leur validation (jusqu'à 48 h pour CrazyGames).
- **CORS** : la façade autorise les origines des portails comme Supabase le
  fait aujourd'hui.

## Risques

- Une divergence de forme entre façade et PostgREST casse une version livrée
  qu'on ne peut plus corriger : d'où les tests de contrat et la phase 1 en
  proxy, qui bascule chemin par chemin.
- Durable Object du duel : le journal reste l'autorité, rejoué par chaque
  appareil ; le DO ne fait que le servir et l'écrire, il ne juge rien
  (même règle qu'aujourd'hui).
- Coût : Workers Paid + DO + Hyperdrive + la base Postgres choisie ; à
  chiffrer sur la consommation réelle de la phase 1 avant de résilier.

## Ordre de grandeur

Phase 1 : quelques jours, et c'est elle qui enlève l'essentiel de la charge.
Phase 2 : le gros morceau (auth + façade + 8 fonctions), une à deux semaines.
Phases 3–4 : une journée de bascule, puis le temps des revues de portails.
