# Travailler depuis Claude Code dans le cloud

Une session lancée sur claude.ai/code (environnement « Cloud LM ») part d'un
clone neuf du dépôt public : rien de ce que le Mac garde hors de git n'y est.
`scripts/cloud-setup.sh` le rebâtit depuis les **variables de
l'environnement cloud** ; le hook `SessionStart` de `.claude/settings.json` le
lance au démarrage, et seulement dans le cloud (`CLAUDE_CODE_REMOTE`).

## Réglages de l'environnement

Dans claude.ai/code → environnement « Cloud LM » → modifier :

- **Accès réseau** : complet (Supabase, API Play, dl.google.com, npm, apt).
- **Variables** : celles ci-dessous, au format `.env`. Une variable absente
  ferme seulement ce qui en dépend ; le script le dit.

| Variable | Ce qu'elle rebâtit | D'où la tirer sur le Mac |
|---|---|---|
| `VITE_*` (toutes) | `.env.local`, tel quel | les lignes de `.env.local` |
| `ANDROID_KEYSTORE_BASE64` | la clé d'upload | `base64 -i <fichier storeFile de android/keystore.properties>` |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | `android/keystore.properties` | ce même fichier |
| `GOOGLE_SERVICES_JSON_BASE64` | `android/app/google-services.json` | `base64 -i android/app/google-services.json` |
| `PLAY_SERVICE_ACCOUNT_JSON` | la clé Play de `scripts/play-release.ts` (`PLAY_KEY`) | `base64 -i ~/cles/lettre-minute-play.json` |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` | la CLI Supabase liée au projet | un jeton de supabase.com/dashboard/account/tokens ; `cat supabase/.temp/project-ref` |
| `CLAUDE_LOCAL_MD_BASE64` | `CLAUDE.local.md`, la méthode de travail hors git | `base64 -i CLAUDE.local.md` |

Dans l'environnement « Projet », partagé avec d'autres jeux, chacune se préfixe
`LM_` (`LM_VITE_SUPABASE_URL`, `LM_ANDROID_KEYSTORE_BASE64`…) : les mêmes noms y
serviraient à deux projets. Une session ouverte sur plusieurs dépôts ne lance pas
le hook `SessionStart` : y lancer `bash scripts/cloud-setup.sh` d'abord.

`base64 -i … | pbcopy` met la valeur dans le presse-papiers. À refaire
quand `CLAUDE.local.md` ou `.env.local` change.

## Ce que la session sait faire

- **Toujours** : `npm ci`, `npm run check`, le serveur
  de dev, commits et push de la branche de la session.
- **`scripts/cloud-setup.sh chrome`** : un Chromium, exporté dans `CHROME`, que
  `crazygames:check`, `crazygames:flows` et les rendus de captures prennent à
  la place du Chrome de macOS.
- **`scripts/cloud-setup.sh android`** : JDK 21 et SDK Android, pour
  `android:bundle` et `android:release` (toujours sur accord, comme sur le Mac).
- **Lire la base de production**, une fois `agent.fongue.net` installé et son
  jeton posé (`docs/self-hosting.md`, « Lecture SQL pour une session cloud ») :
  `curl -sS -H 'content-type: text/plain' --data-binary @requete.sql https://agent.fongue.net/query`.

## Ce qui reste au Mac

- `web:publish` pousse `gh-pages` : le proxy git du cloud n'autorise en
  général que la branche de la session.
- Le téléversement CrazyGames (dossier sur le portail) et `group:invites`
  (Chrome connecté au compte Google).
