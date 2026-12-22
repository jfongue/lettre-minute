# Duel de Noël

`lettre-minute-duel-noel.mp4` : 42 s en 1080 × 1920, 30 i/s, en boucle (elle
s'ouvre et se ferme sur le même aplat vert), avec la musique et les sons du
jeu ; `lettre-minute-duel-noel-sans-musique.mp4` n'a que les sons du jeu,
pour poser un son tendance sur TikTok. Aucune capture : tout est dessiné dans
`index.html` (GSAP + HyperFrames), avec les formes de `src/ui/paths.tsx`, les
icônes de `src/ui/CategoryIcon.tsx` et les couleurs du jeu.

Sept plans, à un rythme posé : l'accroche, une partie seule (Allemagne,
Radis, Fuchsia : trois mots qui montent), deux couples durs que les pouvoirs
débloquent sur le même téléphone (Magie, touchée du doigt, fait passer
Belgique sur le O ; « joker » écrit Wombat sur le W), la table de Noël à
quatre, la même seconde sur quatre écrans, la course des scores, la
gagnante et le logo.

## Refaire le rendu

```sh
cd store/promo/duel-noel && npm install
npm run words     # vérifie chaque mot contre src/data/words/fr et écrit assets/race.js
npm run sound     # rend assets/sfx.wav et assets/sfx-nomusic.wav par src/lib/sound.ts
npm run render    # lettre-minute-duel-noel.mp4
npm run nomusic   # la même image sur les sons sans musique
npm run sheet     # snapshots/contact-sheet.jpg, une image toutes les 1,5 s
```

`words.ts` porte la partie montrée : les couples distribués à tous, et les
réponses de chaque joueur, seconde par seconde. Un mot refusé par le
dictionnaire, ou d'une autre lettre, fait échouer le script ; les paliers et
les points viennent du barème solo (quatre catégories, sans usure). Changer
une réponse change aussi la course et le podium. Il vérifie aussi la partie seule (`SOLO`) :
le mot de Magie, accepté quelle que soit son initiale, et celui que Tricherie
écrit (le plus connu du couple, compté au tarif d'un mot donné). Fuchsia y
est affiché « rare » par choix, le dictionnaire le dit peu commun.

Aucune mention ni lien « web » : la vidéo dit « sur Android ».
