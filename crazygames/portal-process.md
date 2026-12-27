# Conduire le portail développeur CrazyGames, pas à pas

Procédure relevée le 2 décembre 2026 en soumettant **Nightwardens** (jeu HTML5,
SDK v3) de bout en bout, avec Claude qui pilotait le portail dans Chrome
(extension Claude in Chrome). Ce fichier complète `README.md` (le build et les
exigences) et `submission.md` (les réponses à coller) : il dit **comment le
portail se comporte**, ce qui bloque, et ce que seul un humain peut faire.
Il vaut pour une première soumission comme pour une nouvelle version
(« Submit new version » sur la fiche du jeu, même parcours en 4 étapes).

## Ce qu'il faut avoir avant d'ouvrir le portail

| Élément | Exigence vérifiée sur le portail |
|---|---|
| Build | dossier décompressé, `index.html` à la racine — **le portail refuse les zips** (« Archive files are not supported ») |
| Couvertures | 1920×1080, 800×1200, 800×800, JPG ou PNG — toutes trois **obligatoires** |
| Vidéos | paysage **et** portrait, MP4 ou MOV, 20 s max — **désormais obligatoires** (« Preview videos * »), contrairement à ce que dit `README.md` |
| Vidéo portrait | **2:3, 1080×1620** — un 1080×1920 (9:16) est refusé : « Incorrect video dimensions (1080x1920). Please upload a 2:3 portrait video » |
| Textes | catégorie, ≤ 5 tags pris dans la liste du portail, description, contrôles, outils utilisés |

Recadrer une vidéo 9:16 en 2:3 sans rien perdre, si le contenu tient entre
y = 150 et y = 1770 :

```bash
ffmpeg -i in-9x16.mp4 -vf "crop=1080:1620:0:150" -c:v libx264 -pix_fmt yuv420p -crf 20 -movflags +faststart -an out-2x3.mp4
```

Convertir une capture WebM en MP4 (le portail n'accepte pas le WebM) :

```bash
ffmpeg -i loop.webm -c:v libx264 -pix_fmt yuv420p -crf 20 -movflags +faststart -an landscape.mp4
```

## Étape 0 — « Before you submit » (nouveau jeu seulement)

Six cases à cocher avant d'avoir le formulaire : chargement < 20 s dans
Chrome, testé sur mobile, anglais par défaut, première minute claire, testé
par quelqu'un d'autre, jeu original dont on détient les droits. Ce sont des
**déclarations du développeur** : un agent ne les coche qu'avec son accord
explicite.

## Étape 1 — Upload

- Nom, moteur (HTML5), puis la zone « Upload files » apparaît.
- **Le dépôt du build est le seul geste qu'un agent ne peut pas faire** :
  l'outil d'envoi de fichiers de Claude in Chrome plafonne à ~10 Mo par envoi
  et ne transmet pas l'arborescence (`assets/…` serait aplati). Le
  développeur glisse le **contenu** du dossier (Cmd+A dans le Finder, pas le
  dossier lui-même, sinon `index.html` n'est plus à la racine).
- Pour remplacer un build : « Delete all files » (jamais « Discard draft »,
  qui jette tout le brouillon), puis glisser le nouveau.
- Vérifier le dépôt sans tout faire défiler à l'œil : la liste est
  virtualisée ; un script qui fait défiler son conteneur et collecte les noms
  donne le compte exact, à comparer avec `find <dossier> -type f | wc -l`
  (un `.DS_Store` créé par le Finder compte aussi).
- « Does your game save progress? » → **Data Module** (c'est « Progress
  Save »). Cocher « supports mobile devices » fait apparaître « Mobile
  orientation ». « Supports CrazyGames muting audio through SDK » : à cocher
  si le jeu écoute `game.settings.muteAudio` — le QA le détecte de toute façon
  (« Mute audio support »).
- **Rien n'est enregistré tant qu'on n'a pas cliqué « Save » / « Go to QA »** :
  fermer l'onglet avant fait tout perdre. Le bouton reste grisé pendant
  l'envoi.

## Étape 2 — QA

- « Go to QA » ouvre l'aperçu `crazygames.com/<langue>/preview/…?qaTool=true`
  dans l'onglet. Panneau de droite : Requirements, **Log** (appels SDK
  horodatés), **Warnings**.
- « Load time » est mesuré **jusqu'au premier `gameplayStart`** : il inclut
  le temps passé dans les menus. Lire le vrai chargement dans le Log
  (`sdkInit` → `gameLoaded`).
- « First gameplay start » reste « No (automatic) » tant qu'on n'a pas lancé
  une partie dans l'aperçu : jouer jusqu'au premier `gameplayStart` avant
  « Continue ».
- QA Settings utiles : **Throw SDK Error** (le jeu doit rester jouable, sans
  sauvegarde cloud), Relaunch, Include test ads.
- « Continue » ouvre `developer.crazygames.com/qa-continue/…` avec la
  checklist. **Ne jamais recharger cette page** : « Failed to retrieve QA
  results » → « Restart preview » et tout refaire.
- Checklist : 2 contrôles automatiques, 8 réponses Yes/No (gameplay start
  correct, règles de gameplay, tous les domaines, navigateurs, **mobile**,
  pas de pub externe, pas de connexion externe, mention CGU/confidentialité
  ou N/A), puis « I confirm that these results are correct ». Le mobile et les
  domaines ne se vérifient pas depuis un poste : réponse du développeur, ou
  « Show QR » pour tester sur téléphone.

- Réponses données pour la 1.13.0 (27/12/2026), à reprendre telles quelles
  tant que le jeu ne change pas sur ces points : Oui partout, sauf « Terms &
  Conditions / Privacy Policy », « retains friends in a lobby », « chat » et
  « disableChat » en N/A. Scénarios de pub, à relire dans le code avant de les
  recopier (`MIDGAME_BREAKS`, `showRewarded`, `showBanner` ; la réponse de la
  1.10.8 disait à tort « ni pub récompensée ni bannière ») : midgame sur les
  boutons qui mènent au jeu, après la 2e partie finie de la session puis toutes
  les trois (5e, 8e, 11e…), jamais en partie ni juste après une pub
  récompensée ; récompensée au choix du joueur (trois réponses cachées de plus,
  un essai de plus au défi du moment, la partie derrière un score) ; bannière
  320×50 sur les écrans qui closent une partie, jamais en jeu ; une pub absente
  ou bloquée laisse le jeu continuer.
- Pour une mise à jour après le Full Launch, « Continue » envoie directement en
  vérification (jusqu'à 48 h) : pas d'étapes Details ni Submit.
- L'aperçu joue sur le vrai compte connecté : une partie seule suffit au
  `gameplayStart` et à `submitScore` ; ne pas y prendre la tentative du jour au
  défi du moment (`ranksOnBoards` est testé dans `session.test.ts`).

## Étape 3 — Details

- Repart **vide** à chaque nouvelle version : tout ressaisir.
- Catégorie : liste fermée (.io, Action, Adventure, Arcade, Beauty, Board,
  Card, Clicker, Driving, Puzzle, Shooting, Simulation, Sports, Strategy,
  Trivia, Word).
- Tags : **liste fermée de 115 tags**, 5 max ; un tag absent (« roguelite »,
  « auto battler », « fantasy »…) ne se crée pas. Prévoir des équivalents.
- « Which tools did you use? » (obligatoire) : ChatGPT, Claude, Gemini, Grok,
  DeepSeek, GitHub Copilot, Cursor, Lovable, Bolt, Replit, Rosebud AI,
  Midjourney, Other, None.
- Description et contrôles : éditeurs riches (Quill), anglais seul, pas de
  HTML.
- Couvertures et vidéos : un champ fichier chacun (l'outil d'envoi de
  l'agent suffit, tout est < 10 Mo). Une vidéo refusée affiche un toast
  rouge et laisse la zone vide.
- « Save and continue to last step » refuse tant qu'un champ obligatoire
  manque (« Please check if all the mandatory fields marked with * are
  filled ») — et **n'enregistre alors rien** de la page.

## Étape 4 — Submit

Deux cases puis « Submit for approval » :

1. « I agree to the Terms & Conditions of the Developer Portal » —
   [conditions du 14/04/2026](https://files.crazygames.com/documents/developer_terms_20260414.pdf) ;
2. « My game is appropriate for players aged 12+ and meets the criteria for
   the PEGI 12 rating ».

Ce sont des engagements juridiques : un agent les montre au développeur et
attend son « oui » avant de cocher. Points clés des conditions (lues en
entier le 2/12/2026) : rémunération seulement en Full Launch, au trafic et
aux pubs, versée au-delà de 100 € et perdue après 24 mois non réclamée ;
licence non exclusive, mondiale, gratuite (hébergement, adaptation
technique, pubs, promotion sans accord préalable) ; exclusivité web
facultative (+50 % pendant 2 mois) ; durée 1 an après la Full Launch,
renouvelable, préavis d'un mois, et le portail peut garder le jeu un an après
la fin ; le développeur garantit tous les droits et indemnise en cas de
litige de propriété intellectuelle ; mises à jour livrées au portail au plus
tard en même temps qu'ailleurs ; droit belge, tribunaux de Louvain.

Après l'envoi, la fiche du jeu passe en **AWAITING REVIEW** (« Waiting for
review »), avec le Game ID et l'historique des builds.

## Pièges de pilotage relevés

- Les menus déroulants du portail (MUI) : cliquer l'option par script
  (`[role=option]` dont le texte correspond, `.click()`) est plus sûr qu'un
  clic à coordonnées, la liste défilant d'elle-même.
- Les éditeurs Quill : cliquer **dans** `.ql-editor` avant de taper ; sinon
  la frappe part au document, et chaque espace fait défiler la page.
- Le PDF des conditions ne se lit pas par une simple récupération web
  (flux compressés) ; en local, PDFKit le fait :
  `swift -e 'import PDFKit; print(PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1]))!.string ?? "")' terms.pdf`.
- Tester le build hors portail : servir le dossier sur `localhost` — le SDK v3
  y démarre en mode `local` (pubs simulées, journal en console, Data module
  dans `localStorage` sous `SDK_DATA_local`). Pour ce dépôt, c'est
  `npm run crazygames:harness`.
- Un rechargement de l'onglet ou un onglet sorti du groupe de Claude in
  Chrome fait perdre la main à l'agent : garder l'onglet du portail dans le
  groupe et ne pas le recharger entre deux étapes non enregistrées.

## Partage des rôles qui a marché

| Agent (Claude) | Développeur |
|---|---|
| vérifie le build (fichiers, appels SDK, pubs, connexion externe, liens) | coche les attestations de l'étape 0 |
| remplit l'étape 1, enregistre, lance le QA | **glisse le dossier du build** dans le portail |
| joue dans l'aperçu, relit Log et Warnings, teste « Throw SDK Error » | répond aux contrôles qu'on ne vérifie pas d'un poste (mobile, domaines) |
| remplit la checklist avec les réponses validées | valide ces réponses |
| remplit Details, envoie couvertures et vidéos, adapte le format d'une vidéo refusée | fournit couvertures et vidéos |
| résume les conditions et s'arrête avant « Submit » | accepte conditions et PEGI 12, autorise l'envoi |
