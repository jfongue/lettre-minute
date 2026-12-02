# Aperçu des défis (Cloudflare Worker)

Le lien d'un défi ouvert (0131) montre dans WhatsApp, Discord, Telegram,
Messenger ou iMessage une carte **propre à ce défi** : « Jérémy te défie ·
4 321 pts à battre », les catégories en description, et une image 1200 × 630
dessinée pour lui (palette papier du jeu, formes de l'affiche, score, nom,
catégories). La page `invite.html` du site statique ne peut pas le faire :
ces robots ne lisent aucun script, ses balises Open Graph sont donc les mêmes
pour tous les défis. Et une fonction Edge Supabase ne convient pas :
`supabase.co` sert son HTML en `text/plain`.

## Ce qu'il fait

| Requête | Réponse |
|---|---|
| `/defi/<CODE>` par une personne | 302 vers `INVITE_URL?d=<CODE>` : la page d'invitation, qui envoie chaque appareil vers l'app, le Play Store ou CrazyGames, comme avant |
| `/defi/<CODE>` par un robot d'aperçu (`isCrawler`) | la page Open Graph du défi, dans la langue du défi (celle de son créateur) |
| `/defi/<CODE>.png?v=…` | l'image ; `v` change avec le score et le nombre de joueurs, pour que les messageries qui gardent une image par adresse la redemandent |
| code inconnu | page générique, image `invite-card.png` du site |

`/d/<CODE>`, `/<CODE>`, `?d=` et `?defi=` sont acceptés aussi. Le défi se lit
par `challenge_preview` (0131) sur l'endpoint REST public, sous la clé `anon`,
comme `invite.html`. Page en cache 5 min, image 1 h (Cache API du Worker).

- `src/preview.ts` : routes, robots, textes des sept langues, page — pur, testé
  par la suite principale (`npx vitest run worker`).
- `src/card.ts` : l'arbre de l'image (satori) et son rendu PNG (resvg).
- `src/names.json` : noms du jeu et des catégories par langue, copiés de
  `src/i18n/` pour ne pas embarquer l'i18n du jeu. `src/names.test.ts` échoue
  dès qu'un libellé change : `npx vitest run worker -u` le régénère.
- `fonts/` : Jost 500 et 700 en WOFF (latin, latin-ext ; OFL), satori ne lit
  pas le WOFF2.

**satori reste en 0.32.0** : à partir de 0.33 il charge harfbuzzjs par
`import.meta.url`, qui n'existe pas dans un Worker (`Cannot read properties of
undefined (reading 'href')`). Le bundle pèse ~1,2 Mo compressé, sous la limite
de 3 Mo du plan gratuit.

## Vérifier sans déployer

```bash
cd worker/challenge-preview && npm install
```

```bash
npm run check
```

```bash
npm run render -- fr
```

`render` écrit `out/card.png` depuis Node. `npx wrangler dev --var
SUPABASE_URL:<url> --var SUPABASE_ANON_KEY:<clé>` sert le Worker en local ;
`curl -A WhatsApp/2 localhost:8787/defi/<CODE>` montre la page d'un robot.

## Déployer (à faire par Jérémy)

1. **Domaine : `defi.fongue.net`.** `fongue.net` est déjà chez Cloudflare
   (ses NS), et le site du jeu y vit (`minute.fongue.net`, `public/CNAME`).
   `wrangler.toml` déclare `defi.fongue.net` en *Custom Domain* : le
   déploiement crée lui-même l'enregistrement DNS et le certificat. Le joker
   proxifié `*.fongue.net` qui existe déjà ne gêne pas, un nom explicite passe
   avant lui.
2. `INVITE_URL` pointe vers `https://minute.fongue.net/invite.html`, l'adresse
   que GitHub Pages sert.
3. Les secrets, une fois :

   ```bash
   npx wrangler secret put SUPABASE_URL
   ```

   ```bash
   npx wrangler secret put SUPABASE_ANON_KEY
   ```

   Si le serveur déménage (`public/backend.json`), mettre à jour `SUPABASE_URL`.
4. `npx wrangler login`, puis `npm run deploy`.
5. Vérifier un vrai code : `curl -A WhatsApp/2 https://defi.fongue.net/defi/<CODE>`,
   puis le débogueur de partage de Facebook ou un message à soi-même.
6. **Seulement ensuite**, mettre `VITE_CHALLENGE_LINK_BASE=https://defi.fongue.net`
   dans `.env.local` et reconstruire l'app : `challengeUrl` partage alors
   `https://defi.fongue.net/defi/<CODE>`. Sans la variable, le lien reste
   `invite.html?d=<CODE>`. Un lien déjà partagé dans l'une ou l'autre forme
   continue de marcher. CrazyGames n'est pas concerné : son lien est celui du
   portail (`host.challengeLinks`).
