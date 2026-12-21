# Duel synchro — refonte du duel en direct

Spec arrêtée avec Jérémy le 2026-12-21. Remplace le duel tour à tour
(réserve de temps, main qui tourne, mort à zéro) décrit dans
`src/domain/duel.ts` et `docs/PIEGES.md` (« Duel, files classées »).

## En une phrase

Tout le monde lance **la même partie solo, à la même seconde** : même suite de
couples lettre + catégorie tirée de la graine, chacun à son rythme, ses
pouvoirs avec lui ; on voit monter le score des autres, puis un récap
synchronisé montre, couple par couple, ce que chacun a répondu.

## Règles

- **Partie** : une partie solo de 60 s, barème solo (10 points + rareté,
  série ×1,1 plafonnée à ×2, passer −5 s). Le plus haut score gagne ; à
  égalité, le plus de mots, puis le premier arrivé à ce score.
- **Suite commune** : la suite de couples ne dépend que de la graine et des
  catégories votées (règle des défis : pas de foule, pas de mots de la
  communauté dans le `Judge`). Chacun avance dès qu'il valide ou passe ; le
  couple n° *k* est le même pour tous.
- **Pas d'érosion** : le bonus de rareté ne baisse ni parce que le joueur a
  déjà joué ce mot, ni parce que la foule l'écrit. Deux joueurs qui donnent le
  même mot sur le même couple ont chacun leurs points, sans bonus ni malus.
- **Fin** : chacun a fini à son zéro ; on attend tout le monde (Silence et
  Retardataire prolongent un joueur), puis le récap part **à la même heure
  pour tous**. Un absent est clos au bout de 15 s de silence après son zéro
  théorique.

## Pouvoirs

Choisis dans le salon, parmi ceux du joueur (ses emplacements habituels).

| Pouvoir | En duel | Trace au récap |
|---|---|---|
| Échange (permutation) | **fermé** : changerait les catégories du joueur seul | — |
| Professeur | **fermé** : n'agit que sur les mots suggérés au bilan solo | — |
| Tricherie (joker) | oui | badge « Tricherie » sur le mot |
| Magie | oui | badge « Magie » sur le mot (seul s'il n'a rien donné) |
| Bavardage | oui | badge sur chaque mot gardé, ou sur la sortie passée |
| Silence | oui | « chrono gelé » |
| Retardataire | oui | badge sur le mot qui a rendu la seconde |
| Dyslexie, Challenge | oui | badge sur le mot rattrapé ou majoré |
| Sans faute | oui | « Sans faute · +30 » sur le mot qui a payé la série |
| Esquive, Passe-passe | oui | « Esquive · −3 s », « Passe-passe · gratuit » sur le couple passé |
| Divination, Célérité | oui | rien : ils agissent sur la saisie, pas sur un mot |

Chaque badge porte l'icône et le nom du pouvoir : le récap se lit sans
connaître les icônes.

La compatibilité vit dans le domaine (`DUEL_CLOSED_POWERS` ou équivalent), pas
dans l'écran.

## Table

- **Entre amis** : 2 à **8** joueurs, salon, invitations, salle du portail
  CrazyGames (`host.rooms`). Jamais classée.
- **Classé** : la file reste en **1 contre 1**, Elo et rangs inchangés ; le
  règlement compare les scores rapportés (concordants) au lieu de l'ordre des
  morts.
- **Draft** : **vote simultané**, 10 s ; un pool de catégories, chacun touche
  ses préférées, les plus votées font la partie, le sort (graine) départage.
  Sous six catégories au cumul (`DUEL_VOTE_FROM`), il n'y a pas de vrai choix :
  le vote est sauté et tout le vivier est au programme.
- **Joueurs ordinateur** : retirés du duel. Seule la planche debug / un super
  modérateur peut encore en inviter, pour tester.
- **Ancien duel** : fermé. Le serveur refuse les tables tour à tour ; une app
  ancienne qui ouvre le duel voit « mets à jour ».

## Pendant la partie

L'écran de partie solo, plus une barre discrète des autres : avatar, score,
rang qui bouge, petit éclat quand l'un valide. **Jamais leurs mots** ni le
couple où ils en sont.

## Récap

Il doit être le moment fort.

1. **Révélation couple par couple** : une carte par couple (lettre +
   catégorie), les réponses de chacun tombent l'une après l'autre — avatar,
   mot, points, badge de pouvoir, « passé » ou rien. Défilement automatique
   (~1,5 s par carte), un tap accélère, points de progression en bas.
2. **Podium**, puis le **tableau complet** défilable (couples × joueurs).
3. Mot commun à plusieurs joueurs : mis en valeur (même mot, mêmes points).

## Technique (à confirmer au plan)

- Le journal de coups daté reste le principe (`duelLog`) : un coup = mot
  validé, passe, pouvoir lancé, fin, avec numéro de couple et heure. Chaque
  appareil rejoue et voit les mêmes scores ; le domaine ne garde que graine,
  coups et heures.
- `DUEL_RULES` passe à 5 ; migration serveur qui refuse `rules < 5` et porte
  jusqu'à 8 places. Écrite, puis appliquée sur accord.
- Le meneur ne déclare plus que les fins d'absents et la clôture.
- Versions : Android, web, CrazyGames (salle du portail, 926×476 sans
  défiler — barre des autres et récap compris), Playgama, Y8 (duel fermé là
  où `SERVER_FEATURES` le ferme déjà).
- Textes dans les 7 langues ; scénarios de planche : vote, partie avec barre
  des autres, attente de fin, récap (2, 4 et 8 joueurs, pouvoirs), « mets à
  jour ».
- `DuelTutorial` réécrit pour les nouvelles règles.

## Fin de partie et revanche

- **Attente** : celui qui a fini voit seulement les secondes du joueur à qui il
  en reste le plus (Silence et Retardataire compris, `longestClock`), jamais
  les scores.
- **Récap** : un bouton « Passer » avance d'un couple, chez soi seulement. Une
  touche sur un mot ouvre les réactions (les mêmes émojis que les défis), au
  récap comme dans le détail couple par couple du bilan. Elles voyagent par le
  journal (coup `react`, 0166), que la table accepte encore une fois jouée.
- **Bilan** : la revanche se lance sous le classement et en bas, après le
  détail. Dès qu'un joueur l'a lancée, les autres voient un appel en haut de
  l'écran, au récap comme au bilan, qui les y mène d'une touche.
- **Salon** : la place libre ouvre la table au public d'une touche ; « Inviter à
  la table » ne paraît que s'il y a un ami à inviter.
