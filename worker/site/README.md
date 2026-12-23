# minute.fongue.net (Cloudflare Worker)

Le site du jeu reste publié sur GitHub Pages (`npm run web:publish`, branche
`gh-pages`), mais **sans domaine personnalisé** : Pages le sert sous
`https://jfongue.github.io/lettre-minute/`, et ce Worker le relaie à la racine
de `minute.fongue.net`.

**Pourquoi.** Avec le domaine personnalisé, Pages répondait à
`jfongue.github.io/lettre-minute/backend.json` par un 301 vers
`minute.fongue.net` **sans `Access-Control-Allow-Origin`**. Aucun navigateur,
aucune WebView ni aucune iframe de portail ne suit une telle redirection : les
clients livrés, qui lisent cette adresse (`BACKEND_CONFIG_URL`), ne pouvaient
pas changer de serveur (`docs/cloudflare-migration.md`). Sans domaine, Pages
répond directement, avec `*`.

**À la racine, la page d'invitation**, qui mène à l'app Android et à
CrazyGames ; **le jeu est sous `/play`** (debug et dépannage, `/play#debug` pour
la planche). C'est `scripts/site-layout.ts` qui range ainsi la copie publiée :
le build, lui, garde le jeu dans `index.html`, que l'app Android ouvre. Une
adresse de la racine faite pour le jeu (`?defi=`, `?premium`, un fragment) y est
renvoyée.

- `src/site.ts` : adresses dans les deux sens, durée du cache de bord (60 s :
  une publication se voit dans la minute). Testé par la suite principale
  (`npx vitest run worker`).
- `src/index.ts` : le relais, GET et HEAD seulement.
- Les quatre pages du jeu (`index`, `google`, `invite`, `duel.html`) renvoient
  d'elles-mêmes vers `minute.fongue.net` quand on les ouvre sur
  `jfongue.github.io` (un `<script>` en tête de page) : le build les sert à la
  racine (`--base=/`), où leurs fichiers manqueraient. Les anciens liens — mail
  d'invitation, retour Premium, Google — y arrivent donc encore. Les pages de
  confidentialité, sans dépendance, marchent aux deux adresses.

## Vérifier sans déployer

```bash
cd worker/site && npm install && npm run check
npx wrangler dev --port 8798 --var ORIGIN:https://minute.fongue.net   # relaie le site actuel
```

## Bascule (à faire par Jérémy, d'un trait : le site est coupé une à deux minutes entre 2 et 3)

1. Dans Cloudflare, DNS de `fongue.net` : supprimer l'enregistrement
   `minute` (CNAME vers `jfongue.github.io`, non proxifié). Le domaine
   personnalisé du Worker ne se pose pas sur un nom qui en a déjà un.
   Le site est coupé à partir d'ici.
2. Fusionner dans `main` le commit qui retire `public/CNAME`, puis
   `npm run web:publish`. Dans GitHub, Settings → Pages : le domaine
   personnalisé doit avoir disparu (sinon, l'effacer là).
3. `cd worker/site && npx wrangler deploy` : DNS et certificat de
   `minute.fongue.net` sont créés par le déploiement.
4. Vérifier :
   ```bash
   curl -sI -H 'Origin: https://localhost' https://jfongue.github.io/lettre-minute/backend.json   # 200 et access-control-allow-origin: *
   curl -sI https://minute.fongue.net/invite.html                                                 # 200
   ```
   puis ouvrir `https://jfongue.github.io/lettre-minute/invite.html?d=TEST` :
   le navigateur doit arriver sur `minute.fongue.net/invite.html?d=TEST`.

Retour arrière : remettre `public/CNAME` (`minute.fongue.net`), publier,
supprimer le Worker et recréer l'enregistrement DNS d'origine.
