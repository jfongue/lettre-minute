# Files classées asynchrones — remplacer le bot de la file classée

Décisions de Jérémy (2 décembre 2026), revues le 9 décembre : plus de bot du
tout, et une file qui glisse sur ses quatre dernières parties (voir « Les
règles depuis 0148 »).

Aujourd'hui, la file classée du duel (`duel_queue_poll`, 0122) lance une
partie locale contre « Bot », réglé sur l'Elo du joueur, quand personne n'est
venu à l'heure de `botMatchAfter`. À la place : une **file** (« pool »), une
même graine que des joueurs de niveau proche jouent tour à tour, chacun contre
les parties déjà jouées des autres.

## Le parcours

```
A cherche, personne en direct  → bouton « Partie classée en différé »
  aucune file à son niveau     → file 1 ouverte, A joue seul
B (Elo proche de la file 1)    → entre dans la file 1, joue contre le fantôme de A
C (Elo trop loin)              → ouvre la file 2, joue seul
D (Elo proche de la file 1)    → entre dans la file 1, joue contre A et B
```

- Le bouton apparaît dans l'écran de recherche à l'heure où le bot partait
  (`botMatchAfter`). Le joueur reste en file tant qu'il n'a pas choisi ; un
  adversaire en direct trouvé avant passe toujours en premier.
- **Le jeu** : la partie solo de 60 s, sur la graine de la file, sur tout le
  catalogue partagé (`sharedCategoryIds`, sans avant-premières), sans pouvoir,
  sans mémoire des questions passées, avec les réglages par défaut
  (`DEFAULT_RUN_TUNING`) — comme le défi du moment.
- **Pendant la partie**, les fantômes courent : leur score avance au moment où
  ils ont trouvé chaque mot (`ChallengeWord.at`) ; leurs mots restent cachés
  jusqu'au bilan.
- **Le bilan** : contre chaque adversaire de la file, victoire, nul ou
  défaite au score réglé, et le mouvement de rang (jamais l'Elo, qui ne
  s'affiche nulle part). Le premier joueur d'une file retrouve ce bilan à
  l'accueil dès qu'un autre a joué sa file.
- **Le bot** ne sort plus que si le serveur ne répond pas : la partie locale
  contre Bot, sans enjeu.

## Les règles

- **Une file** : une langue, une graine, le catalogue partagé au moment de son
  ouverture, la cote de son ouvreur (référence fixe), 10 joueurs au plus,
  ouverte 24 h.
- **Rejoindre** : même langue, une file où je n'ai pas joué, sans joueur
  bloqué dans un sens ou l'autre, pas pleine ni expirée, et dont la cote de
  référence est dans la fenêtre de `duel_rating_window`, élargie par l'âge de
  la file. La plus ancienne d'abord, prise sous verrou.
- **Règlement par paires**, une fois pour toutes : chaque fois qu'une partie
  arrive, elle se règle contre chaque partie déjà arrivée de la file qui ne
  l'a pas encore été contre elle. Le score réglé d'une paire ne regarde que
  ses deux parties : un mot que l'autre n'a pas trouvé vaut ×1,25
  (`UNIQUE_WORD_BONUS`), arrondi mot par mot. Plus haut score réglé gagne, à
  égalité nul. `src/domain/pool.ts` et `pool_pair_scores` (SQL) sont doubles
  et tenus aux mêmes cas.
- **Elo** : celui du duel classé (`duel_ratings`). Chaque paire bouge les
  deux joueurs de `K × (résultat − attendu) / n`, où `n` est le nombre
  d'adversaires que la partie qui arrive rencontre à cet instant, `K` celui de
  chacun (`duel_k_factor` × `duel_k_boost`). Celui qui arrive compte une
  partie jouée ; les autres ne comptent pas de partie de plus et ne
  rafraîchissent pas leur déclin.
- **Abandon** : une place prise et pas jouée en 5 minutes est réglée comme une
  partie à 0 point. Un ouvreur qui abandonne ferme sa file.
- **Plafond** : une partie classée en différé par minute, comme le bot.

## Les règles depuis 0148 (9 décembre 2026)

Elles remplacent celles de 0130 ci-dessous partout où elles divergent.

- **Un duel un contre un** : chaque place prise tire un seul adversaire, la
  partie gardée la plus récente d'un autre joueur ; on court contre elle et on
  se règle contre elle seule (n = 1).
- **Chaque partie n'a qu'un duel** : celui de son adversaire tiré, ou, pour
  l'ouvreur, celui du premier qui joue sa grille. Une partie tirée ensuite par
  d'autres arrivants les règle sans bouger elle-même, et son joueur ne les
  voit pas : chacun ne voit qu'un adversaire par grille.
- **Pas de quart de plus** pour un mot que l'autre n'a pas trouvé : chacun
  compte ses points, une même clé jouée deux fois ne payant qu'une fois.
- **Le bilan montre les mots de l'adversaire**, lettres comprises, une fois
  sa propre partie jouée ; avant, le fantôme n'a que des points et des heures.
- Une file **ne garde que ses quatre dernières parties jouées** (pas les
  abandons) : ce sont elles qui fournissent les adversaires et la cote.
- **Rejouer** : un joueur reprend une file dès que sa dernière partie en est
  sortie, quatre parties plus tard. Places et paires se désignent par la
  partie, plus par le joueur.
- **La cote de la file** est la moyenne des cotes des quatre parties gardées,
  prises à leur place ; elle glisse donc avec ceux qui la jouent. L'écart
  accepté s'élargit avec le temps depuis sa dernière partie.
- **Une seule langue par file**, comme avant : on ne rencontre que des
  joueurs de sa langue.
- **Plus de plafond** de joueurs ni de durée de vie : vingt-quatre heures
  sans partie ferment une file.
- **Plus de bot** : sans réponse du serveur, la recherche reprend.

## Côté serveur — `0130_ranked_pools.sql`

- `duel_pools` (langue, graine, catégories, cote de référence, ouverture,
  fermeture) et `duel_pool_entries` (joueur, place prise, partie : score et
  mots, `seen_at`), `duel_pool_pairs` (les deux joueurs, scores réglés,
  Elo avant / après de chacun).
- `duel_pool_join(p_lang, p_seed, p_categories)` → la file prise ou ouverte,
  avec les fantômes (nom, avatar, points horodatés).
- `duel_pool_submit(p_pool, p_score, p_words)` → règle et rend mon bilan.
- `duel_pool_results()` → mes files avec un bilan non lu ; `duel_pool_seen`.
- Le serveur refuse aussi quand la fonctionnalité `rankedPools` est fermée à
  tous les publics ; le reste du réglage, l'écran le garde.
- Un fantôme n'arrive qu'avec les points et l'heure de ses mots : leurs
  lettres donneraient les réponses de la grille à qui ne l'a pas jouée.
- Tests : `supabase/tests/52_ranked_pools.sql`.

## Côté client

- `src/domain/pool.ts` : score réglé d'une paire, issue, course des fantômes.
- `cloud.ts` : `joinRankedPool`, `submitPoolRun`, `fetchPoolResults`,
  `markPoolSeen`, avec leurs replis.
- Le bouton de l'écran de recherche, la course pendant la partie, le bilan à
  la fin et à l'accueil.
- Fonctionnalité `rankedPools` (super modérateurs d'abord) ; fermée, le bot
  classé d'aujourd'hui reste.
- Planche debug : la recherche avec le bouton, la course, le bilan.

## Par version

Partout où la file classée existe (Android, web, CrazyGames et portails
connectés) : elle demande un compte nommé et le serveur
(`SERVER_FEATURES`).

## Limites connues

- Une file vit 24 h : une mise à jour des dictionnaires entre deux parties
  d'une même file change ce que l'une et l'autre acceptaient.
- Le score reste déclaré par le client, comme partout dans le jeu.
