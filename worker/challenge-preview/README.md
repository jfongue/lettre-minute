# Aperçu des défis (Cloudflare Worker)

Le lien d'un défi ouvert (0133) montre dans WhatsApp, Discord, Telegram,
Messenger ou iMessage le titre **« Viens jouer à Lettre Minute avec
Jérémy »**, dans la langue du défi, sous l'image du jeu dans cette langue
(`invite/card-<langue>.png` du site). La page `invite.html` du site statique ne peut pas le faire : ces robots
ne lisent aucun script. Sans le Worker, le lien mène donc à une copie de la page
par langue (`invite.<langue>.html`, `scripts/invite-pages.ts`), dont l'aperçu
suit la langue du défi mais ne nomme personne. Et une fonction Edge Supabase ne convient pas : `supabase.co` sert
son HTML en `text/plain`.

**Le Worker ne lit aucun serveur.** Le nom du joueur qui partage et la langue
voyagent dans le lien (`/defi/<CODE>?de=Jérémy&l=fr`, `challengeUrl` dans
`src/state/challengeLink.ts`) : un lien envoyé dans mille discussions ne coûte
rien à Supabase. Pas de score ni de classement dans l'aperçu, donc : c'est la
page d'invitation qui les lit, une fois ouverte par une personne.

## Ce qu'il fait

| Requête | Réponse |
|---|---|
| `/defi/<CODE>` par une personne | 302 vers `INVITE_URL?d=<CODE>` : la page d'invitation, qui envoie chaque appareil vers l'app, le Play Store ou CrazyGames |
| `/defi/<CODE>?de=…&l=…` par un robot d'aperçu (`isCrawler`) | la page Open Graph : titre avec le nom, description du jeu, image `invite/card-<langue>.png` |
| sans `de`, ou un joueur anonyme | « Viens jouer à Lettre Minute » |
| `l` absent ou inconnu | l'aperçu en anglais |

`/d/<CODE>`, `/<CODE>`, `?d=` et `?defi=` sont acceptés aussi. Le nom est
nettoyé comme dans l'app (`sharerName` / `fromOf` : 24 caractères, ni
contrôle ni chevrons) et échappé dans la page. Page en cache un jour : elle ne
dépend que de son adresse.

- `src/preview.ts` : routes, robots, textes des sept langues, page — pur, testé
  par la suite principale (`npx vitest run worker`), qui vérifie aussi que les
  noms du jeu suivent `src/i18n/`.
- `src/index.ts` : le Worker, sans dépendance.

## Vérifier sans déployer

```bash
cd worker/challenge-preview && npm install
```

```bash
npm run check
```

`npx wrangler dev` sert le Worker en local ;
`curl -A WhatsApp/2 'localhost:8787/defi/<CODE>?de=Jérémy&l=fr'` montre la page
d'un robot.

## Déployer (à faire par Jérémy)

1. **Domaine : `defi.fongue.net`.** `fongue.net` est déjà chez Cloudflare
   (ses NS), et le site du jeu y vit (`minute.fongue.net`, relayé par `worker/site`).
   `wrangler.toml` déclare `defi.fongue.net` en *Custom Domain* : le
   déploiement crée lui-même l'enregistrement DNS et le certificat. Le joker
   proxifié `*.fongue.net` qui existe déjà ne gêne pas, un nom explicite passe
   avant lui.
2. `INVITE_URL` pointe vers `https://minute.fongue.net/invite.html`, l'adresse
   que GitHub Pages sert.
3. `npx wrangler login`, puis `npm run deploy`. Aucun secret.
4. Vérifier : `curl -A WhatsApp/2 'https://defi.fongue.net/defi/<CODE>?de=Jérémy&l=fr'`,
   puis un message à soi-même.
5. **Seulement ensuite**, mettre `VITE_CHALLENGE_LINK_BASE=https://defi.fongue.net`
   dans `.env.local` et reconstruire l'app : `challengeUrl` partage alors
   `https://defi.fongue.net/defi/<CODE>?de=<nom>&l=<langue>`. Sans la variable, le lien reste
   `invite.<langue>.html?d=<CODE>` (`invite.html` en français). Un lien déjà partagé dans l'une ou l'autre forme
   continue de marcher. CrazyGames n'est pas concerné : son lien est celui du
   portail (`host.challengeLinks`).
