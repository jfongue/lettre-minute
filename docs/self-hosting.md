# Quitter l'hébergement Supabase : le serveur à soi

Plan de bascule du jeu, de Supabase hébergé (`zyasesfwzcglvijglffq.supabase.co`)
vers Supabase auto-hébergé sur un VPS à nous. Rédigé le 18 décembre 2026,
une fois le serveur monté et la copie répétée ; rien n'a encore basculé.

## Ce qui existe déjà

- **Le serveur** : PulseHeberg CLASSIC-8 (8 vCPU, 8 Go, 120 Go NVMe,
  Marseille), service #90160, 11 € par mois sans engagement. Ubuntu 24.04,
  `root@89.234.181.125`, clé `~/.ssh/lettre-minute` du Mac seulement.
- **Durci** : SSH par clé seule ; pare-feu ufw ouvert à 22 (limité : plus de
  six connexions en trente secondes refusent la suivante), 80 et 443 ;
  fail2ban ; correctifs de sécurité automatiques ; swap de 4 Go ; heure de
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
  Une restauration a rendu les mêmes comptes que la base.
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

- **Le secret JWT** du projet hébergé (tableau de bord Supabase, Project
  Settings, JWT Keys, *Legacy JWT secret*), la clé anon et la clé
  service_role. Les mettre dans `/opt/supabase/.env` (`JWT_SECRET`,
  `ANON_KEY`, `SERVICE_ROLE_KEY`), puis régénérer les clés asymétriques
  (`sh /opt/supabase-src/docker/utils/add-new-auth-keys.sh --update-env >/dev/null`).
  La clé anon des apps reste ainsi valable sans rien changer.
- **Les jetons en cours** : le projet hébergé signe aujourd'hui ses jetons
  de session en ES256 (`/auth/v1/.well-known/jwks.json`), d'une clé privée
  qu'on ne peut pas exporter. Ajouter sa clé **publique** à `JWT_JWKS` du
  serveur, sinon chaque joueur connecté reçoit des 401 jusqu'à l'expiration
  de son jeton (une heure) au lieu de passer sans le voir. Les jetons de
  rafraîchissement, eux, sont des lignes de `auth.refresh_tokens` : la copie
  les emporte.
- **L'authentification** (`/opt/supabase/.env`, service `auth`) :
  - Google, connexion par jeton d'identité (`signInWithIdToken`) :
    `GOTRUE_EXTERNAL_GOOGLE_ENABLED=true` et les identifiants client du projet
    Google Cloud « LettreMinute », à relever dans le tableau de bord Supabase
    (Authentication, Providers, Google) ;
  - e-mail et mot de passe, confirmation automatique comme aujourd'hui
    (`mailer_autoconfirm`), comptes anonymes (déjà ouverts) ;
  - l'e-mail de réinitialisation du mot de passe (`resetPasswordForEmail`,
    code à six chiffres lu par `verifyOtp`) : il part par Brevo depuis
    `noreply@minute.fongue.net` (domaine authentifié, DKIM et DMARC dans
    Cloudflare) — `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`,
    `SMTP_USER=c955cc001@smtp-brevo.com`, `SMTP_PASS` la clé SMTP
    « Supabase Lettre Minute » (Brevo, SMTP et API), `SMTP_ADMIN_EMAIL`
    l'expéditeur, `SMTP_SENDER_NAME=Lettre Minute`, et le modèle
    « Reset password » du tableau de bord, qui affiche `{{ .Token }}` et
    jamais de lien (`MAILER_TEMPLATES_RECOVERY`, ou le même HTML servi par
    Caddy). Le blocage des IP de Brevo reste coupé pour les clés SMTP tant
    que Supabase hébergé envoie ; une fois sur le serveur, il peut se
    rallumer en n'autorisant que 89.234.181.125 et son IPv6. Sans SMTP, la
    réinitialisation ne part plus.
- **Les secrets des fonctions** dans `/opt/supabase/functions.env` :
  `FCM_SERVICE_ACCOUNT`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`,
  `PREMIUM_REDIRECT_URL` — ceux que `supabase secrets list` montre sur le
  projet hébergé, moins Lemon Squeezy, qui ne sert plus. `RESEND_API_KEY` et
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
   comptes qu'il affiche, qui doivent maintenant être égaux.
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
  qu'aucune donnée ne manque, puis se met en pause.
- Les migrations ne passent plus par `supabase db push --linked` : ouvrir un
  tunnel (`ssh -L 54322:127.0.0.1:5432 root@89.234.181.125`), puis
  `supabase db push --db-url "postgresql://postgres:<mot de passe>@127.0.0.1:54322/postgres"`.
  L'historique des migrations a été recopié, la commande sait ce qui manque.
  `supabase/README.md`, `CLAUDE.local.md` et la façade `worker/api` (dont la
  cible devient `db.fongue.net`, ou qui se retire) suivent.
- La sauvegarde de la nuit suivante se vérifie dans R2.
