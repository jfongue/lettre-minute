# Lettre Minute sur CrazyGames

La version du jeu soumise à CrazyGames (https://developer.crazygames.com/submit),
sous le nom **Letter Minute**. C'est l'app elle-même (`src/App.tsx`), construite
en mode `crazygames`, sans le téléphone ni ses offres, derrière le SDK HTML5 v3
du portail. L'app Android et la version web ne changent pas : chaque différence
passe par l'hôte `crazyGamesHost` (`src/platform/crazygames.ts`), que seul ce
build choisit (`VITE_PLATFORM`, `src/platform/index.ts`), et Vite retire le code
mort — le build web ne contient ni le SDK ni ses appels.

Pour conduire le portail lui-même (dépôt du build, QA, Details, Submit, ce
qu'un agent peut faire ou non) : [`portal-process.md`](portal-process.md).

## Commandes

| Commande | Effet |
|---|---|
| `npm run crazygames:verify` | build, harnais sur un port libre, puis `check` et `flows` en une commande, une ligne par étape, journaux sous `.cache/crazygames-verify/` ; `--quick` (sans `flows`), `--sweep`, `--no-build`. C'est la vérification par défaut ; les commandes ci-dessous servent à creuser un échec |
| `npm run crazygames:build` | refusé si `main` manque à `HEAD` (`npm run release:status`), puis `tsc -b`, `vite build --mode crazygames` dans `dist-crazygames/` (`index.html` à la racine, chemins relatifs), zip dans `crazygames/lettre-minute-crazygames.zip`, puis contrôle des tailles contre les limites du portail |
| `npm run crazygames:harness` | sert `dist-crazygames/` sur http://localhost:5747 — le SDK y démarre en mode `local` (pubs simulées par un texte, journal dans la console) ; `/frame.html?size=desktop\|laptop\|small\|phone` (ou `?w=926&h=476`) montre le jeu dans une iframe aux tailles du portail |
| `npm run crazygames:check` | (harnais lancé) à 926×476, 800×450, 1280×720 et 390×844, pour un nouveau venu et un habitué : « Play » dans le cadre et au premier plan (`elementFromPoint`), un vrai clic souris CDP qui lance la leçon ou la partie, champ, Passer et Valider dans le cadre ; avec une adresse du réseau local en second argument, vérifie aussi que le jeu démarre hors du portail, SDK `disabled` |
| `npm run crazygames:sweep` | (harnais lancé) ouvre chaque planche debug dans le vrai build, comme un super modérateur, à neuf tailles de cadre (640×360 à 1920×1080, 478×510, 390×844) et refuse : une scène plus large ou plus haute que son cadre, un bouton coupé par une boîte qui ne défile pas, une boîte qui défile sans barre, un mot coupé en son milieu ; `--lang=fr`, `--size=926x476`, `--only=stats`, `--shots` (captures et planches-contact sous `.cache/crazygames-sweep/`) |
| `npm run crazygames:flows` | (harnais lancé) joue les parcours que la revue a repris : `gameplayStart` seulement quand le champ répond (partie seule, et duel contre les joueurs maison sous le rôle développeur, lu dans le journal du SDK ; un invité, lui, y trouve la connexion), l'invité vide après une déconnexion (`?user_response=logged_out`), le carrousel du classement à la hauteur de sa page, une barre sur le défi du moment et son classement |
| `npm run crazygames:dev` | le serveur de dev Vite en mode `crazygames`, sur `/crazygames.html` |
| `npm run crazygames:live` | ce que le portail sert **en ligne** à l'instant : l'identifiant de son build et le dossier de fichiers qu'il charge. Un build téléversé n'est pas un build publié — le portail ne sert le nouveau qu'après sa revue —, et c'est la première chose à lire quand une correction poussée « ne change rien » |
| `npm run crazygames:video` | (harnais lancé) enregistre une vraie partie en Chrome sans tête puis monte les deux vidéos de présentation avec HyperFrames, installé dans ce dossier seul : `crazygames/assets/video-*.mp4` |
| `npm run crazygames:shots` | (harnais lancé) rend les trois couvertures depuis `assets/cover.html` et joue de vraies parties en Chrome sans tête pour les captures ; imprime la console de la page à la fin |

Le zip et `dist-crazygames/` sont ignorés par git : ils se reconstruisent. Les
deux vidéos (`assets/video-*.mp4`, 6 Mo) restent commitées : ce sont les
fichiers soumis, et les refaire demande le harnais, Chrome et HyperFrames sans
rendu identique ; elles ne se recommitent que pour une nouvelle soumission.

Une soumission se tague `crazygames-vX.Y.Z` sur le commit de son build (local
d'abord, poussé avec `main`) : `crazygames-v1.0.0` est la Basic Launch envoyée
le 2026-10-08 ; `git tag -l 'crazygames-*'` liste les mises à jour qui ont suivi.

Un build dit son commit : `vite.config.ts` le lit dans git (`VITE_BUILD`),
l'entrée le pose sur `<html data-build>`, et la planche debug l'affiche en tête
(« Build 7816483 · 2026-10-23 »). Sur la page du portail, c'est ce qui distingue
le build publié de celui qu'on vient de téléverser — la planche s'ouvre pour un
super modérateur, qui est aussi celui qui téléverse.

## Ce que fait le build

- **Entrée** : `crazygames.html` → `src/crazygames.tsx`. Le SDK
  (`https://sdk.crazygames.com/crazygames-sdk-v3.js`) est la seule ressource
  externe, ajoutée par script et jamais par une balise bloquante : un hôte qui
  ne répond pas laisserait la page blanche. La page la précharge pourtant
  (`<link rel="preload">`, `crazyGamesLoad` dans `vite.config.ts`), avec la
  police, pour que le script arrive avec le bundle et non après lui ; les
  textes de la langue probable partent pendant le réveil du SDK, et les
  modules du téléphone (connexion sociale, achats, AdMob) sont remplacés par
  des coquilles vides, que `native.ts` n'appelle jamais hors d'Android. L'entrée attend le script puis
  `SDK.init()` — 8 s au plus sur le portail ou localhost, 1,5 s ailleurs, où
  le SDK ne peut que finir `disabled` —, annonce
  `loadingStart`, recopie la progression sauvegardée, rend l'app, puis
  `loadingStop`. Pas de suivi d'usage (`track.ts`), pas de coquille native.
- **Le serveur pour les classements, les amis, le duel et la modération** :
`vite.config.ts` vide les
  variables externes (AdMob, Google, push, groupe de testeurs) quel que soit
  `.env.local`, mais garde `VITE_SUPABASE_*` et la page de confidentialité.
  Un invité n'a jamais de compte, même anonyme (`host.anonymousAccounts`,
  `connect()` dans `src/lib/supabase.ts`) : rien de lui ne s'écrit, `guard`
  répond par ses replis, les classements se lisent sous le rôle `anon`
  (`openGuard`, migration 0073), l'écran des amis lui offre la connexion du
  portail (`host.promptAccount`), le duel, qui demande un compte nommé, lui
  ouvre la table des joueurs maison, et proposer un mot ne fait rien.
  `cloudConfigured()` reste faux ici : le défi du moment et le reste de ce que
  garde le jeu restent sur l'appareil.
- **Comptes CrazyGames** (`host.account`, module User) : un joueur connecté au
  portail donne son jeton (`getUserToken`, RS256), que la fonction Edge
  `crazygames-auth` vérifie contre la clé publiée (PKCS#1) ; elle crée ou
  retrouve le compte du jeu lié à son identifiant (`crazygames_accounts`,
  `crazygames_link`, 0073), lui donne son nom du portail sans
  l'extension qui suit le point (« FieryGoat.qrfj » → « FieryGoat »), suffixé
  d'un numéro s'il est pris, et le renomme quand le pseudo change sur le portail
  (`portal_name`, 0074) et rend un lien magique que le client échange contre une
  session (`followHostAccount`, `src/lib/cloud.ts`). Ses parties partent alors
  comme sur Android (`pushRun`, étiquette `platform=crazygames`) et il figure
  aux classements communs sous ce nom. Une déconnexion du portail recharge la
  page : sans jeton, la session restée sur l'appareil est oubliée. Les jetons
  du mode local du SDK (`gameId` « yourGameId ») sont signés par la vraie clé
  et rejouables par n'importe qui : la fonction les refuse, sauf secret
  `CRAZYGAMES_ALLOW_MOCK=true` posé le temps d'un test. La même clé signe les
  jetons de tous les jeux du portail : `CRAZYGAMES_GAME_ID` (135272, lu sur la
  page publique du jeu) ferme la porte à ceux d'un autre jeu ; vide, la
  fonction laisse passer et note l'identifiant reçu dans son journal, à lire
  avant de poser le secret. Déploiement :
  `supabase functions deploy crazygames-auth --no-verify-jwt --use-api`. Ces
  données personnelles hors SDK expliquent le lien « Confidentialité » du menu
  (paragraphe CrazyGames dans les sept `public/confidentialite*.html`).
- **Fonctionnalités ouvertes par-dessus la table** (`OPEN_FEATURES` de
`src/platform/crazygames.ts`) : les classements, les amis, le face-à-face, le
duel — matchmaking compris — et la modération avec les mots qu'un joueur y
propose (proposer un mot, « Mes demandes », l'annonce des mots acceptés,
l'offre de modérer, la file à juger, le signalement d'un mot, l'élection d'un
ami modérateur) — un joueur connecté au portail a le compte
  nommé que `crazygames-auth` lui ouvre (0073, 0074) ; le défi du moment et les
  pouvoirs choisis restent les deux seules cases d’`openedFeatures`.
- **Fonctionnalités fermées** (`crazyGamesHost.closedFeatures`, soit
  `SERVER_FEATURES` et `APP_ONLY_FEATURES` de `src/platform/host.ts`, moins
  `OPEN_FEATURES`) : le défi de 24 h, l’invitation par e-mail ou par lien (elle
  mène hors de la page du portail), les réactions qui s’accrochent à un défi,
 Premium (faux paiement),
 modes de jeu, boîte à idées, question
  d'avis, demande de note, notifications, mise à jour du store, Play Games,
  pubs AdMob, outils de développeur. Le défi du moment est le seul défi du
  portail. Le bouton « Partager — bientôt » (bouton mort, fonctionnalité `share`),
  l'adresse et « Se déconnecter » d'un compte du portail, et la note « Hors ligne » du menu (`keepsProgress`) disparaissent aussi. Restent : la
  partie, les classements, les amis et le duel, la modération et les mots
  proposés, le tutoriel, les pouvoirs, les catégories et leurs bans, les mots
  cachés du bilan, l'avatar, les succès, les statistiques, les options.
- **Super modérateur** (`crazyGamesHost.superModeratorFeatures`) : un compte
  du portail que le serveur a fait super modérateur (`moderators.super`, à la
  main, comme Crazytonno, le compte de Jérémy) retrouve ce que l'hôte ferme aux
  joueurs et qu'il peut porter : planche debug, tableau de bord, tableau des
  mots, idées reçues, modes de jeu, et le reste de la modération que l'hôte
  ouvre désormais à tout compte nommé
  (`SUPER_MODERATOR_FEATURES`). Jamais un achat ni un lien hors de la page.
- **Fonctionnalités ouvertes** (`crazyGamesHost.openedFeatures`), quoi que
  disent les valeurs du code : le **défi du moment** (`weekly`), que l'app
  ouvre à tout le monde et qui tient sans serveur (tentatives comptées sur
  l'appareil, record de la semaine gardé localement, une seule par jour faute
  de pub récompensée et de boutique ; ni rang ni classement), et le **choix
  des pouvoirs avant la partie** (`powerLoadout`, `src/ui/PowerLoadout.tsx`) :
  pour qui a des pouvoirs, « Play » et « Play again » passent par un écran
  qui les montre tous, une touche en prend ou en repose un (`wearOrDrop`),
  Entrée joue ; l'accueil perd alors ses emplacements. Tentatives et record
  passent par le module Data comme le reste (`SAVED_KEYS`).
- **Classements de l'invité** (`host.guestBoards`, `src/ui/guestBoards.ts`,
  `guestValue` / `placeGuest` dans `src/domain/localBoards.ts`) : l'accueil et
  la page des classements montrent les tableaux du serveur, avec la ligne
  « Moi » de l'invité, comptée sur l'appareil comme le serveur compte un
  joueur (périodes à l'heure de Paris, `parisPeriodStart`) ; au-delà des
  cinquante lignes, `leaderboard_rank` donne sa place. Rien n'est envoyé :
  pour figurer au classement de tous, « Se connecter » ouvre la connexion du
  portail (`showAuthPrompt`). Serveur injoignable : ses seules parties
  (`src/ui/localBoards.ts`). Une fiche de joueur y ouvre les actions d'amitié
  et de blocage (`PlayerName`, `PlayerSheet`) depuis que la fonctionnalité
  `friends` est ouverte — à l'invité, le geste demande la connexion du portail.
- **Langue** : celle déjà choisie, puis celle du SDK (`user.systemInfo.locale`),
  puis celle du navigateur ; si aucune n'est une langue du jeu, le sélecteur
  de langue (`fallbackLocale: null`), en deux colonnes dans le cadre paysage.
  Le joueur peut en changer dans les options. Le titre affiché
  reste **Letter Minute** dans toutes les langues (`crazyGamesHost.title`),
  sélecteur compris, pour correspondre au nom soumis.
- **On joue d'abord** (`host.playFirst`, retour de la revue Full Launch) : un
  nouveau venu (aucune partie, tutoriel jamais fini) n'arrive pas sur
  l'accueil mais dans la leçon du premier lancement, qui enchaîne sur sa
  première partie — une fois la langue fixée, sélecteur compris.
- **Thème clair par défaut** (`data-theme="light"` dès le HTML) ; le thème
  sombre reste au choix dans les options.
- **Événements** (`src/platform/usePlatformGameplay.ts`) : `gameplayStart` quand
  le chrono tourne et pendant la leçon du premier lancement, jamais sur le
  compte à rebours qui ne fait qu'annoncer les catégories ; `gameplayStop` dès
  qu'on en sort. À la table de duel (`DuelScreen`), `gameplayStart` part à la
  première manche jouée — ni au draft, ni au décompte d'ouverture — et
  `gameplayStop` à la fin de la partie ou à la sortie. `happytime` quand une
  partie bat un record qui existait déjà.
- **Classement du portail** : à la fin de chaque partie que comptent nos
  classements « meilleure partie » (`ranksOnBoards`, `src/state/session.ts`),
  `user.submitScore` envoie les points, en clair et chiffrés (AES-GCM, IV de 12 octets devant,
  base64 ; `encryptScore`, `src/platform/crazygames.ts`), avec la clé que les
  réglages du classement génèrent (`VITE_CRAZYGAMES_LEADERBOARD_KEY`). Sans
  cette clé, ou pour un joueur que le portail ne classe pas, rien ne part, et un
  refus ne coûte qu'un rang. Le portail tient un seul tableau par jeu, une
  saison lundi → lundi 9 h UTC, et valide les scores de son côté. La
  fonctionnalité est réservée aux jeux invités : à demander sur le portail
  développeur. Les tableaux du jeu (jour, semaine, rareté) restent fermés ici.
  Accordé à Letter Minute en décembre 2026. Les réglages ne sont pas sur la
  fiche du jeu mais dans le formulaire de version (« Submit new version », case
  « The game has a leaderboard ») : ils partent avec un build, et la clé
  du build doit être celle du formulaire. Réglés à : guide « Best score this
  week in a minute », `POINTS`, `DESC`, non incrémental, 0 à 9999 (une partie
  énorme approche 1 000, l'endurance n'a pas de durée fixe), 30 s entre deux
  envois. Le meilleur score de la semaine compte, en partie seule ou sur une
  grille classée jouée pour la première fois — ni défi du moment, ni défi entre
  amis, dont les scores manquaient à nos classements —, pour un joueur
  connecté au portail seulement ; pas de séparation par langue (vues mondiale,
  pays, amis). La clé vit dans le `.env.local` de l'arbre principal, jamais
  ailleurs ; une clé neuve exige d'envoyer un build qui la porte. L'outil QA
  de l'aperçu montre le score arrivé en fin de partie ; un score de test se
  supprime dans Leaderboard → Moderation.
- **Pub midgame** : demandée par le bouton qui mène à une partie — « Jouer »
  des pouvoirs (ou « Jouer » / « Rejouer » quand il n'y a pas cet écran), le
  départ d'un défi entre amis —, et au bilan du duel par « Revanche » et
  « Quitter la table » (`host.midgame`), jamais au récap des mots, au défi du
  moment ni à la leçon ; pas de calendrier maison, le SDK refuse lui-même une
  pub à moins de 3 min de la dernière. Jamais à un Premium ni quand la
  fonctionnalité `adBreaks` est fermée. La suite attend
  la fin de la pub, ou son erreur (y compris bloqueur de pub) : un SDK qui
  lève ou rejette rend la main aussitôt, une pub qui ne démarre pas en 10 s
  est abandonnée, une pub lancée a 60 s.
  Chaque demande est comptée au tableau de bord (`ad`, source `midgame`). Le son est
  coupé seulement pendant que la pub joue (`adStarted` → `adFinished`/`adError`).
  En Basic Launch, le portail n'affiche aucune pub : l'appel ne coûte rien.
- **Salles multijoueur** (`host.rooms`, `portalRooms` de
  `src/platform/crazygames.ts`, exigences multijoueur du portail) : la table de
  duel en ligne où l'on est assis est la salle du joueur (`updateRoom`, son
  identifiant pour `roomId` et pour le seul paramètre d'invitation, `duel`),
  ouverte aux amis du portail tant que le salon a une place libre, fermée dès
  la partie lancée, quittée (`leftRoom`) en sortant de l'écran ; une revanche
  devient la salle suivante. Le SDK refuse un appel à moins de 250 ms du
  précédent : chaque changement attend 300 ms et seul le dernier part. Un ami
  qui accepte l'invitation arrive avec `inviteParams` au lancement, ou par
  l'écouteur de salle si le jeu tourne déjà : il s'assoit sans invitation du
  jeu (`duel_join_room`, 0104, blocages respectés) et sans les règles devant ;
  un invité du portail reçoit d'abord sa connexion. Lancé en « instant
  multiplayer » (`isInstantMultiplayer`), le jeu ouvre aussitôt une table
  privée — la table des joueurs ordinateur pour un invité — et saute la leçon
  du premier lancement. En local : `?instantJoin=true`, ou
  `?czy_invite=true&duel=<uuid>`. Taille de salle à déclarer au portail : 2 à 4.
- **Bonus de niveau** (`crazyGamesHost.levelBonuses`), comme sur Android : le
  premier propose toujours le second emplacement de pouvoir. Ne se
  distribuent jamais ici (`barredBonuses`) le cadenas, puisque « Mes
  catégories » n'offre pas le filtrage, la carte de modérateur à un invité
  sans compte, ni la révélation tant qu'elles sont illimitées. Un niveau qui
  n'a plus de carte à offrir redevient une catégorie.
- **Pub récompensée** (`showRewarded`, `src/platform/crazygames.ts`) : celle du
  SDK, qui paie deux révélations de plus au bilan et la seconde tentative du
  défi du moment, comme AdMob sur Android — la récompense sur `adFinished`
  seulement, rien sur `adError` (bloqueur compris), le son coupé le temps de la
  pub. Une Basic Launch n'autorise aucune pub ; la Full Launch les autorise,
  et le build les allume donc par défaut. `VITE_CRAZYGAMES_REWARDED=false`
  les éteint, et les révélations du bilan redeviennent alors illimitées
  (`unlimitedReveals`), aucune pub ni Premium ne pouvant en payer davantage.
- **Son** : `game.settings.muteAudio` et son écouteur coupent tout le jeu
  (`setAway('platform')` dans `src/lib/sound.ts`, qui suspend le contexte
  audio). Le jeu ne montre pas son propre bouton muet (`host.ownMute`) : la
  barre du portail sous le cadre a le sien — retour de la revue Full Launch.
- **Sauvegarde (module Data)** : `restoreSavedProgress` relit au démarrage, dans
  le SDK, profil, historique, avatar, tutoriel, mots révélés, thème, son et
  langue ; la copie du SDK remplace celle du navigateur, y compris pour
  effacer une clé qu'il n'a pas. Les sauvegardes d'avant le module ne lui sont
  confiées qu'une fois par navigateur (`lettre-minute.crazygames-data.v1`).
  **Une déconnexion rend à l'invité sa propre sauvegarde, jamais celle du
  compte** (revue Full Launch, deux fois, puis revue de la 1.7.2 : « the SDK
  will revert back to using the guest game data ») : le navigateur retient à
  qui est la progression qu'il tient (`lettre-minute.crazygames-owner.v1`, le
  pseudo du portail, vide pour un invité), et un lancement en invité après un
  compte efface ce que le compte a laissé — progression, caches, session du
  compte du jeu —, puis relit la sauvegarde de l'invité dans le module, que le
  SDK a tenue à part pendant que le compte jouait. Seul un navigateur d'avant
  ce marqueur qui a tenu la sauvegarde d'un compte (`SDK_DATA_CLOUD_CACHE_*`)
  perd aussi celle de l'invité, une fois : les builds d'avant ont pu y copier
  la progression du compte. Le SDK local du harnais ne tient qu'une
  sauvegarde pour les deux (`SDK_DATA_local`) : `crazygames:flows` y pose
  celle de l'invité avant la déconnexion. Restent à
  l'appareil : langue, thème, son, leçons déjà vues. Depuis le SDK 3.8 une
  connexion ne recharge plus la page, le SDK échange son module : chaque
  écriture va donc au module que le SDK tient à cet instant (jamais à celui
  lu au lancement, qui est la sauvegarde de l'invité), et un compte qui a déjà
  sa propre sauvegarde relance le jeu pour la prendre. Toute écriture de ces
  clés dans `localStorage` est recopiée au SDK (patch de `Storage.prototype`,
  limité à `localStorage` et à ces clés). L'historique est rogné à ses parties
  les plus récentes pour rester sous 900 Ko (le module refuse au-delà de
  1 Mo). Si le module est désactivé (« Progress Save » non coché à la
  soumission), le premier refus coupe la recopie et le jeu garde
  `localStorage` seul.
- **CSS** (`src/crazygames.css`) : `user-select: none` et pas de menu au long
  appui sur `body` (le champ de réponse reste sélectionnable), pas de
  défilement qui se propage à la page du portail. Toute boîte qui défile y
  dessine sa barre (revue : une scène qui défile sans barre cache ce qui est
  sous le bord) ; iOS n'en dessine aucune qu'une page puisse styler, et la
  page y reçoit donc une barre à elle (`drawPageBarOnIos`,
  `src/crazygames.tsx`, `.page-bar`) quand elle dépasse le cadre ; les carrousels gardent onglets et points. Dans le cadre paysage, deux
  colonnes seulement quand une seule ne tient pas : l'accueil d'un nouveau
  venu (`sheet--home-alone`) et un bilan sans rien en plus (`over-pane--more`
  vide) restent sur une colonne centrée ; le bilan chargé met la partie et
  « Rejouer » à gauche, succès et classement à droite ; le tutoriel du défi du
  moment et les offres de niveau rangent titre et bouton à gauche, règles ou
  cartes à droite. Tout autre écran posé sur l'accueil ou la fin de partie
  défile pour lui-même au lieu de cacher son bouton sous le bord du cadre.

## Exigences CrazyGames (relevées le 7 octobre 2026)

Sources : docs.crazygames.com, pages *Requirements* (intro, technical,
gameplay, ads, account integration, game covers, quality) et *SDK* (intro,
game, video ads, data, user).

**Basic Launch / Full Launch.** Une Basic Launch passe sans adaptation : SDK
facultatif, monétisation désactivée, pas de pub externe, pas de connexion
externe, QA visuelle de base, PEGI 12. La Full Launch, si le jeu est retenu,
exige le SDK avec `gameplayStart/Stop`, le module Data si le jeu sauvegarde,
les pubs du SDK selon leurs règles, et que le joueur arrive dans la partie
directement (un clic au plus). Ce build vise déjà la Full Launch.

**Technique.**
- Total ≤ 250 Mo, ≤ 1 500 fichiers ; téléchargement initial ≤ 50 Mo (mesuré
  jusqu'au premier `gameplayStart`), ≤ 20 Mo pour la page d'accueil mobile ;
  temps jusqu'à la partie ≤ 20 s.
- Chemins relatifs uniquement.
- Chrome et Edge ; Safari désactivé si le jeu y marche mal ; Chromebook 4 Go.
- Souris et clavier, tactile si mobile. Desktop jouable en paysage ; portrait
  admis (bandes sur les côtés), surtout pour un jeu mobile. Le portail gère
  l'orientation, le jeu n'a pas à la verrouiller.
- `user-select: none` sur `body` ; marges de sécurité dans l'app CrazyGames ;
  iOS : `AudioContext.resume()` dans un geste (le jeu le fait déjà, `armSound`).
- Données personnelles hors SDK → notice CGU / confidentialité (sans objet ici).

**Jeu.** Lisible à `devicePixelRatio` 1, de 800×450 à 1920×1080 ; anglais
obligatoire, traductions de qualité, langue prise dans `systemInfo.locale` avec
repli anglais ; pas de bouton plein écran maison ; aucun lien vers d'autres
plateformes ni stores d'apps (seuls communauté, page CrazyGames, même série,
CGU/confidentialité) ; contenu PEGI 12 ; jeu original.

**Pubs.** Uniquement celles du SDK. Midgame : au plus une toutes les 3 min
(géré par le SDK), aux pauses logiques, jamais pendant le jeu ni depuis un
bouton de navigation. Rewarded : optionnelle, jamais enchaînée, récompense
sur `adFinished` seulement. Bloquer l'interface pendant la pub, couper le son
seulement quand elle démarre, continuer normalement sur `adError`. Ne jamais
pénaliser un bloqueur de pub.

**Comptes.** Pas de connexion externe (Google, Facebook, e-mail) ; jouer en
invité doit être le chemin principal ; progression liée au compte CrazyGames
via le module Data (préféré) ou le module User.

**Module Data.** Même API que `localStorage`, 1 Mo au plus, synchronisé pour
un joueur connecté ; doit être activé à la soumission (« Progress Save »),
sinon `dataModuleDisabled`.

**Couvertures.** Trois images obligatoires : paysage 1920×1080 (16:9),
portrait 800×1200 (2:3), carré 800×800 (1:1). Même visuel sur les trois ; le
titre seul comme texte ; ni bordure, ni icône, ni logo de store ; pas de flou.
Vidéos (obligatoires à la soumission depuis décembre 2026, voir
`portal-process.md`) : 15–20 s, 50 Mo max, paysage 1080p et
portrait 2:3 (1080×1620), sans son, sans écran noir ni texte promotionnel, première image
= la couverture.

**Qualité (recommandé).** Arriver vite dans la partie, onboarding court et
sautable ; éviter les touches à comportement navigateur (Échap quitte le plein
écran) — d'où Tab, et non Échap, pour passer un mot ; volume homogène.

## Ce qui reste hors de portée

- La notoriété « de la foule » qui module le tirage et la rareté n'existe pas
  hors ligne : le tirage s'appuie sur les dictionnaires seuls, comme un défi.
