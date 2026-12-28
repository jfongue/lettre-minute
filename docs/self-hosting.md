# Quitter l'hébergement Supabase : le serveur à soi

Plan de bascule du jeu, de Supabase hébergé (`zyasesfwzcglvijglffq.supabase.co`)
vers Supabase auto-hébergé sur un VPS à nous. Rédigé le 18 décembre 2026,
une fois le serveur monté et la copie répétée.

**Basculé le 18 décembre 2026 vers 13 h 50** (phase 2, de jour) : neuf
tâches pg_cron éteintes sur le projet hébergé, copie avec comptes égaux
(comptes, coups de duel, migrations ; neuf parties de moins, écrites
pendant la copie), secrets des fonctions en place, sauvegarde manuelle
envoyée à R2. Ce qui fuit encore vers le projet hébergé : le **premier
lancement** d'un nouveau joueur sur un build qui porte l'ancienne adresse
(CrazyGames, Playgama, Y8, une installation Android neuve), et toute app
Android antérieure à la 1.9.0. Le premier se ferme en reconstruisant chaque
version avec `VITE_SUPABASE_URL=https://db.fongue.net` (phase 1, étape 5).

Deux trous de la copie, trouvés et bouchés une heure après : les trois
déclencheurs du jeu sur `auth.users` (le dump saute le schéma `auth` ; deux
comptes CrazyGames nés sans profil ont été reliés à la main, et
`after-restore.sql` les recrée désormais), et les droits d'exécution : les
privilèges par défaut du serveur avaient ouvert les 289 fonctions de
`public` à `anon` et `authenticated` (24 et 153 sur le projet hébergé), et
quatre tables de plus. Les droits ont été recopiés un à un du projet
hébergé (`has_function_privilege`). Une copie refaite un jour doit refaire
cette comparaison, fonctions et tables, avant d'ouvrir le serveur.

## Ce qui existe déjà

- **Le serveur** : PulseHeberg CLASSIC-8 (8 vCPU, 8 Go, 120 Go NVMe,
  Marseille), service #90160, 11 € par mois sans engagement. Ubuntu 24.04,
  `root@89.234.181.125`, clé `~/.ssh/lettre-minute` du Mac seulement.
- **Durci** : SSH par clé seule ; pare-feu ufw ouvert à 22 (limité : plus de
  six connexions en trente secondes refusent la suivante), 80 et 443 ;
  fail2ban ; correctifs de sécurité automatiques, avec redémarrage à 5 h 30
  quand l'un d'eux l'exige (`/etc/apt/apt.conf.d/52lettre-minute-reboot`,
  après la sauvegarde, environ 75 s de coupure) ; swap de 4 Go ; heure de
  Paris.
- **Supabase** : le Docker officiel (self-hosted v0.8.6, Postgres 17.6 comme
  le projet hébergé) dans `/opt/supabase`. Secrets dans `/opt/supabase/.env`,
  lisible par root seul. Base, pooler et passerelle n'écoutent que sur le
  serveur : Docker contourne ufw, un port publié serait ouvert à tous.
- **`https://db.fongue.net`** : Caddy (`server/Caddyfile`), certificat Let's
  Encrypt renouvelé seul, DNS Cloudflare « DNS only ». Seuls `/auth/v1`,
  `/rest/v1`, `/realtime/v1`, `/storage/v1` et `/functions/v1` passent ;
  Studio et tout le reste répondent 404. Studio s'ouvre par un tunnel SSH.
- **Fonctions Edge** : les huit du dépôt dans `volumes/functions`, leurs
  secrets dans `/opt/supabase/functions.env` (`server/functions.env.example`),
  vides tant que la copie n'est qu'une répétition.
- **Sauvegardes** : `server/lm-backup.sh` (`/usr/local/bin/lm-backup`),
  chaque nuit à 4 h 30, sept nuits sur le disque, trente dans le compartiment
  R2 `lettre-minute-backups` (règle d'expiration). La clé R2 n'écrit que dans
  ce compartiment et seulement depuis les adresses IPv4 et IPv6 du serveur.
  Une restauration a rendu les mêmes comptes que la base. Depuis le
  18 décembre, R2 ne reçoit que des `.gpg` (AES-256, phrase de passe dans
  `/root/.lm-backup-passphrase`, **à garder aussi hors du serveur**, sans
  quoi R2 ne rend rien de lisible) ; les copies sur le disque restent en
  clair, root seul. Déchiffrer :
  `gpg --batch --pinentry-mode loopback --passphrase-file <fichier> -d postgres.dump.gpg > postgres.dump`.
- **Réglages Postgres** (`ALTER SYSTEM`, donc dans
  `postgresql.auto.conf` du volume, qui survit à `update.sh`) : pour 8 Go et
  du NVMe, `shared_buffers` 2 Go, `effective_cache_size` 5 Go, `work_mem`
  16 Mo, `maintenance_work_mem` 256 Mo, `random_page_cost` 1,1,
  `effective_io_concurrency` 200 ; `/dev/shm` du conteneur porté à 1 Go
  (`server/docker-compose.lettre-minute.yml`) pour les requêtes parallèles.
  `shared_buffers` ne change qu'au redémarrage de la base.
- **La copie** : `server/copy-from-hosted.sh` vide la base du serveur et y
  recopie le projet hébergé (rôles, schéma, données, historique des
  migrations), puis rejoue `server/after-restore.sql` : la politique Realtime
  du duel, les adresses des fonctions dans le coffre, les neuf tâches pg_cron,
  dont les trois qui envoient pushs et mails restent éteintes. Quatre minutes,
  répétées le 18 décembre : mêmes comptes que le projet hébergé, aux parties
  jouées pendant la copie près.

## Pourquoi deux phases

Une app ne change de serveur qu'à son deuxième lancement après la
publication de `backend.json` (`src/lib/backend.ts`). Copier la base puis
publier l'adresse ferait écrire pendant des jours les joueurs pas encore
relancés dans l'ancienne base, perdue ensuite. D'abord on déplace l'adresse,
la base restant où elle est ; ensuite on déplace la base derrière l'adresse,
en quelques minutes, sans que personne n'ait à relancer.

## Phase 1 — l'adresse d'abord (relais)

1. Sur le serveur, `db.fongue.net` relaie vers le projet hébergé :
   copier `server/Caddyfile.relay` en `volumes/proxy/caddy/Caddyfile`, puis
   `docker compose restart caddy`. Supabase lit l'adresse du joueur dans
   `X-Forwarded-For` (vérifié le 18 décembre : une inscription anonyme passée
   par le serveur a gardé l'adresse annoncée), donc ses limites par adresse
   voient toujours chaque joueur.
2. Vérifier le relais : `curl https://db.fongue.net/auth/v1/health` avec la
   clé anon, une partie jouée depuis le web local pointé sur
   `https://db.fongue.net` (`VITE_SUPABASE_URL`, même
   `VITE_SUPABASE_SESSION_REF`), un duel entre deux sessions (Realtime).
3. Publier `public/backend.json` :
   `{ "url": "https://db.fongue.net", "anonKey": "<la clé anon actuelle>" }`,
   puis `npm run web:publish`. La clé ne change pas : la session des joueurs
   reste valable.
4. Attendre que le trafic passe par le serveur : comparer les requêtes du
   journal de Caddy à celles du projet hébergé (`pg_stat_statements`, ou
   `auth.sessions.ip` des sessions récentes, qui n'ont plus l'adresse du
   serveur mais celle du joueur — compter plutôt les requêtes). Une semaine
   suffit pour l'essentiel.
5. Les builds suivants (Android, portails) prennent `VITE_SUPABASE_URL=https://db.fongue.net`,
   même `VITE_SUPABASE_SESSION_REF` : une nouvelle installation n'a plus
   besoin de `backend.json`.

Ce que la phase 1 ne rattrape pas : une app Android antérieure à la 1.9.0
(`android-v1.9.0`, première à lire `backend.json`) parle au projet hébergé
pour toujours. Ses joueurs perdront ce qu'ils écrivent après la phase 2 ;
c'est leur mise à jour qui les ramène.

## Phase 2 — la base (la bascule, dix minutes)

### À réunir avant le jour J

Fait le 18 décembre 2026, sur la copie de répétition, sans rien couper ;
les valeurs sont dans `/root/cutover/` (lisible par root seul).

- **Les clés** : `JWT_SECRET`, `ANON_KEY` et `SERVICE_ROLE_KEY` de
  `/opt/supabase/.env` sont celles du projet hébergé (le secret JWT signe
  bien ses deux clés), la clé anon des apps reste donc valable. `JWT_KEYS`
  garde la clé ES256 du serveur, qui signe les sessions nouvelles, avec le
  secret en HS256 ; `JWT_JWKS` y ajoute la clé **publique** ES256 du projet
  hébergé (`/auth/v1/.well-known/jwks.json`, kid `d7cc5707…`), dont on ne
  peut pas exporter la privée : un joueur connecté passe la bascule sans
  401. Vérifié : clés anon et service acceptées, jeton d'une session
  hébergée accepté par PostgREST, jeton falsifié refusé. Les jetons de
  rafraîchissement sont des lignes de `auth.refresh_tokens` : la copie les
  emporte.
- **L'authentification** : `server/docker-compose.lettre-minute.yml` ouvre
  Google (connexion par jeton d'identité, `GOOGLE_CLIENT_ID` et
  `GOOGLE_SECRET` dans `.env`, ceux du tableau de bord Supabase,
  Authentication, Providers, Google) et sert le mail de réinitialisation
  (`server/mail/recovery.html`, le code à huit chiffres valable dix minutes, jamais de lien), que
  GoTrue lit sur un port de Caddy fermé à Internet (`http://caddy:8088`,
  dans `server/Caddyfile` et `server/Caddyfile.relay`). `.env` porte
  `SITE_URL=https://jfongue.github.io/lettre-minute/`, la confirmation
  automatique (`ENABLE_EMAIL_AUTOCONFIRM=true`, comme aujourd'hui) et
  l'envoi par Brevo depuis `noreply@minute.fongue.net` (domaine authentifié,
  DKIM et DMARC dans Cloudflare) : `SMTP_HOST=smtp-relay.brevo.com`,
  `SMTP_PORT=587`, `SMTP_USER=c955cc001@smtp-brevo.com`, `SMTP_PASS` une
  clé SMTP Brevo à elle (« Serveur Lettre Minute »). Le blocage des IP de
  Brevo reste coupé pour les clés SMTP tant que Supabase hébergé envoie ;
  une fois sur le serveur, il peut se rallumer en n'autorisant que
  89.234.181.125 et son IPv6. Sans SMTP, la réinitialisation ne part plus.
- **Une adresse non vérifiée ne vaut rien face à Google** (0173) : la
  confirmation étant automatique, GoTrue garderait le mot de passe et les
  sessions de qui aurait ouvert un compte sous l'adresse d'un autre ; le
  déclencheur `on_auth_identity_proven` les efface quand Google s'y rattache.
  À rejouer après une montée de version de GoTrue.
- **Les secrets des fonctions** attendent dans `/root/cutover/functions.env`,
  **pas** dans `/opt/supabase/functions.env`, qui reste vide jusqu'au jour J :
  la copie de répétition enverrait sinon de vrais pushs et de vrais mails
  d'invitation à partir de données périmées. `FCM_SERVICE_ACCOUNT` (compte
  de service Firebase), `GMAIL_USER` et `GMAIL_APP_PASSWORD` — ceux que
  `supabase secrets list` montre sur le projet hébergé, moins Lemon Squeezy
  et `PREMIUM_REDIRECT_URL`, qui ne servaient qu'à lui. `RESEND_API_KEY` et
  `PLAY_SERVICE_ACCOUNT` n'y sont pas aujourd'hui non plus.
- **Une dernière répétition** la veille, avec tout cela en place :
  `sh server/copy-from-hosted.sh`, puis une connexion à un compte existant
  depuis le web local pointé sur `https://db.fongue.net`.

### Le jour J (la nuit, hors de 4 h 30)

1. Éteindre les tâches pg_cron du projet hébergé
   (`update cron.job set active = false`), pour que ni les robots ni les
   pushs ne tournent sur deux bases.
2. Mettre `db.fongue.net` en maintenance : `server/Caddyfile.maintenance`,
   `docker compose restart caddy`. Le jeu retombe sur ce qu'il garde sur
   l'appareil ; une partie non envoyée repart au lancement suivant.
3. `sh server/copy-from-hosted.sh --cutover` (quatre minutes) : comparer les
   comptes qu'il affiche, qui doivent maintenant être égaux. Puis
   `cp /root/cutover/functions.env /opt/supabase/functions.env` et
   `sh run.sh recreate functions`.
4. Remettre `server/Caddyfile` (le serveur lui-même), `docker compose restart caddy`.
5. Vérifier : une partie, un classement, une connexion Google, un duel entre
   deux sessions, une notification de défi, `lm-backup` lancé à la main.

### Retour arrière

Avant l'étape 4, rien n'est perdu : remettre `server/Caddyfile.relay`,
rallumer les tâches pg_cron du projet hébergé. Après, la nouvelle base reçoit
les écritures : revenir en arrière demanderait de recopier dans l'autre sens.
On corrige sur place plutôt.

## Phase 3 — après

- Le projet hébergé reste en lecture deux semaines, le temps de vérifier
  qu'aucune donnée ne manque, puis se met en pause. **Les parties qu'il a
  reçues après la bascule ont été reprises le 25 décembre** : 3 194 parties
  et 18 510 mots de 390 joueurs, presque tous sur d'anciens builds CrazyGames.
  Un joueur se retrouve par son identifiant du portail
  (`crazygames_accounts`), car il a souvent reçu un autre compte ici ; 188
  comptes manquaient et ont été créés. 127 parties étaient déjà là, 6 (deux
  joueurs Android sans compte ici) n'ont pas d'attache. N'ont pas été repris :
  les duels, défis, votes et propositions de mots de ces jours-là. Les
  identifiants ajoutés et la base d'avant sont dans `/root/lm-imp` sur le
  serveur. Avant la pause, recompter les parties arrivées depuis
  (`select count(*) from runs where created_at > '2026-12-25 19:00+01'`).
- Les scripts du dépôt (`import:words`, `ban:sync`, `seed:moderation`,
  `group:invites`) lisent la base par SSH (`scripts/live-db.ts`), plus par
  `--linked`. L'API coupe toute réponse à mille lignes (`PGRST_DB_MAX_ROWS`) :
  une lecture qui peut en rendre davantage avance page par page.
- Les migrations ne passent plus par `supabase db push --linked` : ouvrir un
  tunnel (`ssh -L 54322:127.0.0.1:5432 root@89.234.181.125`), puis
  `supabase db push --db-url "postgresql://postgres:<mot de passe>@127.0.0.1:54322/postgres"`.
  L'historique des migrations a été recopié, la commande sait ce qui manque.
  `supabase/README.md`, `CLAUDE.local.md` et la façade `worker/api` (dont la
  cible devient `db.fongue.net`, ou qui se retire) suivent.
- La sauvegarde de la nuit suivante se vérifie dans R2.

## Sauvegarde continue

L'export de la nuit laisse perdre jusqu'à un jour de parties. Depuis le
25 décembre 2026, la base se rebâtit à la minute près sur huit jours :

- **Une copie physique chaque nuit** à 4 h 50 (`server/lm-base-backup.sh`,
  `/etc/cron.d/lm-base-backup`, journal `/var/log/lm-base-backup.log`), prise
  sans arrêter le jeu, vers `r2:lettre-minute-backups/base/<date>`. Elle emporte
  aussi `pgsodium_root.key`, la clé des secrets de Vault, que l'export ne
  contient pas.
- **Le journal de Postgres (WAL) chaque minute** : `archive_command` dépose
  chaque segment fermé dans `volumes/db/wal-archive` (monté en `/wal-archive`
  par `docker-compose.lettre-minute.yml`), `archive_timeout` en ferme un par
  minute, `server/lm-wal-ship.sh` l'envoie vers `…/wal/<date>`. Ces trois
  réglages sont des `ALTER SYSTEM`. Le WAL seul ne restaure rien : il se rejoue
  sur la copie physique.
- Tout est compressé (zstd) puis chiffré avec la même phrase de passe, et
  s'efface de R2 après huit jours.
- **Restaurer** : `lm-pitr-restore --at '2026-12-25 20:11+01' --keep` rebâtit la
  base à cette minute dans un conteneur isolé (`lm-pitr`), d'où l'on tire un
  `pg_dump` ou les lignes perdues ; sans `--at`, la dernière minute archivée ;
  sans `--keep`, il vérifie et range tout. Une dizaine de secondes. La dernière
  minute ou deux ne sont pas encore sur R2 : viser plus tôt.
- **Vérifié chaque lundi** à 6 h 10 (`/etc/cron.d/lm-restore-test`, journal
  `/var/log/lm-restore-test.log`), à côté du test mensuel de l'export.
- Le chien de garde alerte si des segments s'entassent, si Postgres n'archive
  plus, ou si la copie de la nuit manque : un archivage bloqué finit par
  remplir le disque.

## Surveillance

- **Ce que les clients disent d'eux-mêmes** (0163, sans requête en plus) :
  chaque partie envoyée porte le commit du build qui l'a jouée (`runs.build`,
  tiré de `X-Client-Info`) et, quand il y a quelque chose à dire,
  `runs.stats`, de petits compteurs pliés dans la même insertion (pubs
  montrées ou indisponibles, appels sans réponse, erreurs JavaScript non
  attrapées — `src/lib/clientStats.ts`). Grafana les lit sur 24 h par plateforme
  (`lm_builds`, `lm_client_stats`) ; la rétention J1/J7/J30 vient de
  `retention_daily`, un instantané écrit à 04:10 par pg_cron
  (`refresh-retention`), et `lm_slow_calls` donne les appels les plus coûteux
  (`pg_stat_statements`). **Rien n'est écrit par événement** : l'ajout d'un
  compteur passe par une clé de `stats`, jamais par une table ni une requête de
  plus. Ce qu'on ne voit pas : un joueur qui n'atteint jamais le serveur
  n'envoie aucune partie, donc aucun compteur. Les clients plus récents que la
  migration reviennent à l'envoi sans `stats` à son premier refus : **appliquer
  0163 avant de publier un build qui la parle**. Pour retrouver une version,
  `git tag --contains <commit>`.
- **L'entonnoir des sessions, ceux qui partent avant d'envoyer une partie**
  (`src/lib/funnel.ts`, `src/ui/useFunnel.ts`) : chaque chargement de page
  envoie ses étapes (SDK, rendu, accueil, leçon, compte à rebours, chrono,
  premier mot, récap, départ) directement du navigateur à Grafana Cloud,
  Frontend Observability, app `lettre-minute` (id 24) — jamais par la base.
  Quatre envois au plus par partie, plus un par note : une pub proposée
  (`offer`), demandée puis son issue (`ad`), le motif d'un refus CrazyGames
  (`ad_refused`), l'avancée d'un duel en ligne (`duel`). Une session tirée au
  hasard, aucun compte ni mot. Le collecteur n'accepte que les origines listées dans l'app
  (portails, `https://localhost` de l'app Android, la page web, les ports
  5199 et 5747) : une version servie ailleurs doit y être ajoutée. Les
  étapes se lisent dans Loki (`{app_id="24", kind="event"} | logfmt`,
  `event_name`, `event_data_ms`, `session_attr_platform`) ; le tableau de
  bord est `server/grafana/funnel-dashboard.json` (« Lettre Minute —
  entonnoir des sessions », production seulement).
- **Chien de garde** (`server/lm-watchdog.sh`, `/usr/local/bin/lm-watchdog`,
  `/etc/cron.d/lm-watchdog`, chaque minute) : redémarre un conteneur resté
  « unhealthy » trois minutes (Docker ne relance que ceux qui s'arrêtent),
  vérifie que `https://db.fongue.net` sert des données avec la clé anon, le
  disque (85 %), la sauvegarde de la nuit (partie vers R2) et les échecs de
  pg_cron. Il écrit dans `/var/log/lm-watchdog.log` et envoie un mail par
  Brevo à fongue.jeremy@gmail.com quand un problème apparaît, toutes les six
  heures tant qu'il dure, puis quand il disparaît (`lm-watchdog --test`
  envoie un essai). Il meurt avec le serveur, d'où la sonde ci-dessous.
- **Sonde extérieure** (`worker/watch/`, Worker Cloudflare
  `lettre-minute-watch`) : chaque minute, elle lit une ligne par
  `https://db.fongue.net` comme l'app d'un joueur, et écrit à
  fongue.jeremy@gmail.com après trois refus en quarante secondes, toutes les
  six heures tant que ça dure, puis au retour. Le mail part de Cloudflare
  (Email Routing), sans rien devoir au serveur ni à Brevo.
- **Accès en lecture pour un agent** (`server/lm-ops.sh`,
  `/usr/local/bin/lm-ops`) : le compte `lm-watch`, sans mot de passe, dont
  chaque clé est forcée sur `sudo -n /usr/local/bin/lm-ops "$SSH_ORIGINAL_COMMAND"`
  (`/etc/sudoers.d/lm-watch`). Pas de shell, pas d'écriture, pas de secret ;
  e-mails et jetons masqués dans les journaux. Commandes : `status`,
  `logs <service> [minutes]`, `traffic [minutes]`, `backup`, `cron`, `db`,
  `alerts`. Ajouter une clé :
  `echo 'command="sudo -n /usr/local/bin/lm-ops \"$SSH_ORIGINAL_COMMAND\"",restrict <clé publique>' >> /home/lm-watch/.ssh/authorized_keys`.
- **La même chose en HTTPS** pour un agent qui garde une URL mais pas une
  clé : `server/lm-ops-publish.sh` (`/etc/cron.d/lm-ops-publish`, chaque
  minute) écrit `summary`, `status`, `traffic 15`, `db`, `cron` et
  `alerts` — jamais de journal — dans `/opt/supabase/ops/<jeton>/status.txt`,
  que Caddy sert à `https://db.fongue.net/ops/<jeton>/status.txt` sans liste
  de dossier. Le bloc `summary` ouvre le rapport, une clé par ligne, pour une
  veille qui juge par règles : `generated_epoch` (un rapport de plus de cinq
  minutes est périmé), `services_unhealthy` (`none`, un conteneur sans
  contrôle de santé comptant pour sain tant qu'il tourne),
  `http_auth_health` (401 attendu), `disk_used_pct` (alerte à 85),
  `cron_last_run_failed` (dernière exécution de chaque tâche active), et la
  dernière sauvegarde. Le jeton est dans `/etc/lm-ops-token`, hors du
  dossier servi ; `lm-ops-publish --rotate` en tire un autre, et l'ancienne
  URL répond 404 dès ce passage (seul le dossier du jeton courant reste).
  Le 18 décembre, le jeton a été changé pour la veille horaire, rangée dans
  son coffre ; la nouvelle URL se lit sur le serveur, jamais dans un journal :
  `ssh -i ~/.ssh/lettre-minute root@89.234.181.125 'echo https://db.fongue.net/ops/$(cat /etc/lm-ops-token)/status.txt'`.

## Chiffres du jour en HTTPS

Pour un tableau de bord tenu par un agent qui n'a qu'un navigateur et un
coffre-fort de mots de passe : `https://db.fongue.net/ops/daily/`, une page de
connexion. `server/lm-daily-counts.sh` (`/etc/cron.d/lm-daily-counts`, chaque
heure) y écrit des comptes par jour depuis le 1er décembre 2026, jamais un
identifiant ni un nom de joueur. En ligne depuis le 28 décembre 2026.

- **Aucun secret dans une adresse ni dans un journal** : les chiffres sont
  publiés chiffrés (`jours.enc`, AES-256, clé tirée du mot de passe par PBKDF2)
  et `server/lm-daily-counts.html` les déchiffre dans le navigateur. Le mot de
  passe n'est jamais envoyé, et Caddy n'a rien à vérifier. Le fichier chiffré
  étant public, tout tient au mot de passe : 192 bits tirés au hasard, jamais un
  mot choisi. L'identifiant (`instinct`) n'est là que pour le coffre.
- **Définitions** (`server/lm-daily-counts.sql`), jours de Bruxelles :
  `solo` = `runs` hors test, datées de quand elles ont été jouées ; `nouveaux` =
  première partie du compte ; `robots` = la part des robots maison, **comprise**
  dans les totaux solo et seule à remplir `non_attribuee` ; `duel` = tables
  créées ce jour-là et joueurs humains assis à l'une d'elles ;
  `classe_differe` = parties des files classées en différé, qui ne créent
  aucune table et ne disent pas leur plateforme. Un joueur vu sur deux
  plateformes compte dans chacune : la ventilation des joueurs ne s'additionne pas.
- **Et aussi** : `retention` (nouveaux du jour, par plateforme de leur première
  partie, revenus exactement à J+1 ou J+7 ; `null` tant que ce jour n'est pas
  passé), `langues` (celle des mots trouvés : une partie sans mot est
  `inconnue` ; sans les robots), `moderation` (mots à ajouter seulement ;
  `proposes` compte les envois des joueurs, `traites` et `en_attente` les mots,
  réserve comprise), l'attente entre la création et le lancement d'une table,
  `defis` (chaque défi a son lien dès sa création, un joueur n'a qu'un lien
  d'ami : « créé » ne dit pas « partagé »), `envois` (par jour de réception ;
  le 25 décembre 2026 compte la reprise de 3 194 parties).
- **Les parties refusées** ne laissent aucune ligne en base :
  `server/lm-refused-runs.py` compte les réponses du journal de Caddy, heure par
  heure, dans `/var/lib/lm-refused-runs.json` (120 jours, ni adresse ni joueur).
  Rien avant le 28 décembre 2026 ; un jour n'est complet qu'à 24
  `heures_relevees`. Une partie que le client n'a jamais pu envoyer n'y est pas.
- **Les mots refusés les plus proposés** (`server/lm-refused-words.sql`, trente
  jours) demandent trois joueurs au moins : un mot tapé par un seul peut nommer
  quelqu'un.
- **Un jour passé bouge encore** : une partie jouée hors ligne arrive jusqu'à
  quatorze jours plus tard. Relire les quatorze derniers jours, pas la veille seule.
- **Ce que la base ne voit pas** : un invité des portails n'a pas de compte et
  n'envoie aucune partie ; les chiffres d'un portail sont donc plus hauts.
- **Quelle base fait foi** : celle du serveur, pour tous les jours, celle
  d'avant comprise (la copie du 18 décembre a tout emporté). Le projet hébergé
  la recouvre : ne jamais additionner. N'y restent que 134 tables de duel des
  18 au 21 décembre (34, 43, 49, 8), jamais reprises, et quelques parties.
- **Le mot de passe** est dans `/etc/lm-daily-password`.
  `lm-daily-counts --rotate` en tire un autre, `--revoke` ferme tout. Qui a
  gardé un ancien `jours.enc` et l'ancien mot de passe relit ces jours-là, rien
  de plus.

Installer, depuis la racine du dépôt (`lm-ops-publish` d'abord : sa version
du 18 décembre efface le dossier `daily` chaque minute) :

```sh
H=root@89.234.181.125; K=~/.ssh/lettre-minute
scp -i $K server/lm-ops-publish.sh $H:/usr/local/bin/lm-ops-publish
scp -i $K server/lm-daily-counts.sql server/lm-daily-counts.html server/lm-refused-words.sql server/lm-refused-runs.py $H:/usr/local/share/
scp -i $K server/lm-daily-counts.sh $H:/usr/local/bin/lm-daily-counts
ssh -i $K $H 'chmod 755 /usr/local/bin/lm-ops-publish /usr/local/bin/lm-daily-counts
  echo "20 * * * * root /usr/local/bin/lm-daily-counts >/dev/null 2>&1" > /etc/cron.d/lm-daily-counts
  lm-daily-counts --rotate'
```

Pour une mise à jour, finir par `lm-daily-counts` seul : `--rotate` changerait
le mot de passe rangé dans le coffre de l'agent.

Copier le mot de passe sans l'afficher :
`ssh -i ~/.ssh/lettre-minute root@89.234.181.125 'tr -d "\n" < /etc/lm-daily-password' | pbcopy`.

## Lecture SQL pour une session cloud

`https://agent.fongue.net/query` (`server/agent/`) : une session Claude Code
dans le cloud n'a ni la clé SSH ni de quoi parler à Postgres ; elle envoie une
requête SQL en HTTPS et reçoit du JSON. Un PostgREST à part (`/opt/lm-agent`,
projet compose `lm-agent`), son propre secret, le rôle `lm_agent`.

- **Ce qu'il lit** : la liste de `server/agent/role.sql` (parties et mots,
  profils, liens CrazyGames, défi du moment, défis sans leur code, files
  classées, classements, réglages), sans RLS. Jamais `auth`, donc ni e-mail ni
  IP. Une table de plus s'ajoute aux deux listes du fichier, puis
  `install.sh`.
- **Ce qui le tient** : transaction en lecture seule, `SELECT` seulement, 20 s
  par requête, 5 000 lignes (`truncated` dit s'il en manque), deux connexions.
  L'installation s'arrête si le rôle peut lire une table hors de la liste.
- **`pg_net` n'est plus ouvert à tous** : ses tables l'étaient, et ses requêtes
  en attente portent le secret des fonctions Edge. Les rôles de Supabase
  gardent leur accès par leur nom ; une mise à jour de `pg_net` peut le
  rouvrir, et l'installation suivante le referme.
- **Un nom à lui** : le jeton est ajouté par le proxy de l'environnement cloud
  à toute requête vers l'hôte ; sur `db.fongue.net`, il prendrait la place de
  la session des joueurs du jeu lancé en cloud.

Installer, depuis le Mac, à la racine du dépôt :

1. Cloudflare, zone `fongue.net`, DNS : un enregistrement A `agent` →
   `89.234.181.125`, « DNS only » comme `db`. Sans lui, l'entrée générique
   `*.fongue.net` répond à sa place et Caddy n'obtient pas de certificat.
2. `sh server/agent/install.sh` : il vérifie ce que la porte refuse, puis
   affiche un jeton valable un an.
3. Le jeton va dans les « Network secrets » de l'environnement cloud : hôte
   `agent.fongue.net`, en-tête `Authorization`, préfixe `Bearer`. Jamais dans
   une conversation ni dans le dépôt.
4. Depuis une session cloud : `sh server/agent/check.sh`.

Relancer `install.sh` change le jeton, l'ancien ne valant plus rien ;
`install.sh --remove` retire tout. Les requêtes laissent une ligne dans
`/data/agent.log` du conteneur Caddy, sans le jeton ni le SQL.

## Réglages posés à la main sur le serveur

- **Le contrôle de santé de PostgREST** (`volumes/api/envoy/cds.yaml`, cluster
  `rest`) : `http_health_check: path: /` faisait relire tout le schéma toutes
  les cinq secondes, le premier poste de la base. Le remplacer par
  `tcp_health_check: {}`, puis `docker compose restart api-gw`. Le fichier
  vient de Supabase : `update.sh` peut le remettre, à revérifier après chaque
  mise à jour. Ne pas fermer plutôt la description de PostgREST : le contrôle
  sur `/` échouerait et Envoy couperait le jeu.

## Historique dans Grafana

Les compteurs d'Alloy (`server/alloy/lm-queries.yaml`) sont des instantanés :
leurs séries ne commencent qu'à la mise en route d'Alloy. L'historique d'avant
(et de toujours) se lit directement dans la base, par la source de données
PostgreSQL de Grafana.

1. **Créer le rôle et les vues** (à la main, une fois ; la migration ne le
   fait pas, un rôle n'a rien à faire dans `supabase/migrations/`) :
   `server/grafana-history.sql`, avec le mot de passe en variable `pw` (la
   commande est en tête du fichier). Le rôle `grafana_history` ne lit que le
   schéma `grafana_history` : totaux par jour, jamais une ligne, un
   identifiant de joueur ni un e-mail. `statement_timeout` de 20 s, cinq
   connexions au plus.
2. **Joindre la base sans ouvrir le port** : Private Data Source Connect de
   Grafana Cloud (un agent `pdc` sur le serveur, sortant seulement), ou, à
   défaut, un tunnel SSH depuis une machine qui fait tourner Grafana. Jamais
   le 5432 ouvert sur Internet.
3. **Source de données** PostgreSQL : hôte `127.0.0.1:5432` vu du serveur
   (ou de l'agent), base `postgres`, utilisateur `grafana_history.<tenant>`
   (le même suffixe que celui de `postgres.<tenant>` : on passe par Supavisor),
   TLS selon le chemin, version 17.
4. **Panneaux** (« Time series », format *Time series*) :
   - parties par jour et plateforme :
     `select day as time, platform, runs from grafana_history.runs_daily where $__timeFilter(day) order by 1`
   - joueurs actifs par jour :
     `select day as time, dau from grafana_history.players_daily where $__timeFilter(day) order by 1`
   - comptes créés :
     `select day as time, kind, accounts from grafana_history.accounts_daily where $__timeFilter(day) order by 1`
   - duels : `select day as time, kind, created, finished from grafana_history.duels_daily where $__timeFilter(day) order by 1`

   Pour des semaines ou des mois, sommer côté SQL
   (`date_trunc('week', day)`) plutôt que de tirer des milliers de points.
5. **Tableau de bord prêt à importer** : `server/grafana/history-dashboard.json`
   (Dashboards → New → Import, puis choisir la source PostgreSQL de
   l'étape 3). Six panneaux sur 90 jours : parties, joueurs actifs, comptes,
   duels, mots et score moyen par jour. La pile Grafana Cloud est
   `beigebalcony3406.grafana.net` ; sa période d'essai gratuite est limitée
   (vérifier la date dans le portail).
