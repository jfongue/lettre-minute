# CLAUDE.md

Repère pour un LLM qui reprend ce dépôt à froid.

## À lire d'abord

- [`README.md`](README.md) — le jeu, le barème, les commandes, l'architecture
- [`supabase/README.md`](supabase/README.md) — schéma et conventions RLS
- [`docs/cloud.md`](docs/cloud.md) — session dans le cloud : ce que
  `scripts/cloud-setup.sh` rebâtit des variables de l'environnement, et ce
  qui reste au Mac

Source de vérité ; ne pas les dupliquer ici, seulement les compléter par ce
qu'un nouvel arrivant casserait sans le savoir.

## Où chercher

Carte pour aller droit au fichier au lieu de fouiller le dépôt. Les gros
fichiers se lisent par morceaux (`read` avec offset/limit), après un `grep`
qui donne la ligne.

- **Écrans** : `src/App.tsx` route entre les écrans et tient l'état global ;
  un écran = un composant de `src/ui/` (`HomeScreen`, `Menu`, `RunScreen`,
  `OverScreen`, `StatsPage`, `ChallengeScreen`, `DuelScreen`…).
- **Styles** : une seule feuille, `src/styles.css` (~8 800 lignes), découpée
  par bannières `/* ---… nom - */` ; trouver la section avec
  `grep -n '^/\* -' src/styles.css`. Le duel a la sienne, `src/duel.css`.
- **Textes** : `src/i18n/fr.ts` est la référence typée ; une clé ajoutée va
  dans les 7 fichiers (`fr en es de it nl pt`), sinon `tsc -b` échoue.
- **Pouvoirs** : `src/domain/powers.ts`, `src/ui/PowerSlots.tsx`,
  `PowerOfferScreen.tsx`, `PowerIcon.tsx`, `ChallengePowers.tsx`.
- **Avatars et succès** : `src/domain/avatar.ts`, `achievements.ts`,
  `src/ui/Avatar.tsx`, `AvatarPanel.tsx`, `AchievementsPanel.tsx` — une seule
  page du tiroir (`Menu.tsx`, page `avatar`), pas deux écrans superposés.
- **Défis entre amis** : `src/domain/challenge.ts`,
  `src/state/challenges.ts`, `src/state/botRuns.ts`, `src/ui/Challenge*.tsx`.
- **Défi du moment** (hebdomadaire) : `src/domain/weekly.ts`, `src/state/weekly.ts`,
  `src/ui/WeeklyFlow.tsx` (tout le parcours), `Weekly*.tsx`, `ModeIntro.tsx`,
  styles `src/weekly*.css`, textes `src/i18n/weekly.<langue>.ts`.
- **Duel** : `src/domain/duel.ts`, `duelLog.ts`, `src/state/duel.ts`,
  `src/ui/DuelScreen.tsx`, `DuelTutorial.tsx`, entrée `duel.html` / `src/duel.tsx`.
- **Premium, filtrage, révélations, bonus de niveau** : `src/domain/perks.ts`,
  `bonus.ts`, `src/lib/billing.ts`, `src/ui/premium.tsx` (sceau et icônes),
  `PremiumSheet.tsx`, `PremiumPage.tsx`, `premiumContext.ts`,
  `BonusOfferScreen.tsx`, `CategoriesPage.tsx`.
- **Modération, mots bannis** : `src/domain/moderation.ts`,
  `src/ui/ModerationScreen.tsx`, `RequestsPage.tsx`, `src/debug/WordsBoard.tsx`,
  `scripts/ban-*.ts`.
- **Stats, classements** : `src/ui/StatsPage.tsx`, `src/domain/history.ts`,
  `standing.ts`, `leaderboards.ts`, `boards.ts`.
- **Fonctionnalités activables** : `src/domain/features.ts`, `src/ui/features.ts`,
  `src/debug/FeaturesBoard.tsx`.
- **Plateformes** : `src/platform/` (`host`, `PLATFORM`, un hôte par version) ;
  CrazyGames dans `crazygames/`, entrée `crazygames.html` / `src/crazygames.tsx`,
  styles `src/crazygames.css` ; Android dans `android/`.
- **Serveur** : chaque appel Supabase est dans `src/lib/cloud.ts` ; schéma dans
  `supabase/migrations/NNNN_*.sql`, tests SQL dans `supabase/tests/`.
- **Dictionnaires** : `src/data/words/<langue>/*.json`, produits par
  `scripts/import-words.ts` ; jamais édités à la main.
- **Planche debug** : `src/debug/DebugBoard.tsx` (`SCENARIOS`).

Vérifier ce qu'on a touché plutôt que tout relancer :

- un test : `npx vitest run src/domain/powers.test.ts` ; un dossier :
  `npx vitest run src/i18n`
- les types : `npx tsc -b` (toute l'app, incrémental) ;
  le lint d'un fichier : `npx oxlint src/ui/Menu.tsx`
- `npm run check` (lint + types + toute la suite + le build de chaque version,
  `check:platforms`) une fois, avant de commiter. Ses avertissements oxlint sont
  anciens : seules les erreurs comptent.

## Plateformes

Le même code donne plusieurs versions. **Toute amélioration du jeu se pense pour
chacune** : par défaut elle s'applique partout ; si elle ne convient pas à une
version, elle s'y ferme par la couche plateforme ou les fonctionnalités, jamais
par une copie de l'écran ; et chaque build touché se vérifie.

| Version | Où | Construire, vérifier | Publier |
|---|---|---|---|
| **Android**, la vraie cible | `android/`, entrée `index.html` / `src/main.tsx` | `npm run build`, `android:sync` | `android:release` |
| **Web**, debug et dépannage seulement : `minute.fongue.net/play`, la racine étant la page d'invitation | le même build, `dist/`, rangé par `scripts/site-layout.ts` | `npm run build` | `web:publish` |
| **CrazyGames** (« Letter Minute ») | `crazygames/` ([README](crazygames/README.md)), entrée `crazygames.html` / `src/crazygames.tsx` | `crazygames:build`, `crazygames:harness`, `crazygames:check` | dossier téléversé sur le portail |
| **Playgama** (« Letter Minute ») | `playgama/` ([README](playgama/README.md)), la page CrazyGames derrière le Bridge, entrée `playgama.html` / `src/playgama.tsx` | `playgama:build`, `playgama:dev` | zip téléversé sur developer.playgama.com |
| **Y8** (« Letter Minute », en préparation) | `y8/` ([README](y8/README.md)), entrée `y8.html` / `src/y8.tsx`, hôte `src/platform/y8.ts` | `y8:build`, `y8:dev` | zip téléversé sur developer.y8.com |

- **Partagé** : le domaine, les dictionnaires, l'i18n, les écrans de `src/ui/`,
  `styles.css`, le son. **Pas partagé** : les entrées, la coquille native
  (`src/lib/native.ts`, Android seul, vide ailleurs), et ce que chaque hôte
  ferme.
- **`src/platform/`** : `PLATFORM` (`'android' | 'web' | 'crazygames' |
  'playgama' | 'y8'`) et `host`, l'hôte de la version, choisi au build par
  `VITE_PLATFORM` (`vite.config.ts`) et comparé en
  littéral pour que le minifieur jette le code des autres — `check:platforms`
  refuse un bundle qui porte celui d'un autre. Android et le web sont un seul
  build : seul `isNativeApp()` les sépare, et ce qui est propre au téléphone
  reste dans `native.ts`. L'interface `Host` (`src/platform/host.ts`) ne porte
  que ce qui diffère vraiment : fonctionnalités fermées par-dessus la table
  (`closedFeatures`, `SERVER_FEATURES`, `APP_ONLY_FEATURES`), titre imposé,
  langues de l'hôte et langue de repli, progression gardée par l'hôte,
  événements de partie, pause entre deux parties (pub), son coupé par l'hôte.
  Un écran ne teste jamais la version : il lit `useFeature`, ou `host`. Le
  domaine n'en sait rien. Un super modérateur garde sur un hôte ce que
  `host.superModeratorFeatures` y laisse (outils de développeur, modération) :
  `hostFeatures` reçoit le rôle.
- **Règles qui diffèrent** — CrazyGames : le serveur
  pour les classements, les amis et le duel — un invité n'a aucun compte, pas
  même anonyme
  (`host.anonymousAccounts`), et lit les classements sous le rôle `anon` avec sa
  ligne « Moi » comptée sur l'appareil, l'écran des amis lui proposant la
  connexion du portail ; un joueur connecté au portail joue sous le
  compte que `crazygames-auth` lie à son identifiant CrazyGames (0073), nommé
  d'après son pseudo (0074), et a donc les amis, le face-à-face et le duel,
  matchmaking compris, et sa table est une salle du portail (`host.rooms` :
  amis du portail qui la rejoignent, instant multiplayer), et les défis de 24 h
  entre amis, revanche et réactions comprises —, ni invitation hors de la page, ni
  aucune autre
  fonctionnalité serveur, les autres variables externes
  vidées au build, SDK
  du portail (événements, pub midgame, muet, sauvegarde par son module Data,
  classement hebdo, langue), thème clair par défaut, accueil en deux colonnes
  dans un cadre
  paysage bas (926×476 sur un portable), Tab passe comme partout. Android :
  tout, plus la coquille native.
- **À se demander avant de livrer un changement** : demande-t-il un compte ou
  le serveur (alors il se ferme hors Android/web : `SERVER_FEATURES`) ? Mène-t-il
  hors de la page (lien externe, partage, store : refusé sur les portails) ? Montre-t-il une pub ou un achat ? Ajoute-t-il un texte (sept
  langues, y compris pour le portail) ? Tient-il dans le cadre CrazyGames
  926×476 sans défiler (`crazygames:check`) ? Touche-t-il le tirage, le
  dictionnaire ou le `Judge` (déterminisme des défis et des robots) ?
- **Une version livrée se tague par plateforme**, sur le commit du build
  envoyé : `android-v1.7.12`, `crazygames-v1.0.0` (la Basic Launch soumise).
  Chaque plateforme numérote à son
  rythme ; les commits `Version X.Y.Z (versionCode N)` restent ceux d'Android,
  que `debug:recent` relit.

## Pièges connus

- **Chrome sans tête ne démarre pas depuis une session d'agent** : le sandbox
de fichiers du harnais empêche Chrome d'imbriquer le sien (`sandbox
initialization failed: Operation not permitted`, puis `GPU process isn't
usable. Goodbye.`). Les scripts qui le lancent passent donc `--no-sandbox
--disable-gpu --disable-crash-reporter` avec un `--user-data-dir` dans le
dossier de travail : sans eux, aucune capture ni planche debug ne se rend, et
ce n'est pas une raison de renoncer au protocole DevTools.

- **`src/domain/` n'a aucune dépendance vers React, le DOM ou Supabase**, et doit
  le rester : c'est ce qui le rend testable et rejouable à l'identique depuis sa
  graine. Toute nouvelle règle s'y écrit d'abord, avec ses tests. Le dictionnaire
  et les compteurs d'usage lui sont injectés par un `Judge` (`src/state/judge.ts`),
  jamais importés.
- **La graine et l'horloge viennent de l'interface**, jamais du domaine : aucun
  `Math.random` ni `Date.now` sous `src/domain/`.
- **`inspect()` juge une réponse sans la jouer** : c'est lui que le champ appelle
  à chaque frappe. `submit()` rejoue le même verdict avant de l'encaisser — les
  deux ne doivent jamais diverger, sous peine d'un mot affiché valide et refusé
  à la validation.
- **Un couple lettre + catégorie se tire selon ses mots *connus***
  (`knownByLetter`, célébrité absolue ≥ `KNOWN_FAME`) : un seul suffit pour
  qu'il sorte, et ses chances croissent comme le logarithme de leur nombre —
  Z + Pays sort, rarement ; les « République de… » ne font pas de R la seule
  lettre des pays. Une réponse en plusieurs mots (« bleu marine », « Costa
  Rica ») reste acceptée mais ne compte pas parmi les mots connus de sa
  lettre. Pas le rang de `notoriety` : parmi 23 000 animaux, il
  sacre les quiscales. C'est le poids d'un tirage partagé, et celui d'une
  partie seule sans le carnet de la foule (hors ligne), qui freine en plus un
  couple de moins de `THIN_PROMPT_WORDS` mots connus en proportion de ce
  qu'il lui manque. Un couple de moins de `THIN_PROMPT_WORDS` mots connus
  ne revient pas dans la même partie, et ce verrou passe avant le changement
  de catégorie. Dans une partie seule (`!Run.shared`), un couple passé ne
  revient pas non plus, ni celui à l'écran au tirage suivant — même répondu,
  pour que Divination montre ce que la passe comme le mot distribueront ;
  un défi ou un robot n'ont pas ce verrou, qui ferait
  dépendre leur tirage des choix du joueur. Il n'y a plus de jeu de lettres par langue : c'est le
  dictionnaire qui dit quelles lettres existent.
- **En partie seule, le tirage suit le taux de réussite** (`Judge.success`,
  `promptSuccess`, `successWeight`, `src/domain/prompts.ts`), plus les mots
  connus : la part des parties où le couple a été réussi, tirée vers celle de
  sa catégorie sur `PULL_EVIDENCE` parties, au cube (`SUCCESS_POWER`) — réussi
  à 80 %, un couple sort soixante-quatre fois plus qu'à 20 % ; X + Mammifères,
  laissé vide à 80 %, tombe au millième —, jamais zéro (`SUCCESS_FLOOR`). La
  partie se durcit en avançant (`successPower`) : toutes les cinq questions
  réussies et quittées, la puissance perd un demi-cran jusqu'au poids droit
  (20 réussies). Elle se compte dans `run.settled`, jamais sur les mots :
  celle à l'écran reste hors du compte, pour que Divination annonce avant la
  réponse ce qu'`advance` distribuera après. Les trois premières parties seules
  d'un joueur (`EASY_RUNS`) gardent leurs cinq premières réponses
  (`EASY_ANSWERS`, `Run.easyAnswers`) sur les cinq lettres les mieux réussies
  de chaque catégorie, sans répétition. Le
  carnet compte les premières lettres : un mode renversé garde ses mots
  connus. Ce sont les compteurs de `prompt_stats`, que `pushRun` rapporte par
  partie (`promptOutcomes`, une fois par graine), avec les points et les mots
  que chaque couple a rendus — `debug_pairs` (0025) les lit, le tirage
  jamais. Là encore, **jamais un défi ni une
  partie de robot**, qui se rejouent sur chaque appareil et dont le tirage doit
  rester fonction de la graine et des dictionnaires embarqués seuls. Un couple
  à freiner à la main s'écrit dans `DAMPED_PROMPTS` (`src/domain/prompts.ts`,
  `Judge.pull`), qui multiplie sa cote dans les parties seules. Un couple
  quitté se lit dans `Run.settled`, pas dans `dealt` — qui est un ensemble, et
  dont le dernier mot est encore à l'écran.
- **Les dictionnaires sont des tableaux JSON positionnels chargés à la
  demande** (`src/data/packs.ts`, type `WordRow`). Un objet par mot, avec ses
  clés répétées des dizaines de milliers de fois, doublerait la charge utile ; les tableaux ne
  coûtent que 4 % de plus que du texte une fois compressés. Et tout charger au
  démarrage fait payer au joueur les catégories qu'il n'a pas débloquées.
- **Une catégorie du catalogue sans fichier de mots est écartée du tirage**
  (`src/App.tsx`) : ajouter une entrée à `CATALOGUE` ne suffit pas, il faut
  lancer `npm run import:words` et commiter le `.json`.
- **Une catégorie en brouillon vit hors du jeu** (`SOON`,
  `src/domain/catalogue.ts`) : `CATALOGUE` ne la liste pas, donc aucun écran ne
  la montre, aucun tirage ne la distribue et aucun ban ne la vise. Ses
  dictionnaires sont sous `src/data/drafts/`, que ni `packs.ts` ni
  `words.test.ts` ne lisent. Deux façons de les construire :
  - **à la main, les mots très courants seulement** (`plats`, `musique`,
    `langues`, en attente depuis le 27 décembre 2026 ; `films`, jouée) : les listes de
    `scripts/common-words/<langue>.txt`, que `npm run common:words` pèse
    (wordfreq, clickstream) ; les mots rares y sont laissés aux propositions
    des joueurs, exprès, ne pas les compléter par un import. L'import des mots
    ne connaît pas ces catégories, même jouées : c'est `common:words` qui y fait
    entrer les mots acceptés, bannis et corrigés (`scripts/reviewed-words.ts`),
    lus dans les instantanés que l'import a commités — le relancer après lui.
    Il écrit dans `src/data/words/` dès que la catégorie est au `CATALOGUE`.
    « Films et séries » (`films`) se range sans l'article défini de sa langue
    (« Roi lion », à R) ; un titre étranger qui commence par un article répond
    avec et sans (« The Crown », à T et à C). Le jugement lit le titre
    tel qu'il est tapé, puis sans son article (`judgeTitle`,
    `src/domain/run.ts` ; articles par langue dans `src/domain/titles.ts`), et
    un titre proposé par un joueur part sans le sien. Le
    tirage y compte aussi les titres de plusieurs mots (`knownByLetter`), qu'il
    écarte partout ailleurs ;
  - **par import** (`DRAFT_SOURCES`, `scripts/sources.ts`) :
    `npm run import:words -- --lang=de --draft` les construit seuls, avec les
    *pulls* qu'ils nomment — le français depuis le Wiktionnaire français, les
    six autres langues depuis les thèmes du Wiktionnaire anglais (`TOPICS`,
    `scripts/languages.ts`), dont une entrée nouvelle périme le cache kaikki de
    chaque langue et fait relire tout son dump. Aucun n'attend aujourd'hui.

  `src/data/drafts.test.ts` les tient
  à leurs réponses évidentes dans chaque langue et à assez de lettres connues
  pour le tirage. Le cache d'un *pull* est par langue
  (`.cache/pulls/<langue>/`, le français à la racine) : changer sa requête
  demande d'effacer chacun. Ses reliefs se lisent par classes nommées, jamais
  par l'arbre des sous-classes, que GeoNames a rempli de millions de collines
  et qui fait expirer le serveur ; le mot générique qui précède le nom
  (« Rio Danúbio », « Mount Everest ») tombe par `Pull.generic`, le libellé
  entier restant un alias. En mettre un en jeu demande une entrée de `CATALOGUE` à la
  place de celle de `SOON`, son passage dans `CATEGORY_SOURCES` et le
  déplacement de ses dictionnaires vers `src/data/words/<langue>/`.
  `--category=objets,animaux` ne reconstruit que ces catégories-là : une source
  qui a dérivé n'entre pas dans un changement qui ne la concerne pas.
- **« Petit objet » et « Meubles et gros objets » ne partagent aucun mot**
  (`apartFrom`, `scripts/sources.ts`) : tout ce que le brouillon prendrait —
  Wiktionnaire, *pull*, `ADDED_WORDS` — sort d'`objets`. Un mot qui doit rester
  petit (« Uhr », « reloj » : montre autant qu'horloge) se retire donc du
  brouillon par `DROPPED_WORDS.meubles`. Les identifiants `animaux` (devenu
  « Mammifères ») et `objets` sont restés : profils et `prompt_stats` les
  connaissent.
- **Les marques sont communes aux sept langues** (`brands-shared`,
  `sharedRows`) : chaque langue reçoit toutes les marques que les *pulls* de
  marques ont trouvées dans n'importe laquelle, sous son libellé, sinon le
  `mul`, sinon celui que donnent le plus de langues ; les marques ajoutées à la
  main (`ADDED_WORDS.marques`) valent pour toutes. La modération reste par
  langue.
- **Un nom propre se juge, il ne s'importe pas** (`namesAside`,
  `scripts/sources.ts`) : sur « Moyens de locomotion », une marque de voiture
  ou un modèle — « Renault », « Clio », « jeep » écrit en minuscule — part dans
  la réserve de modération (`scripts/moderation-reserve.json`, catégorie
  `locomotion`, préfixée par langue comme le reste) au lieu du dictionnaire, et
  un mot capitalisé hors allemand — « Mustang » — avec eux. Les types de
  véhicules restent : voiture, taxi, TGV, Uber sont des façons de se déplacer,
  et `ADDED_WORDS` / les mots acceptés par les modérateurs ne sont jamais mis
  de côté. La réserve se charge d'un dictionnaire de brouillon aussi
  (`npm run seed:moderation`), pour qu'un mot jugé entre au dictionnaire avant
  que la catégorie ne soit jouable.
- **Le Wiktionnaire est la source des noms communs**, Wikidata celle des
  entités : Wikidata connaît cinquante races de chat mais pas « abeille ». Une
  catégorie de noms communs bâtie sur Wikidata seul laisse dehors les réponses
  évidentes. Hors français, ce sont les catégories thématiques du Wiktionary
  anglais, lues dans le dump Wiktextract (kaikki.org) avec les formes
  fléchies. Leur liste est choisie à la main (`TOPICS`, `scripts/languages.ts`) :
  l'arbre des thèmes dérive — « Occupations » contient les Beatles —, seuls
  les taxons animaux prennent leurs sous-catégories.
- **Le dictionnaire suit la langue de l'interface**, et le serveur ne connaît
  pas les langues : `cloud.ts` préfixe mots et catégories (`de:animaux`) pour
  que rareté, découvertes et mots proposés restent dans leur langue. Le
  français garde les noms nus sous lesquels ses lignes existent déjà. Deux
  exceptions à connaître avant de lire ces tables : `prompt_stats` garde sa
  catégorie **nue** (sa langue est dans une colonne à elle, et son motif
  refuse le préfixe), et un signalement de retrait nomme son mot **nu** lui
  aussi (`propose_ban`), parce que c'est sous cette forme que
  `banned-words.ts` le retire — `admin_words` (0043) en tire `words_unscoped`
  et `words_bare`.
- **L'import Wikidata est fragile par nature** : les requêtes lourdes (taxons)
  dépassent la limite serveur, et les réponses JSON reviennent parfois tronquées
  à un mégaoctet. D'où le cache par source sous `.cache/pulls`, le repli CSV à la
  troisième tentative, et la reconstruction d'une catégorie sur les sources qui
  ont répondu. Un identifiant de taxon se vérifie auprès de l'API Wikidata avant
  d'être écrit dans `scripts/sources.ts` — une classe inexistante renvoie zéro
  ligne sans erreur.
- **Les villes ne viennent pas de Wikidata mais de GeoNames** (`largestCities`,
  `scripts/import-words.ts`) : le fichier `cities15000` porte déjà population et
  pays, là où les classes de ville de Wikidata laissent Paris et Berlin dehors.
  Chaque pays garde ses cinq plus grandes — dix au-dessus de
  `LARGE_COUNTRY_POPULATION` —, et les dix pays où le jeu se joue
  (`BIG_CITY_COUNTRIES`) gardent en plus toutes celles de `BIG_CITY_POPULATION`
  et plus : c'est ce qui fait sortir Villeurbanne, Coventry ou Sabadell. Ces
  dix-là, plus les États-Unis, le Canada et la Suisse
  (`EXTRA_CITY_COUNTRIES`), gardent encore cinquante villes de plus en
  descendant le classement, jusqu'aux bourgs de 15 000 habitants où
  `cities15000` s'arrête — l'Irlande n'en a que quarante. Cette
  extension est son propre *pull* (`big-cities`), pour que le jour où la liste
  des pays ou le seuil bouge, seule cette requête se repaie. La catégorie garde
  l'identifiant `capitales` sous lequel les profils et `prompt_stats` la
  connaissent, même si elle s'appelle « Grandes villes ».
- **Les sitelinks ne mesurent pas la notoriété** : des robots ont écrit un
  article en quarante langues pour chaque espèce et chaque commune. Ils ne
  servent que de repli ; la notoriété vient de wordfreq et des visites de
  la Wikipédia de la langue (clickstream mensuel). Un mot sans article doit être écrit avec
  zéro visite, pas sans champ : un champ absent fait retomber le domaine sur
  les sitelinks.
- **Les pages vues ne se demandent pas article par article** : 45 000 appels à
  l'API font bannir l'adresse (429) bien avant la fin. Le clickstream se
  télécharge d'un bloc ; seule la résolution libellé → article passe par l'API,
  cinquante titres par appel, en séquentiel et en cache
  (`.cache/frwiki-articles-v2.json`, `.cache/<langue>wiki-articles.json`). Le
  clickstream anglais pèse un demi-gigaoctet compressé : il se lit en flux, en
  ne gardant que les titres cherchés.
- **Toute régénération des dictionnaires passe par `src/data/words.test.ts`** :
  un mot évident perdu (« shark » que le Wiktionary range sous Sports) se
  rajoute dans `ADDED_WORDS`, pas en retouchant le `.json`, que le prochain
  import écraserait. `acceptable` doit accepter tout l'alphabet latin : le
  Latin-1 seul jetait « cœur », « œil » et chaque « maître d’hôtel ».
- **Un mot accepté par les modérateurs n'est embarqué qu'au prochain import**
  (`scripts/community-words.ts`, via `scripts/live-db.ts`) : jusque-là
  il n'existe que chargé du serveur, donc ni hors ligne ni en défi. Commiter
  `scripts/community-words.json` avec les `.json` : c'est lui que relit un
  import sans accès au projet.
- **Un mot signalé par un modérateur ne sort qu'au prochain import non plus**
  (0038, `scripts/banned-words.ts`, `scripts/banned-words.json`) : le
  dictionnaire est embarqué dans l'app, et le tirage d'un défi doit rester
  fonction de la graine et des dictionnaires seuls — un ban lu du serveur le
  ferait mentir. Le mot est jugé comme un ajout (`word_reviews.kind`), et
  l'import retire sa ligne et les formes qui le fléchissent. Commiter
  l'instantané avec les `.json`.
- **Une proposition vit à deux endroits** : la file de l'appareil
  (`loadSubmissions`) tant que le serveur ne l'a pas vue, puis
  `word_submissions`. Le bilan de fin de partie corrige et retire dans celui
  qui la détient — `amend_submission` refuse dès qu'un modérateur a voté — et
  `session.proposals` ne fait que l'afficher. Les mots que le joueur a
  lui-même fait entrer se lisent dans ses demandes acceptées
  (`fetchMySubmissions`), comparées en forme compacte : une marque discrète les
  signale en partie comme au bilan.
- **Un alias Wikidata de pays court est un code** (`shortestAlias`), et une
  catégorie de noms (`names`) ne fléchit pas : leurs « formes » sont celles
  d'un homographe. Deux lignes qui se compactent pareil n'en font qu'une
  (le domaine ne garde que la première) : l'import choisit laquelle.
- **Un alias Wikidata est une forme de son libellé** (`Row.of`), pas un mot :
  « USA » marque comme « États-Unis », « Samsung » comme « Samsung
  Electronics », et ne compte pas parmi les mots connus de sa lettre. Un
  alias dont le libellé est refusé l'est aussi. Villes et marques
  (`strictAliases`) n'en gardent qu'un qui commence comme le libellé : leurs
  alias sont des surnoms, des filiales et des codes OACI. Ce qui manque à
  Wikidata s'ajoute dans `ADDED_ALIASES`.
- **Wikidata range sous `mul` seul** le nom qui s'écrit pareil partout (Oslo,
  WhatsApp, PlayStation) : les requêtes de noms lisent le libellé de la langue,
  sinon celui-là (`scope.label`). Jamais pour un taxon, dont le `mul` est le
  binôme latin.
- **La fréquence wordfreq se cherche à l'orthographe exacte**, accents compris :
  repliée comme `normalizeWord`, « aï » (le paresseux) lit « ai ». Et elle ne
  vaut que pour un mot attesté dans la catégorie par le Wiktionnaire, ou
  décrit par au moins cinquante Wikipédias — sinon « Mars » poisson prend la
  fréquence du mois.
- **Une forme fléchie porte la clé du mot qu'elle fléchit** (`WordEntry.key`).
  C'est ce qui empêche « chat » puis « chats » de marquer deux fois dans la même
  partie — et ce qui fera la même chose pour « USA » et « États-Unis ». Toute
  comparaison de mots joués passe par cette clé, jamais par la forme tapée.
- **`findWord` refuse de deviner** : si deux mots de la catégorie sont à une
  lettre de ce qui a été tapé, la réponse est rejetée plutôt qu'arbitrée. La
  tolérance ne s'applique pas non plus sous quatre lettres. Sans ces deux
  garde-fous, elle transforme le jeu en distributeur de points.
- **La recherche approchée tourne à chaque frappe** : elle ne scanne que les
  mots de la bonne initiale, filtrés par longueur (0,005 ms sur les 23 000
  animaux). Toute évolution qui la ferait parcourir le dictionnaire entier est à
  refuser — c'est le chemin chaud de l'interface.
- **La notoriété est calculée au chargement du dictionnaire**
  (`rankNotoriety`), pas à la volée : c'est un rang dans la catégorie, donc elle
  dépend de l'ensemble du fichier et ne peut pas se déduire d'une entrée seule.
- **Le chrono se recalcule depuis `Date.now()` à chaque frame**, pas en cumulant
  le delta : un onglet en arrière-plan suspend `requestAnimationFrame` mais pas
  l'horloge murale.
- **Tout appel à `src/lib/cloud.ts` répond par une valeur de repli** plutôt que
  de lever : le jeu doit rester jouable sans projet Supabase, et une panne de
  synchronisation ne coûte qu'un classement périmé.
- **L'app mobile embarque `dist/` tel quel** : un changement web n'y arrive
  qu'après `npm run android:sync`. Tout ce qui touche au téléphone passe par
  `src/lib/native.ts`, qui ne fait rien dans un navigateur — un plugin
  Capacitor appelé ailleurs lève sur le web.
- **Pas de lien relatif vers une autre page dans l'app mobile** : il ferait
  quitter le jeu à la WebView sans retour possible. D'où `VITE_PRIVACY_URL`,
  une adresse complète ouverte hors de l'app.
- **Les avatars et couleurs gagnés ne sont stockés nulle part** : ils se
  déduisent du profil (`src/domain/achievements.ts`). Changer un seuil redistribue
  donc les déblocages de tout le monde, y compris vers le bas ; l'avatar porté
  reste valide même s'il redevient verrouillé.
- **Le compte connecté survit hors ligne** : `fetchAccount` rend
  `'unreachable'` quand le serveur ne répond pas, distinct de `null` (aucune
  session sur l'appareil), et l'interface garde alors le compte mis en cache
  (`loadAccount`). Sur téléphone, la session Supabase vit dans les
  préférences natives (`authStorage`, `src/lib/native.ts`), pas dans le
  localStorage de la WebView que le système peut reprendre.
- **Se connecter doit attendre l'envoi de la partie** (`pushing` dans
  `src/App.tsx`) : la fusion déplace les parties du compte anonyme puis
  l'efface, et une partie encore en vol partirait avec lui.
- **Un interstitiel entre deux parties, celui de l'offre de catégorie éteint** :
sur le téléphone, après le récap des mots et avant le bilan, à la 3e, 7e, 13e,
21e, 31e… partie finie de la session (`INTERSTITIAL_BREAKS`,
`src/domain/adBreaks.ts`, la même place et la même règle que le midgame de
CrazyGames, `MIDGAME_BREAKS`), par `host.breakAfterRecap`
(`src/platform/app.ts`), jamais pour un Premium (`isPlus` : la pause épargnée
compte dans `adsSkipped`) ni quand la fonctionnalité `adBreaks` (ouverte par
défaut) est fermée, et rien dans un navigateur.
`ADS_ENABLED` (`src/domain/unlocks.ts`) et la fonctionnalité `ads` ne
coupent que l'interstitiel d'une offre de catégorie, qui reste éteint ; la
récompense du bilan et la tentative de plus au défi du moment passent par
`rewardedAdsOpen` (`src/platform/index.ts`), qu'aucune des deux ne ferme.
- **La pub se prépare avant la pause qui la porte** : consentement et
chargement prennent des secondes, et une pub pas encore chargée à sa pause
est sautée (`unavailable`) plutôt que montrée en retard. L'interstitiel se
charge deux parties avant sa pause (`nextBreak`, `prepareInterstitial`), la
pub récompensée dès l'ouverture du bilan (`prepareRewarded`) — jamais en
partie, où le formulaire de consentement couvrirait le chrono. Les blocs de
test de Google ne servent qu'en développement (`TESTING_UNITS`,
`src/lib/native.ts`) : un build de release sans `VITE_ADMOB_REWARDED_ID` ou
`VITE_ADMOB_INTERSTITIAL_ID` ne montre pas ce format plutôt que d'en servir
une de test à un joueur — d'où `.env.local` à copier dans tout worktree qui
publie. `admobAppId` (`android/gradle.properties`) reste obligatoire, sinon le
SDK plante au lancement — ne jamais cliquer sur les vraies pubs depuis son
propre téléphone.
- **Demontoon est ajouté côté client** (`completeBoards`, `src/domain/boards.ts`,
  et `completeLeaderboard` pour la page des classements, qui recompte les
  rangs), pas en base : il ne figure qu'aux classements de meilleure partie du
  jour et de la semaine, et disparaît dès que le compte de ce nom a une vraie
  partie sur la période.
- **La montée au classement de fin de partie ne dépend pas du serveur**
  (`projectBoards`, `src/domain/boards.ts`) : elle part du classement lu au
  lancement de la partie, où le score de la partie prend sa place, et ce que
  le serveur rend ensuite ne fait que rafraîchir l'accueil. Le dernier
  classement lu reste sur l'appareil (`saveBoardsMemory`) et s'affiche quand
  le serveur ne répond pas — ceux du jour et de la semaine en cours
  seulement (`boardsStillValid`).
- **Rien de ce qu'un client lit souvent ne recompte toute la base** (0110,
  0142) : les classements se lisent dans `board_cache`, refait toutes les cinq
  minutes pour le jour et la semaine, toutes les heures pour ce qui se compte
  depuis toujours et les découvertes ; la part des mots (`word_popularity`)
  dans `word_popularity_cache`, refait toutes les heures, et lue par langue,
  page par page — l'API ne rend jamais plus de 1 000 lignes. Une lecture
  nouvelle qui agrégerait `runs` ou `run_words` à l'appel passe par un cache du
  même genre. Depuis 0153, `run_words.played_at` recopie la date de la partie
  (posée par un déclencheur, jamais par le client) : une question « ce mot
  a-t-il été joué tel jour » se règle dans l'index `(category_id, word,
  played_at)` sans relire `runs` ; les usages de `word_popularity_cache`
  suivent chaque insertion et suppression de `run_words`, et l'heure ne
  recompte plus que le total des parties (`word_popularity_total`).
- **Les joueurs ordinateur sont hors classements** (0024, `bots`) : Maxitoon et
  Terretciel jouent toujours — la liste d'amis et les défis les lisent —, mais
  `leaderboard_board`, `leaderboard_stat` et la vue `leaderboard` les écartent
  par leur compte, jamais par leur nom, qu'un vrai joueur peut porter. Le seul
  score maison d'un tableau reste Demontoon, ajouté côté client.
- **Un tricheur est mis au soft ban, sans le savoir** (0160, `board_bans`) :
  ses parties restent en base et sur ses écrans, mais aucun classement ne le
  compte plus. Une partie de plus de 50 mots l'y met d'office
  (`QUIET_WORDS`, `src/domain/fairPlay.ts`, et le déclencheur
  `board_ban_on_long_run`, à tenir égaux : le record honnête est à trente),
  le reste s'ajoute à la main. L'appareil qui le sait (`my_board_ban`,
  `loadBoardBan`) n'envoie plus ses scores au classement du portail.
- **Une découverte se juge contre les sept jours qui précèdent la partie**, pas
  contre la semaine calendaire : un mot écrit dimanche soir n'est plus une
  découverte lundi matin.
- **Le thème forcé passe par `data-theme` sur `<html>`**, posé avant le premier
  rendu (`src/main.tsx`) : chaque jeton sombre de `styles.css` existe donc en
  deux blocs (média et attribut), à tenir identiques.
- **Aucun texte d'interface en dur dans `src/ui/`** : tout passe par `useT()`
  (`src/i18n/`). `fr.ts` est la référence typée — une clé ajoutée là et
  oubliée dans une autre langue casse le build. Les noms français des
  catégories et des couleurs restent dans le domaine (`CATALOGUE`, `PALETTE`),
  que `fr.ts` relit ; les autres langues les traduisent par identifiant, et un
  test vérifie qu'aucune n'en oublie. Le domaine et `cloud.ts` rendent des
  identifiants (palier de rareté, `AuthError`), jamais des phrases.
- **Une réponse se compare sous sa forme compacte** (`compactWord`) : ni
  accents, ni espaces, ni ponctuation. `WordEntry.key` garde en revanche ses
  espaces, car c'est le nom sous lequel le serveur range les compteurs d'usage.
- **Le son ne révèle rien que l’écran ne montre** (`src/lib/sound.ts`) :
  pendant la frappe, il dit seulement « mot nommé » ou « à une lettre près » ;
  le palier de rareté ne s’entend qu’à la validation. Comme `cloud.ts`, le
  module ne lève jamais, et un navigateur n’ouvre le son qu’après un geste :
  `armSound()` réveille le contexte au premier toucher, un son demandé avant
  est perdu, la musique attend.
  Hors partie, tout bouton clique et tout champ de texte tape par deux
  écouteurs globaux (`src/App.tsx`) : un champ qui joue ses touches lui-même
  (celui de la partie, du tutoriel) porte `data-keys`, sinon il sonne deux
  fois.
- **Les récompenses d'XP pour un mot proposé sont décidées côté serveur**
  (`accept_word`), jamais par le client — et depuis 0007, seules les fonctions
  du serveur peuvent l'appeler.
- **Les règles de modération vivent en SQL** (`settle_review`, 0059, 0078, 0119, 0120), pas
  dans le domaine : de sept à deux « correct » selon le stock de la langue
  (revues en attente plus réserve, `moderation_stock`) — plus il attend de mots,
  moins il en faut, paliers dans `moderation_stock_steps` —, deux « incorrect »,
  chaque « je ne sais pas »
  demandant deux « correct » de plus (plafond quinze) et une demi-voix de plus
  pour bloquer (plafond sept), les cas spéciaux restant à un super modérateur
  seul. **Une langue de moins de dix modérateurs se contente de deux
  « correct »** (`thin_language`, 0078) : `moderators.lang` dit la langue de
  chaque juge — « fr » tant qu'il n'a rien ouvert, celle de la file qu'il ouvre
  ensuite (`top_up_moderation`) —, et le seuil se lit sur la langue de la revue.
  Le recrutement suit le stock dans l'autre sens : l'offre de niveau ou de mots
  acceptés ne sort à l'accueil que si la langue a moins d'un juge pour
  `moderation_staffing.words_per_moderator` mots qui attendent
  (`moderators_wanted`) ; une invitation posée sort toujours.
  Super modérateur est un rôle donné à la main
  (`moderators.super`, 0047), plus un rang gagné : son vote compte double, sans
  faire entrer un mot à lui seul — deux personnes sont toujours nécessaires,
  même à deux voix. Il s'obtient aussi seul, par un score excellent (0116) :
  **ce qui touche tous les joueurs demande donc `is_admin()`, jamais ce rôle**
  (0170) — fonctionnalités, Premium offert, nomination, espionnage, ajouts,
  retraits et corrections d'office. Un joueur promu avait changé
  trente-cinq fonctionnalités en huit minutes (18 décembre 2026).
  `src/domain/moderation.ts` ne garde que ce que l'interface doit
  savoir (taille de session, lecture d'un glissement). La modération suit la
  langue de l'interface : un modérateur ne voit que les mots préfixés de la
  sienne.
- **Les garde-fous de la modération se mesurent au verdict final** (0116, en
  SQL comme le reste) : un joueur propose au plus 10 mots par jour de Paris,
  30 s'il voit 70 % des siens acceptés, 3 s'il en voit 70 % refusés
  (`proposal_quota`, une ligne réglable sans migration) ; le client lit
  `proposal_room` avant d'envoyer et garde le reste sur l'appareil, le déclencheur `word_submissions_guard`
  écarte sans erreur ce qui dépasse (une erreur bloquerait l'envoi en bloc des
  versions d'avant). Plus de 80 %
  refusés sur quinze jugés : ban de proposition d'office, propositions en
  attente retirées ; la moitié sur dix : le profil remonte aux super
  modérateurs (`proposer_reviews`, `profile_queue`, `judge_profile`), qui
  confirment ou lèvent aussi les bans d'office. Le score d'un modérateur
  (`moderators.score`, 0–100) compare ses votes tranchés au sort du mot — un
  refus partagé compte double, une validation refusée coûte double — et se
  recalcule dans `settle_review` ; sous 50 après vingt votes, son « correct »
  pèse une demi-voix, sans qu'on le lui dise ; à 90 après soixante, le jeu lui
  offre le rôle de super modérateur (`offer = 'super'`), un refus étant
  définitif. La file montre les raisons des votes précédents (`reasons`).
  Les joueurs maison échappent au plafond et au jugement. Les tests SQL
  lèvent le plafond dans `helpers.sql` : un fichier qui le teste le remet.
- **La modération paie l'accord, après coup, jamais le volume** (0143,
  `moderation_rewards`) : quand un mot est tranché, chaque « correct » ou
  « incorrect » qui suivait le verdict rapporte `moderation.xpPerVerdict`,
  ajouter et refuser à égalité — le score d'exigence, qui pèse double un refus
  partagé, n'entre pas ici —, au plus `moderation.rewardedPerDay` votes payés
  par jour de vote (Paris) ; « je ne sais pas » ne rapporte ni ne coûte.
  L'XP du profil s'écrivant depuis l'appareil (`pushProfile`), le serveur ne
  la verse pas : le modérateur la récupère d'un bouton
  (`claim_moderation_rewards`, qui rend aussi les mots tranchés, 0147), une
  fois, et le jeu l'ajoute au profil en les faisant défiler (`ClaimPop`) ;
  avant, « Mes demandes » et la fin de session ne font que regarder
  (`peek_moderation_rewards`, qui ne marque rien). La fin de session
  (`ModerationDone`) enchaîne la suivante dès que la file a cinq mots, cumule
  l'XP récupérée sur la série et dit la journée (`day` : votes en attente de
  verdict, votes payés et plafond), pour ne jamais promettre d'XP qu'un vote
  ne rapportera pas. La file de la planche debug n'écrit rien : un vote y
  répond `pending`. Le classement `moderation` compte
  ces votes confirmés, sans les voix allégées (`lax_moderator`).
- **Une carte sur dix environ est un témoin** (0144, `moderation_witness`) :
  un mot déjà tranché sans doute ni voix contre, depuis plus d'un jour,
  accepté ou refusé à chances égales, que `fetchModerationQueue` glisse au
  hasard dans la session sans rien qui le distingue (ni raisons, ni
  correction possible en plus : 0146 l'ouvre comme aux autres, et
  `editSpellings` répond `ok` sans rien écrire). Son vote (`cast_witness_vote`) ne touche pas au mot et
  répond comme un vote qui ne tranche rien ; il nourrit tout de suite le
  score, symétrique — un accord vaut un, un désaccord un —, donc le poids du
  vote et l'offre de super modérateur. Ni XP ni classement.
- **« Mes demandes » montre l'effet des voix d'un modérateur**
  (`moderation_impact`, 0145) : mots entrés avec son « correct », bloqués avec
  son « incorrect », et le plus joué des premiers sur sept jours, lu mot par
  mot par l'index `run_words (category_id, word)` — jamais toute la table.
- **Une demande d'ajout porte plusieurs graphies** (0146,
  `edit_review_spellings`, `word_review_spellings`) : tant qu'elle attend,
  tout modérateur corrige la principale, en ajoute, en change ou en retire
  (six au plus), même après des votes ; le geste vaut son « correct » et
  demande un « correct » de plus (`respelled`). Une graphie déjà au
  dictionnaire (`known`) ou attendue ailleurs (`taken`) est refusée, jamais
  fusionnée. Acceptées, les autres graphies entrent comme formes du mot
  (`dictionary_words.of`) : le jeu les charge avec la clé du mot
  (`CommunityWord.of`), et l'import les range dans
  `scripts/community-aliases.json`, à commiter avec `community-words.json`,
  qui n'en porte aucune.

- **Une file de modération courte se remplit toute seule** (`top_up_moderation`,
  0019, 0037, 0052) : ouvrir « Mes demandes » avec moins de cinq mots à juger
  complète la file à cinq depuis la réserve, super modérateur compris,
  proposés par un joueur ordinateur — c'est aussi l'ouverture qui dit au serveur
  dans quelle langue ce modérateur juge (`moderators.lang`, 0078). Ses mots
  (`scripts/moderation-reserve.json`) doivent manquer aux dictionnaires : un
  mot déjà connu ferait voter les modérateurs pour rien, le script le jette.
  **Un seul versement par heure, toutes langues confondues** (0023,
  `moderation_topup`) : l'heure ne ferme que le versement, jamais la
  modération — les mots versés restent à juger pour tout le monde —, et
  seul un versement non vide la referme. `src/App.tsx` ne rafraîchit
  qu'à un versement non nul : les autres découvrent ces mots à leur propre
  ouverture de l'écran.

- **Les pouvoirs sont des règles du domaine** (`src/domain/powers.ts`,
  `run.ts`), pas des effets d'interface : la partie porte ses pouvoirs et
  leurs charges (`Run.powers`, `Run.charges`). « Joker » et « chut » sont des
  sorts que `inspect()` juge comme n'importe quelle réponse (verdict `spell`),
  et seulement quand la catégorie ne connaît pas le mot — même déjà joué, un
  mot connu reste `already`. Leurs mots par langue viennent de l'i18n et
  passent par le `Judge`, comme les mots connus par lettre.
- **Divination montre ce qu'`advance` distribuera** : `nextPrompt()` ne dépend
  que de la graine et de `drawn`. Magie tire donc sa lettre sur un autre flux
  et ne touche pas à `drawn` — sinon l'aperçu mentirait.
- **Silence ne suspend pas `useElapsed`** : l'horloge murale continue, c'est
  `remainingSeconds()` qui rend le temps tenu (`heldSeconds`, au plus
  `HUSH_SECONDS`). Le son s'étouffe par un filtre sur le bus maître
  (`setHush`), musique comprise.
- **Permutation vit dans la session** (`swapsLeft`), pas dans la partie : un
  échange recrée la partie avec `createRun`, qui remettrait ses charges à zéro.
- **Pouvoirs possédés et portés restent sur l'appareil**, comme les
  catégories : le serveur ne garde que les totaux. Ils se déduisent du niveau
  (`powerPicksOwed`), donc un autre appareil se les voit simplement reproposer.
  Seule exception, la partie envoyée emporte les pouvoirs qu'elle a joués
  (`runs.powers`, 0025) : la fiche d'un joueur (`spy_profile`) en tire ce
  qu'ils rapportent. Une partie de robot ou de défi n'en porte aucun.

- **Un défi n'est équitable que si tout le monde tire les mêmes couples** :
  même graine, mêmes catégories, `avoid` vide, et pas de mots de la
  communauté dans le `Judge` (ils déplacent les lettres jouables et leurs
  poids). Permutation est écarté (`BARRED_POWERS`) : il changerait la liste.
  Toute règle de tirage nouvelle doit rester fonction de la graine et des
  dictionnaires embarqués seuls.
- **La partie d'un robot en défi n'existe que rejouée** (`withBotRuns`,
  `src/state/botRuns.ts`) : le serveur la marque jouée sans score ni mots, et
  chaque client la rejoue depuis la graine avec un `Judge` sans compteurs
  d'usage. Tout ce que `playBot` lit doit donc être identique sur chaque
  appareil — un changement de dictionnaire change aussi les parties de robot
  déjà jouées.
- **Une partie jouée n'est jamais perdue pour un serveur qui ne répond pas**
  (`pushRun`, `flushUnsentRuns`, 0112) : un compte qui n'a pas pu l'envoyer
  la garde sur l'appareil (`loadUnsentRuns`), avec le compte qui l'a jouée,
  et elle repart avec la partie suivante qui passe ou au lancement, datée de
  l'heure où elle a été jouée — quatorze jours au plus, l'envoi se comptant sur
  `sent_at`, que le serveur pose. Les colonnes facultatives ne tombent que
  sur un refus de colonne, jamais sur un serveur saturé, qu'un nouvel essai
  ne faisait que charger. Les parties perdues pendant les pannes des 23 et
  24 novembre 2026 se rattrapent une fois par appareil depuis l'historique
  (`catchUpLostRuns`), graine à 0 : l'historique ne la garde pas. Le suivi
  d'usage garde de même son lot quand le serveur est trop chargé.
- **Une partie de défi ne passe jamais par `pushRun`** : `pushChallengeRun`
  l'envoie à son défi, hors classements et hors rareté — et, comme une partie
  seule, la garde sur l'appareil quand le serveur ne répond pas
  (`loadUnsentChallengeRuns`, renvoyée avec `flushUnsentRuns`) ; jusque-là,
  `fetchChallenge` la tient pour jouée, pour qu'elle ne se rejoue pas, et
  `applyChallengeRun` ne touche ni au record ni à `lastPrompts`.

- **Une partie de duel n'est qu'un journal de coups datés** (`src/domain/duelLog.ts`,
  spec `docs/duel-synchro.md`, règles 5 depuis 0165) : chacun joue la **même
  partie solo, à la même seconde** — même graine, mêmes catégories,
  `DUEL_RUN_TUNING`, `createRun({ shared: true })`, donc le couple n° k est le
  même pour tous —, et déclare sa propre partie : `vote`, `powers`, `word`,
  `skip`, `cast` (Silence, Magie), `end`. Le serveur numérote les coups
  lui-même, ne juge rien, et chaque appareil rejoue le journal sans
  dictionnaire (`replay`) : un mot porte son couple, ses points, son palier et
  ses marques de pouvoir (`wordMove`, 240 caractères au plus). Le juge du duel
  n'a ni foule ni mots à soi (`createJudge(packs, {own:{},crowd:{}})`) : un mot
  déjà joué ne donne ni bonus ni malus. Toutes les pauses sont des heures de la
  table (`voteEndsAt`, `runStartsAt`, `absentAt`, `overAt`, `recapTiming`),
  jamais des minuteries d'écran : le vote, le départ et le récapitulatif
  tombent au même instant chez tous. Échange est fermé (`DUEL_CLOSED_POWERS`),
  il changerait la suite de couples. Classement : partis en dernier, puis
  score, puis nombre de mots, puis le dernier mot le plus tôt (`duelRanking`).
  Les joueurs ordinateur ne s'invitent plus que sous `debugBoard` : leur partie
  se rejoue de la graine sur chaque appareil (`botRuns`, `withBots`), rien
  n'est écrit pour eux.
- **Deux sources pour la même table** (`src/state/duel.ts`) : `online`, la
  table du serveur (0046), réveillée par Realtime quand la fonctionnalité
  `realtime` est ouverte (Broadcast privé `duel:<table>` et
  `duel-invites:<joueur>`, une sonnette sans donnée, 0121 puis 0127) et relue
  sinon toutes les 450 ms en partie ; `liveTransport()` (`src/lib/live.ts`)
  choisit, et le relevé reste toujours le filet, étiré à 3 s en partie et 2,5 s
  au salon tant que le canal est abonné, revenu à sa cadence dès qu'il tombe.
  En partie, un battement `duel_seen` (0141) tient `seen` à jour toutes les 2 s
  sans relire, et la présence se juge à l'heure de la dernière relecture
  (`silenceOf`, `readAt`), pas à l'horloge — sans quoi `seen` vieillirait
  entre deux relectures au-delà de `DRIVER_SILENCE` et le meneur changerait de
  main ; un serveur sans 0141 ramène le filet à 1 s. Une sonnerie porte le
  `seq` du coup : déjà lu, il ne coûte aucune lecture ; un réveil pendant une
  relecture en relance une derrière (`docs/realtime-migration.md`). `realtime-js` se
  charge à la demande (`src/lib/realtime.ts`), jamais dans le premier bundle ;
  sans client connecté depuis des jours, `realtime.messages` perd ses
  partitions, et `duel_ring` se tait alors au lieu d'envoyer (0127) ; cette relève
  fait de `duel_sync` l'appel le plus fréquent du serveur, qui ne doit rien
  recompter par place (0126 : la population du classement, quatre fois par
  place, saturait l'instance le soir du 27 novembre 2026) —, et `local`,
  contre les joueurs ordinateur sans serveur, celle de `duel.html` et de la
  planche debug — un joueur sans compte nommé n'y a plus accès, l'écran lui
  propose la connexion. Le serveur ne juge rien : il vérifie seulement qu'un
  coup vient du joueur de sa place. Le « meneur » — le premier joueur présent
  qui relit encore la table — ne déclare plus que la clôture d'un absent
  (`driverMove`, `timeout` une fois `absentAt` passé).
- **Il n'y a qu'un défi** (0150, fonctionnalité `challenges`) : chacun a
  son code dès sa création (`challenges.code`, six caractères, ni 0, O, 1 ni
  I — `challenges.open` reste, toujours vrai, pour les versions livrées), le
  chef y invite ses amis et n'importe qui y entre par le lien, anonymes
  compris — affichés « Anonyme », avec sous leur propre ligne « Connecte-toi
  pour afficher ton nom » —, trente places, **jamais de pouvoirs**
  (`challenges_one_kind`). Il se ferme vingt-quatre heures après sa création ;
  son bilan sort plus tôt quand tous ses invités ont joué, deux au moins, et
  que personne n'est entré par le lien (`challenge_players.by_link`). « Défier
  mes amis » au bilan ou « Lancer sans ami » passent par
  `create_open_challenge`, qui seul accepte un anonyme. Un hôte qui garde ses
  joueurs sur sa page (Playgama, `host.challengeLinksOff`) n'a ni lien ni
  « Lancer sans ami » : le défi s'y remplit par les amis. Le lien est la page d'invitation
  (`invite.html?d=…`, `challengeUrl`), qui reconnaît l'appareil du visiteur
  (un grand « Jouer » à son logo, les deux autres supports plus petits dessous,
  en haut et de nouveau sous le podium que lit `challenge_board`, 0135) et ne
  mène **jamais à la version web** : Android, l'app
  (`lettreminute://defi/…`, `onAppLink`) ou le Play Store, le code dans le
  referrer (`defi=`) et le presse-papiers (`LM-D-…`) ; iPhone et ordinateur,
  la page du jeu sur CrazyGames sous la forme de sa propre
  invitation (`czy_invite_params=defi%3D<code>`), sans nommer le portail. Un
  nouveau joueur fait d'abord le tutoriel, puis la partie du défi se lance
  seule, sans carte (`challengeAfterLesson`). Sur le portail, le lien partagé est celui du
  portail (`host.challengeLinks`, paramètre `defi`) et va au presse-papiers,
  jamais à une feuille de partage. La carte (`ChallengeInvite`) lit
  `challenge_preview` sous le rôle `anon` : l'invité du portail joue sur cet
  aperçu sans compte, et son score attend sa connexion (`guestRun`) pour
  rejoindre et partir. La fusion d'un anonyme garde ses places de défi
  (`complete_merge`, 0133). Pushs `joined` (première arrivée, au chef) et
  `passed` (dépassé) — le chef apprend la première arrivée même sans avoir
  joué, et un joueur n'en reçoit qu'un toutes les six heures par défi et trois
  par jour de Paris tous défis confondus (0140) — la fonction Edge
  `push` doit être redéployée avec la migration. L'image de résultat se dessine
  sur un canvas (`resultCard.ts`), ne nomme aucun mot d'un défi, et part par le
  plugin natif `ShareImage` (pas de module Filesystem). L'aperçu d'un lien
  dans une messagerie vient d'un Worker Cloudflare (`worker/challenge-preview/`,
  son README) : « Viens jouer à Lettre Minute avec <nom> » pour les robots,
  redirection vers `invite.html?d=…` pour les personnes. **Il ne lit jamais
  Supabase** : le nom et la langue voyagent dans le lien (`?de=…&l=…`,
  `challengeUrl`), l'image est `invite-card.png`. Le lien ne passe par lui que
  si `VITE_CHALLENGE_LINK_BASE` est posée.
- **Le duel est dans l'app, derrière le bouton des défis** : quand la
  fonctionnalité `duel` est ouverte, « Créer un défi » passe par l'écran de choix
  (`PlayTogether`) entre le duel en direct et le défi 24 h. Une invitation à une
  table attend sur l'accueil (`DuelInviteCard`, relue toutes les 15 s). L'hôte
  retire quelqu'un du salon par un appui long et une confirmation, jamais d'une
  touche ; l'expulsé rentre à l'accueil, qui le lui dit (`DuelBanner`). Les
  pouvoirs se choisissent au salon (`wear`, mêmes emplacements qu'en partie
  seule). Seul à la table, sans invitation en route, la partie classée en
  différé prend la place de « Prêt » (`onPool`) : la table se quitte et la
  partie part aussitôt. Huit places entre amis (`duel_max_seats`), un contre un en classé.
  La partie est l'écran de la partie seule (`RunScreen`) avec la course des
  scores des autres (`racers`), jamais leurs mots ; le récapitulatif, couple
  par couple, révèle les réponses de la main vide au meilleur mot, badges de
  pouvoir compris, puis le podium. Les styles vivent dans `src/duel.css`,
  chargé avec l'écran. `duel.html#auto` fait jouer une table locale toute seule.
  Ses règles s'expliquent d'elles-mêmes au premier lancement (`DuelTutorial`,
  `lettre-minute.duel-rules.v1`, gardée par `clearLocalData`) : trois saynètes
  en boucle — le vote, la même partie chez chacun, la course des scores —,
  musique coupée le temps des règles, que le salon rouvre par « Revoir les
  règles ».
  Sous 640 px de haut — le clavier ouvert, que l'app rétrécit
  (`resize: 'native'`) — la partie se resserre pour que le couple, le champ et
  ses deux boutons restent au-dessus des touches.
- **Le matchmaking du duel est une file serveur** (`duel_matchmake`, 0072) :
  un joueur nommé s'y met, le suivant de sa langue l'apparie, le serveur ouvre
  la table (l'hôte est celui qui attendait) et assoit les deux ; chacun la
  retrouve à sa lecture suivante et se déclare prêt tout seul (`quick`). Un
  joueur qui ne relit plus la file en sort au bout de 20 s, un blocage dans un
  sens ou l'autre empêche l'appariement. Il vit derrière la fonctionnalité
  `duel`, comme le reste du duel, et demande un compte nommé sur chaque version
  qui l'ouvre : CrazyGames le propose à son joueur connecté (0073), et n'offre
  pas la carte à son invité, qui joue la table des joueurs maison.
- **La file classée propose avant d'asseoir** (`duel_queue_poll`, 0122) : un
  appariement ouvre une table classée (`ranked`) dont chacun a 20 s pour
  accepter (`duel_offer_answer`, qui n'est que le « prêt » du salon) ; qui
  laisse passer sort de la file, qui avait accepté y revient à sa place.
  Le premier qui relit la file après l'échec la referme pour tous, mais la
  ligne d'un silencieux reste accrochée à la table fermée jusqu'à sa propre
  lecture, qui lui dit « manqué » (0124) — l'effacer le remettait en file sans
  un mot. Pendant le tour d'un autre, la table se voile (`stage--duel-watching`,
  jeton `--watch-veil`).
  L'écart d'Elo accepté s'élargit avec l'attente (`duel_rating_window`, ouvert
  à 30 s), l'attente estimée sort de `duel_queue_log`. Personne en face dix
  secondes après l'attente annoncée (`botMatchAfter`, dont les clés
  `ranked.bot*` gardent le nom) : la recherche propose la file en différé.
  **Il n'y a plus de bot de niveau** (décembre 2026) : ni partie locale contre
  « Bot » en classé, ni repli sur lui quand le serveur se tait — la recherche
  reprend. `duel_report_bot` et la fonctionnalité `rankedBots` ne restent que
  pour les versions d'avant qui le lancent encore. La file vit dans
  `src/App.tsx` (`useDuelQueue`, `src/state/duelQueue.ts`), pas dans son
  écran : elle continue à l'accueil (`QueuePill`) et derrière la table des
  joueurs ordinateur, se met en veille hors de l'accueil (`busy`), et toute
  autre table (amis, invitation, salle du portail, reprise) l'annule.
  `duel_matchmake`, celui des versions livrées, reste en place et cohabite :
  il assoit sans proposer, sur une table non classée — et le client retombe
  dessus quand le serveur n'a pas 0122.
- **L'Elo se règle sur des rapports, pas sur un jugement** (`duel_report`,
  `duel_settle`) : le serveur ne juge pas les mots, chaque appareil envoie
  l'ordre d'arrivée rejoué, et le règlement ne l'accepte que concordant et
  soutenu par le journal (un temps écoulé, un abandon ou une place quittée
  pour chaque perdant). Un désaccord annule la table (`voided`). Elo par
  paires, sans placements, réglé sur la population (0123) : le départ est
  Argent III (950) tant que moins de 50 joueurs ont atteint l'Or, Bronze III
  (800) ensuite (`duel_start_rating`) ; K 60 sur dix parties, 40 jusqu'à
  vingt, puis 20, doublé tant que moins de dix joueurs sont Diamant
  (`duel_k_boost`) ; les Maîtres n'existent qu'à partir de dix Diamant
  (`duel_masters_open`, `masterRank` côté client) ; une semaine
  sans partie, puis 5 par jour (150 au plus, jamais sous 950), lu à la volée
  (`duel_effective_rating`) et figé au règlement suivant.
  `src/domain/ranked.ts` en est le double exact — changer l'un sans l'autre
  fait mentir l'écran (`ranked.test.ts` et `supabase/tests/50_ranked_duel.sql`
  tiennent les mêmes cas). **L'Elo ne s'affiche jamais** : l'écran montre un
  rang (`standing`, `LeagueChip`) — Bronze III à Diamant I, et « Maître
  n° 1 à 10 » pour le top 10 du classement. Jamais de joueur ordinateur ni de
  table d'amis classés.
- **Les files classées en différé remplacent le bot de niveau** (0130, 0148,
  `src/domain/pool.ts`, fonctionnalité `rankedPools`, ouverte à tous) : à
  l'heure où le bot partait, la recherche propose un bouton — rien ne part
  tout seul. Une file est une graine du catalogue partagé, d'une seule langue,
  jouée en partie solo de 60 s avec les pouvoirs portés, sauf Permutation
  (`BARRED_POWERS`), qui changerait la liste des couples : Divination et Magie
  gardent un tirage fonction de la graine seule (0155). La place range ses
  pouvoirs (`duel_pool_entries.powers`), que l'adversaire voit dès la course
  (le fantôme), au bilan et dans l'historique (`RivalPowers`) ; une version
  d'avant envoie sa partie sans, par l'ancienne signature de
  `duel_pool_submit`. Les pouvoirs se débloquant avec le niveau, l'Elo en
  dépend un peu. **C'est un duel un contre un** :
  chaque place prise tire un adversaire (`duel_pool_entries.opponent`), la
  partie gardée la plus récente d'un autre joueur, contre qui l'on court
  (`rivals`) et se règle une fois pour toutes — chacun ses points, sans bonus
  pour un mot seul, l'Elo du duel bougeant de `K × (résultat − attendu)` pour
  les deux. Le bilan rend ses mots, lettres comprises, une fois ma partie
  jouée ; avant, le fantôme n'a que des points et des heures. **Une file ne
  garde que ses quatre dernières parties jouées** (`duel_pool_kept`) : sa cote
  est leur moyenne (la cote de chacun à sa place prise) et glisse avec ceux
  qui la jouent, et un joueur la rejoue dès que sa partie en est sortie,
  quatre parties plus tard — places et paires se désignent donc par la
  partie (`duel_pool_entries.id`), jamais par le joueur. L'écart de cote
  accepté s'élargit avec le temps depuis sa dernière partie, et vingt-quatre
  heures sans partie la ferment. `pool.ts` est le double de
  `duel_pool_pair_scores` et `duel_pool_deltas` (`pool.test.ts` et
  `supabase/tests/52_ranked_pools.sql` tiennent les mêmes cas). Seul
  l'arrivant compte une partie ; une place pas jouée en cinq minutes se règle
  à 0 point et ne reste pas dans la file. **Chaque partie n'a qu'un duel**,
  même quand plusieurs arrivants la tirent : le sien, ou pour l'ouvreur celui
  du premier qui joue sa grille, qu'il retrouve à l'accueil (`poolNews`) ;
  les suivants se règlent contre elle sans la faire bouger ni se montrer à
  son joueur (`duel_pool_pairs.first_counts`) —
  plusieurs bilans en une seule carte, un duel par ligne repliée sur ses
  mots (`PoolDigest`) —, et toutes ses parties classées, direct et différé,
  dans le dernier onglet du classement du duel (`RankedHistory`,
  `duel_ranked_history`). La
  planche debug en joue une fausse de bout en bout (`src/debug/fakePool.ts`).
  Sans réponse du serveur, la recherche reprend. **La première partie d'un
  joueur sur une file compte aussi comme une partie seule** (0154,
  `PoolSeat.fresh`, `Session.poolCounts`) : le client l'envoie en plus par
  `pushRun`, donc aux cinq classements solo, aux découvertes et à
  l'historique, et elle bat le record (`applyPoolRun`). Une grille rejouée,
  dont le bilan a montré les lettres, ne compte que pour son duel.
- **Chaque client dit ses règles de duel** dans `X-Client-Info` (`duel=`,
  `DUEL_RULES`, 5 depuis le duel synchro), chaque place les garde au salon
  (`duel_seats.rules`). Depuis 0165, une app d'avant les règles 5 ne prend plus
  de place ni de file (`duel_outdated`) et une table où l'une reste assise ne
  part pas (`duel_ready` rend `outdated`) : l'ancien duel tour par tour est
  fermé. Ses règles (draft, réserves, échos, usure) ne vivent plus que dans
  les migrations d'avant ; une règle nouvelle monte `DUEL_RULES` et passe par
  ce même verrou. Les tests SQL jouent un client d'aujourd'hui par défaut
  (`tests.login`).
- **Défis plus faciles** (0139) : les trois premiers couples d'un défi — et
  d'un duel, partie partagée — tirent leur lettre parmi les `EASY_LETTERS`
  (cinq) de leur catégorie qui ont le plus de mots connus
  (`run.easyOpening`, figé dans `challenges.tuning`, 0 pour un défi d'avant,
  une partie seule, le défi du moment ou une file classée). Le dictionnaire
  seul en décide, jamais la foule : le tirage reste rejouable.
- **Les classements sont une page entière** (`LeaderboardsScreen`) : le
  tiroir du menu ne les montre plus, `Menu` passe la main à l'app par
  `onBoards`. Solo, Défi et — compte nommé et duel ouvert — Duel.
- **Partir en pleine partie, c'est abandonner** (`resign`, `duel_resign`) :
  un coup du journal que seul le serveur écrit, et qui clôt sa partie tout de
  suite — il finit dernier, les autres n'attendent plus sa fin. Une
  app fermée sans quitter garde sa place : l'accueil propose de la reprendre
  quatre-vingt-dix secondes (`loadActiveDuel`, `duel_rejoin`). Les abandons
  classés et propositions manquées d'une journée coûtent une pause qui
  s'allonge tous les trois : 5 min, 15 min, 1 h, 4 h, 24 h
  (`duel_cooldown_length`).
- **La file survit à l'app fermée, sur Android** (`duel_queue_away`) : passée
  derrière pendant une recherche, l'app garde sa place dix minutes si le
  téléphone a un jeton de notification ; l'adversaire trouvé l'appelle d'une
  notification `match` (texte dans `supabase/functions/push/messages.ts`, à
  déployer avec la fonction Edge `push`) et la proposition lui laisse une
  minute. Elle est retirée (`duel_cancel`) dès que l'offre aboutit ou tombe.
  `duel_matchmake`, celui des versions livrées, ignore un joueur absent.
- **Chaque donnée dit d'où elle vient** (0072) : le client ajoute
  `platform=<android|web|crazygames|playgama|y8>` à `X-Client-Info`
  (`src/lib/supabase.ts`), et un déclencheur range cette valeur dans
  `runs.platform` et `duel_tables.platform`. Une ligne écrite par un client
  plus ancien reste `null`. Pour séparer les versions un jour, c'est cette
  colonne qu'on filtre — les classements et les rangs, eux, sont communs.
- **Les réglages du jeu se changent par migration** (`game_config`, 0125,
  `src/domain/tuning.ts`) : durées, pénalités, barème, rythme des pubs et des
  questions, pouvoirs, bonus, défi du moment, règles du duel, Elo — 88 clés.
  `update public.game_config set value = 45 where key = 'run.seconds.solo'`
  suffit, sans version. Chaque clé a dans `tuning.ts` sa valeur par défaut et
  sa plage : une valeur hors plage est ignorée (par le jeu comme par
  `game_config_value`). L'appareil lit la table au démarrage et l'applique au
  lancement suivant, jamais en pleine partie ; sans serveur,
  les défauts. Trois familles : `run.*` voyage avec la partie (`Run.tuning`),
  et un défi le reçoit figé à sa création (`challenges.tuning`), ses robots
  aussi ; `duel.*` voyage avec le duel (`Duel.tuning`), figé au lancement de
  la table (`duel_tables.tuning`) seulement si tous ses joueurs ont les règles
  3 — sinon les défauts, comme pour une version plus ancienne ; le reste vaut
  pour l'appareil. Le défi du moment garde les défauts : une semaine reste
  équitable. Le serveur lit les `ranked.*` lui-même. **Une clé nouvelle entre
  dans `SPEC` et dans une migration qui la sème** (`tuning.test.ts` compare
  les défauts du code à ceux de 0125) ; une constante qui reste dans le code
  garde son nom comme valeur par défaut, et le code qui joue lit `TUNING`, la
  partie ou le duel. La planche des fonctionnalités liste les réglages en
  vigueur.
- **Chaque fonctionnalité est un interrupteur** (`src/domain/features.ts`,
  0045) : quatre publics — tout le monde, modérateur, Premium, super
  modérateur —, une case dispo, bloquée ou neutre. Une case dispo parmi les
  publics du joueur suffit, sinon une case bloquée ferme, sinon le code
  décide. L'administrateur (0170) règle la table depuis ses options
  (`FeaturesBoard`) ; chaque appareil la lit au démarrage et ne l'applique
  qu'au suivant (`loadFeatures`), rôles compris tant que le serveur n'a pas
  répondu. Un écran lit ce qui lui est ouvert par `useFeature` ; sans
  fournisseur (planche debug, `duel.html`), tout est ouvert. Une fonctionnalité
  nouvelle entre dans `FEATURES`, et son point d'entrée se garde : la planche
  debug elle-même n'est plus ouverte qu'aux super modérateurs. Le serveur ne
  connaît pas Premium : la table ne refuse jamais rien côté serveur.

- **Le téléphone ne demande le droit de notifier qu'après une nouvelle
  amitié** (`pushOfferDue`, `src/state/pushOffer.ts`), et après la question
  du jeu (`PushOffer`) : `enablePush` enregistre sans jamais demander. Un
  « non » attend l'ami suivant.

- **`VITE_PUSH_ENABLED=true` exige `android/app/google-services.json`** :
  sans Firebase dans le build, `PushNotifications.register()` fait planter
  l'app nativement au lieu d'échouer. Le texte des pushs vit dans la fonction
  Edge (`supabase/functions/push/messages.ts`), pas dans `src/i18n/` : il
  suit `challenge.invitePop` et `challenge.overPop`, à tenir alignés.

- **Un blocage ne se dit jamais au bloqué** (`block_player`, 0014) : sa
  demande suivante répond `sent` sans rien écrire. Toute nouvelle façon
  d'atteindre un joueur (invitation, message) doit consulter `blocks`. Les
  actions « ami / bloquer » d'un nom passent par `PlayerActionsContext`
  (`src/ui/PlayerSheet.tsx`), que la planche debug remplace par des doublures.
- **Une réaction vise une chaîne que le client compose** (`trophy:<id>`,
  `word:<catégorie>:<clé>`) : le serveur ne calcule pas les trophées. Changer
  un identifiant de trophée ou une clé de mot orpheline les réactions déjà
  données.
- **Le face-à-face avec un ami se règle sur l'appareil** (`src/state/rivalry.ts`) :
  le serveur (`friend_challenges`, 0027) ne dit que qui a partagé quel défi.
  Le score réglé dépend des mots de tous et ceux des robots n'existent que
  rejoués, d'où un détail chargé et rejoué par défi, un à la fois, puis gardé
  sur l'appareil une fois le défi clos. Gagner contre un ami, c'est finir
  devant lui, pas premier.
- **Un défi vu ou écarté l'est pour le compte, pas pour l'appareil**
  (`mark_challenge_hidden`, 0041, `hideChallenge`, `src/state/challenges.ts`) :
  les marques vivent dans la ligne du joueur, sous une empreinte (joués, clos,
  revanche) que le client relit dans `my_challenges` — un défi écarté reste
  écarté sur le téléphone comme dans le navigateur, et revient dès que
  l'empreinte change. Le client n'en garde qu'un dépassement de session
  (`hiddenOverrides`), le temps que la liste revienne du serveur. Un bilan lu se
  masque tout seul et range son gagnant sur l'appareil (`rememberWinner`), lui :
  le serveur ne connaît pas le score des robots, que seul un client rejoue. Les
  anciens défis des statistiques relisent le détail de ceux qui n'en ont pas.
- **Un ami sans le jeu s'invite par un lien ou par e-mail** (`InvitePanel`,
  `src/ui/FriendsView.tsx`). Le lien mène à `invite.html` (`src/invite.ts`,
  entrée Vite à part), dont les balises Open Graph et `invite-card.png`
  font l'aperçu dans WhatsApp ou Discord : ils ne lisent aucun script, ces
  balises restent donc statiques. La page envoie à la fiche Play, ouverte à tout
  le monde depuis la 1.8.0 : un seul bouton, plus de groupe de testeurs à
  rejoindre ni de « devenir testeur ».
  L'e-mail (`invite_tester`, 0034) part dès que l'invitation est enregistrée —
  0076 a retiré l'attente du groupe qu'imposait 0035 —, relevé tous les quarts
  d'heure par la fonction Edge
  `invite`, depuis la boîte Gmail du jeu (`GMAIL_USER`,
  `GMAIL_APP_PASSWORD`, un mot de passe d'application) au nom de
  l'inviteur, une réponse allant à l'inviteur : aucun service ne laisse un
  mail se donner l'adresse de l'inviteur pour expéditeur. Le mail tient en
  un bouton vers la même page (`supabase/functions/invite/mail.ts`, que
  l'app relit pour `invitePage`). Le compte qui prend l'adresse invitée
  devient ami de l'inviteur sans demande (`befriend_invited`, déclencheur
  sur `auth.users`), comme celui qui présente un code : referrer Play,
  `?ref=` de la version web, ou presse-papiers que les boutons de la page
  remplissent (`LM-…`, lu une fois au premier lancement, `onInstallTraces`).
  Une adresse qui joue déjà reçoit une demande
  ordinaire, et l'inviteur lit `sent` dans les deux cas, pour que le champ
  ne dise jamais qui joue. Un nom de compte en forme d'adresse reste refusé
  (`checkName`). Un groupe Google grand public n'a pas d'API : `npm run
  group:invites` (`scripts/group-invites.ts`, `--install` / `--login` /
  `--uninstall`) y ajoutait les adresses invitées depuis un Chrome sans tête
  connecté une fois, la tâche launchd toutes les dix minutes — retirée le
  14 octobre 2026 avec l'attente du groupe (0076), plus rien n'en dépendant. Le
  script reste là pour tenir un groupe à la main.
- **La boîte à idées part par Resend** (fonction Edge `ideas`, 0015) : sans
  `RESEND_API_KEY` dans les secrets, les idées s'accumulent en base sans
  mail.

- **Catégories et pouvoirs suivent le compte nommé** (`src/domain/progress.ts`,
  0032, `player_progress`) : à la connexion, la sauvegarde du serveur se
  fusionne avec le profil de l'appareil — ce qui se possède s'additionne,
  ce qui est en cours vient de la copie qui a le plus joué —, puis le profil
  y remonte trois secondes après chaque changement. Un compte anonyme n'a
  pas de sauvegarde : il vit et meurt avec l'appareil. Un champ nouveau du
  profil qui ne se recompte pas depuis les parties entre dans la sauvegarde.
- **Play Games connecte sans formulaire, une fois par appareil**
  (`quietTried`, `src/App.tsx`) : un joueur anonyme que le SDK a reconnu
  passe par la petite feuille Google (`style: 'bottom'`, choix automatique
  du seul compte), puis l'accueil lui demande son nom en proposant celui de
  Play Games (`NamePrompt`) — jamais imposé. « Plus tard » laisse la
  question au menu. Fermer la feuille ou se déconnecter plus tard est une
  réponse : la clé `quiet-sign-in` survit à `clearLocalData`.
- **Sidekick est posé en bas à gauche** (`res/xml/sidekick_config.xml`) :
  seul coin libre à l'accueil comme en partie, et masqué la première
  demi-heure. La Play Console l'ajoute d'elle-même à chaque bundle.

- **Un succès Play Games ne se reprend jamais** (`src/domain/achievements.ts`) :
  il n'y a qu'une source de déblocages, et c'est lui : chaque succès porte ce
  qu'il ouvre (`reward`), une tuile de la grille, une couleur de la palette, ou
  les deux, et rien d'autre n'en ouvre. Les quinze publiés sur Play gardent
  leurs seuils écrits en dur ; les barreaux de la grille vivent dans `RUNGS`,
  un par tuile non offerte, et n'existent que dans l'app. Mots ajoutés et
  découvertes restent bas (10 et 15) :
  plus le dictionnaire grossit, plus ils se font rares. Les découvertes ne
  se comptent que sur le serveur (`fetchMyDiscoveries`), une fois la partie
  envoyée ; un anonyme n'en a pas. Le téléphone renvoie tous les succès
  atteints au lancement et à chaque fin de partie : Play ignore un doublon,
  et c'est ce qui rattrape un joueur pas encore connecté à Play Games. Les
  identifiants Play vivent dans `src/lib/playGames.ts`, les icônes et le
  ZIP d'import sous `store/android/play-games/` (`npm run render:achievements`,
  `scripts/play-games-achievements.ts`) : la Console importe des succès
  nouveaux, elle ne met jamais à jour ceux qu'elle a. Seuls les quinze et les
  exploits ont un nom dans `fr.ts` (`NamedAchievementId`) ; un barreau se nomme
  par son jalon (`t.avatar.milestone`), que les sept langues traduisent déjà.

- **Il n'y a plus de tableau de bord ni de suivi d'usage** (0115) : le relevé
  (`refresh_dashboard`, les `analytics_*`) et la table `events` étaient le
  premier poste d'entrées-sorties de la base, au point d'épuiser son budget
  disque et de ralentir classements, notifications et joueurs maison
  (novembre 2026). Ne pas les rétablir sous une autre forme : une mesure
  d'usage, si elle revient, se lit dans un outil externe, pas dans la base du
  jeu. Un client ancien qui envoie encore `track` reçoit PGRST202 et jette son
  lot.

- **Le premier bundle ne porte que l'accueil** : les autres écrans sont des
  `lazyScreen` (`src/ui/lazyScreen.ts`) préchargés une fois l'accueil posé,
  et une partie attend les siens (`preloadRunScreens`, `src/App.tsx`) avec
  ses dictionnaires — un écran de la partie chargé à l'affichage laisserait
  une image vide entre annonce et chrono. Un écran nouveau entre dans
  `preloadScreens`, sous son propre `<Suspense>` : un seul autour de tout
  cacherait l'accueil pendant qu'un menu arrive. Les six langues autres que
  le français viennent aussi à la demande (`loadMessages`), avant le premier
  rendu et avant tout changement de langue.
- **L'adresse du serveur peut changer sans build** (`src/lib/backend.ts`,
  supabase/README.md « Changer de serveur ») : chaque lancement prend celle que
  `public/backend.json`, sur la page web, a donnée au précédent. Tout appel
  passe donc par `projectUrl` et `anonKey` de `src/lib/supabase.ts`, jamais
  par `import.meta.env.VITE_SUPABASE_URL`, et la clé de session reste celle du
  projet d'origine (`VITE_SUPABASE_SESSION_REF`). **Pages n'a donc pas de
  domaine personnalisé** (`public/CNAME` retiré) : son 301 vers
  `minute.fongue.net` n'avait pas de CORS, et aucune WebView ne le suivait ;
  `minute.fongue.net` est relayé par un Worker (`worker/site`), et les pages
  du jeu ouvertes sur `jfongue.github.io` y renvoient d'elles-mêmes.
- **La façade Cloudflare répond comme Supabase** (`worker/api/`, son README) :
  elle relaie tout et ne sert elle-même que des lectures qui ne dépendent pas
  de `auth.uid()` et le `duel_sync` d'une table, depuis un Durable Object tenu
  par `duel_pulse` (0169). Une lecture ajoutée à son cache doit répondre pareil
  à tous ceux d'un rôle ; un champ ajouté à `duel_sync` qui bouge sans siège,
  statut, invitation ni coup doit entrer dans `duel_pulse`, sinon la façade le
  sert vieux de cinq secondes.
- **Le client Supabase est assemblé à la main** (`src/lib/supabase.ts`) :
  `auth-js` et `postgrest-js` seuls, sans Storage ni Functions, qu'on
  n'appelle pas et qui pesaient un tiers du bundle ; `realtime-js` ne vient
  qu'au premier canal écouté (`src/lib/realtime.ts`). La clé de stockage
  de la session reprend celle de `createClient` (`sb-<projet>-auth-token`) :
  la changer déconnecterait tout le monde. Une fonction Edge garde
  `supabase-js`, qu'elle importe par `npm:`.
- **Un classement muet montre le dernier lu de sa période** : l'accueil
  (`loadBoardsMemory`, `boardsStillValid`) comme la page des classements
  (`loadLeaderboardMemory`, `periodStillCurrent`), jamais celui d'un jour ou
  d'une semaine passés. Et un jour où personne d'autre que Demontoon n'a joué
  s'ouvre sur la semaine (`openingBoard`, `hasPlayers`), une fois, sans
  tourner sous les doigts à un rafraîchissement ni contre un choix du joueur.
- **Le chrono ne rend qu'au dixième de seconde** (`useElapsed`) : rien de ce
  que la partie affiche n'est plus fin, et rendre toute l'app à chaque image
  coûtait leur fluidité aux vieux téléphones pendant la frappe.
- **L'accueil entre en trois temps** : l'affiche et le titre, puis — seulement
  si le profil, le compte ou les classements tardent — trois formes qui
  sautillent (`home-loader`), puis la page d'un bloc. L'écran de lancement
  natif ne se retire qu'une fois ce premier rendu demandé (`src/main.tsx`).

- **Les avant-premières (`premiere: true`) n'appartiennent qu'au Premium** —
  aujourd'hui « Films et séries » : `ownedCategoryIds` les ajoute d'office à qui a
  `plusSince`, aucune offre de niveau ne les distribue, et tout tirage partagé
  — défi entre amis, robot, duel, défi du moment — passe par
  `sharedCategoryIds`, qui les écarte : sans quoi un Premium et un autre ne
  joueraient plus la même partie. Les cinq qui l'ont été (Ingrédients, Lieux,
  Meubles, Électronique, Fleuves, mers et montagnes) sont ouvertes à tous, et
  un Premium les garde sans choix (`FORMER_PREMIERES`, `src/domain/owned.ts`),
  hors du compte de `ownedPlainCount`.
- **Une catégorie qui s'ouvre n'entre au défi du moment qu'à une date**
  (`WEEKLY_JOINS`, `src/domain/weekly.ts`) : la semaine tire son programme de la
  liste des catégories partagées, et un client plus ancien, qui ne l'a pas, en
  tirerait un autre pour le même classement. Un dimanche assez loin pour que
  chaque version soit livrée.
- **Le Premium est un achat Google Play que l'appareil garde** (`plusSince`) :
  `purchases` (0063) n'est que la copie qu'un autre appareil retrouve
  (`my_premium`), et la fonction Edge `premium-verify` ne la vérifie qu'avec le
  secret `PLAY_SERVICE_ACCOUNT` — sans lui, l'achat reste `unverified` et
  compte. Rien ne s'achète ni ne se regarde hors Android (`premiumStoreOpen`,
  `rewardedAdsOpen`) : ailleurs, un Premium existant garde ses avantages et les
  autres n'en voient jamais l'offre.
- **Le défi du moment vit à l'heure de Paris** (`weekly.ts`, arithmétique pure
  comme `calendar.ts`) : la semaine bascule le dimanche à 21 h, les tentatives à
  minuit et à cette bascule. Son tirage obéit aux règles d'un défi entre amis
  (graine, catalogue partagé, ni pouvoir, ni filtrage, ni foule) ; le serveur
  compte les tentatives (`weekly_start`, plafond 5) mais ne connaît pas le
  Premium, et les huit trophées s'attribuent côté client
  (`awardWeeklyTrophies`), un seul par joueur. Chaque langue joue sa partie,
  mais le classement, le palmarès, les trophées et le compte des tentatives
  sont communs à toutes (0085). Une semaine se prolonge à la main
  (`WEEKLY_EXTENDED`), et `weekly_week` côté serveur doit tenir la même liste.
  Tout le défi trie « plus grand gagne » : une course (dix mots au plus vite,
  `WEEKLY_EXCEPTIONS`) se range donc à son avance sur le plafond de trois
  minutes, zéro sans arrivée, et `raceTime` en tire le temps qu'on affiche.
  Une semaine de course s'écrit aussi dans `weekly_metric` (0117, 0118) : c'est lui
  qui refuse les points d'un client plus ancien, qui y jouerait le mode de sa
  boucle. Le spécialiste (une seule catégorie, `SPECIALTIES`) se compte en
  points comme la boucle : ses semaines (`WEEKLY_SPECIALTIES`) s'écrivent donc
  aussi dans `weekly_mode` (0134), et seul le client qui le connaît envoie
  `p_mode` — une semaine ajoutée à l'une sans l'autre fait refuser ses
  résultats. Une spécialité peut être un groupe (Mammifères + Animaux marins +
  Oiseaux et reptiles), jamais avec une avant-première.

## Conventions

- **Les idées se lisent dans l'app, pour l'administrateur seul** (0028,
  `admins`, nommé par son compte) : cinq tapes sur « Boîte à idées » — le
  bouton qui l'ouvre compte pour la première — ouvrent `src/debug/IdeasAdmin.tsx`.
  Pour en tirer un backlog, les idées à traiter se lisent avec
  `ssh -i ~/.ssh/lettre-minute root@89.234.181.125 "docker exec supabase-db psql -U postgres -c \"select body, lang, source, created_at from ideas where archived_at is null order by created_at\""`.
  La question d'avis (`feedbackDue`, `src/domain/perks.ts`) tombe au retour à
  l'accueil après la dixième partie, puis toutes les trente. La demande de
  note (`ratingDue`, `src/domain/rating.ts`) tombe au même moment, puis toutes
  les vingt parties : c'est la fenêtre intégrée de Google (`ReviewPlugin.java`,
  Android seul), que Google montre ou non selon son quota, sans jamais le dire ;
  ne pas la faire précéder d'une question ni d'un bouton, Google l'interdit.
- **Bannir une catégorie et Premium vivent dans le profil, sur l'appareil**
  (`src/domain/perks.ts`) : un ban dès sept catégories, les suivants et plus
  de cinq mots cachés révélés au récap réservés à Premium, gratuit pour
  l'instant (`plusSince`). Un ban ne vaut que pour les parties seules : un
  défi distribue ses propres catégories. Cinq bans au plus (`MAX_BANS`), et
  jamais moins de `MIN_PLAYABLE_CATEGORIES` (six) catégories en jeu : à sept
  catégories, l'offre Premium ne sort donc pas, puisqu'elle ne pourrait rien
  débloquer. Une ligne de « Mes catégories » se bannit ou se rétablit aussi
  d'un glissement, sous `data-no-swipe` pour ne pas refermer le tiroir.
  Passer Premium traverse un faux paiement (`src/ui/Checkout.tsx`) qui ne
  demande aucune carte ; le retour suivant à l'accueil remercie le joueur
  une fois (`plusThanked`, `PlusThanksPop`), sans rien lui demander.
- **Le son part fort et la limite le tient** (`MAKEUP_GAIN`, `src/lib/sound.ts`) :
  le téléphone baisse le volume sur des échantillons 16 bits, et un mixage
  discret y devenait robotique. Ne pas rabaisser le bus maître pour « calmer »
  le jeu : c'est le volume du téléphone qui doit le faire.
- **Rien ne bouge sous les doigts du joueur.** En partie, en duel et dans un
  récap, un état qui apparaît ou disparaît (verdict, trouvaille, combo,
  pouvoir, chargement, bouton tardif) ne déplace ni ne redimensionne ce qui
  l'entoure :
  - sa place est réservée dès le premier affichage (hauteur fixe, comme
    `--verdict-height`, ou `visibility: hidden` ; jamais un `{x && <p>}` posé
    dans le flux), ou il remplace le contenu d'une place existante, ou il se
    pose par-dessus en `position: absolute` ;
  - un écran dont le contenu change a un cadre fixe : titre et boutons tenus,
    le milieu seul défile (`.reveal--words`, `.duel-recap`) ; une feuille qui
    grandit s'ancre en haut, jamais centrée (`.over-sheet--growing`) ;
  - des colonnes égales (`minmax(0, 1fr)`) plutôt que des largeurs tirées du
    texte ou du score, une ellipse plutôt qu'un retour à la ligne ;
  - une animation passe par `transform` et `opacity`, jamais par `height`,
    `margin` ou `top`.

  Se vérifie sur la planche `run-steady` (« La partie ne bouge pas ») à
  375×667, 360×400 (clavier ouvert), 640×360 et 926×476, en français et en
  allemand : le champ, la lettre et les boutons gardent leur position. Un
  nouvel état de partie s'ajoute à cette planche.
- Contenu du jeu (catégories, textes d'interface) en français, avec apostrophe
  typographique (’) ; identifiants et code en anglais.
- Commentaires réservés au *pourquoi* non évident (contrainte cachée, invariant,
  contournement) — jamais au *quoi*, que les noms doivent déjà porter.
- Pas de gestion d'erreur pour des cas qui ne peuvent pas se produire côté
  domaine : la saisie du joueur, Wikidata et Supabase sont les seules frontières
  à valider.

## Planche debug

- **Tout écran difficile d'accès a son scénario dans `src/debug/DebugBoard.tsx`**
  (fin de partie avec offre, défi, offre de modérateur, notification…) : dès
  qu'on en crée un, on l'y ajoute. On l'ouvre par cinq tapes rapides sur
  la tuile en haut à droite de l'affiche d'accueil, ou `/play#debug` sur le site publié (`#debug` en dev), dans n'importe quel
  build — pour qui la fonctionnalité `debugBoard` est ouverte, les super
  modérateurs par défaut. Elle montre les vrais composants avec des données inventées et
  n'écrit jamais sur le serveur : un écran qui appelle `cloud.ts` pour
  écrire reçoit une doublure en prop (`answerOffer` de `ModeratorOffer`),
  un écran qui charge lui-même ses données se découpe en chargeur + vue
  (`ChallengeScreen` / `ChallengeView`). Outil de développeur : ses
  libellés restent en français, hors de l'i18n.
- **Le bouton quitter reste à gauche** : le coin haut droit de l'affiche est
  celui des cinq tapes qui ouvrent la planche, un bouton au même endroit la
  refermait aussitôt.
- **Les fonctions `debug_*` (0025, 0026) restent en base**, plus aucun écran
  ne les lit.
- **Le tableau des mots dit ce que le dictionnaire est devenu**
  (`src/debug/WordsBoard.tsx`) : cinq tapes rapprochées sur « Mes catégories » —
  le titre de la page ou celui de la section — l'ouvrent par-dessus tout, et
  `admin_words` (0043) ne rend rien à qui n'est pas
  administrateur. Le serveur ne connaît que les mots déjà écrits ; c'est
  l'écran qui charge les dictionnaires embarqués (`loadPack`) pour dire la part
  **théorique** d'un couple lettre + catégorie (`letterShares`, `src/domain/run.ts`,
  le poids de `drawLetter` sans la foule) et pour lister tout ce qu'une
  catégorie accepte, usages à zéro compris. Un mot s'y signale par appui long
  (un clic droit sur ordinateur) et rejoint la file :
  `propose_ban`, cinq « correct » des autres — personne ne tranche seul, super
  modérateur compris. La porte d'office (`force_ban`, 0044) reste en base, aucun
  écran ne l'appelle ; le dictionnaire livré perd le mot au prochain import, comme
  pour tout ban. Un
  mot s'y ajoute par un bouton, par la file des propositions : rien ne se
  décide sans cette file — sauf pour l'administrateur (0170), qui voit aussi
  « Ajouter d'office » (`add_word_direct`) et « Corriger » (`amend_word`, 0102) :
  une correction d'orthographe vit dans `word_amendments` et ne touche les
  dictionnaires livrés qu'à l'import (`scripts/amended-words.ts`, instantané
  `amended-words.json` à commiter avec les `.json`), jamais par un contournement
  à l'exécution, qui ferait mentir les défis et les robots ; en attendant, la
  graphie nouvelle se sert comme un mot de la communauté, en parties seules.
  `fetchAdminWords` rend `denied` ou `error` (limite de 25 s) plutôt que de
  laisser l'écran lire pour toujours, et `admin_words` doit rester sous les 8 s
  du rôle `authenticated` (0103 : plus de sous-requête par mot sur `run_words`,
  qui n'a pas d'index sur `run_id`). Outil de développeur, donc libellés français
  hors de l'i18n ; son scénario est `words-board` dans la planche.
- **Les planches touchées depuis la dernière version livrée sont surlignées
  en rouge, celles qu'elle n'avait pas en bleu** (`npm run debug:recent`) : le script relit les commits
  « Version X.Y.Z » de git et écrit `src/debug/recent.ts`, à commiter — la
  planche et le build n'ont donc pas besoin de git. Tout se lit dans `HEAD` :
  ce qui n'est pas commité n'est pas livré. Un identifiant de planche reste
  littéral dans `DebugBoard.tsx` (`id: 'moderator-level'`, pas
  `` `moderator-${reason}` ``), sinon le script ne sait pas le nommer. Une
  planche est retenue quand un écran de `src/ui/` qu'elle montre a changé, ou
  quand son propre bloc a changé.
