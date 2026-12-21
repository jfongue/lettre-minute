-- L'interstitiel du téléphone passe plus tôt et plus souvent : après la 2e
-- partie de la session, puis tous les 3 au départ, l'écart ne s'allongeant plus
-- que de 1 (2, 5, 9, 14, 20…) au lieu de 3, 7, 13, 21… (écarts 4, 6, 8…).
-- Comme 0139, la migration change la valeur du serveur seulement : les défauts
-- de `src/domain/tuning.ts` (3, 4, 2) restent ceux d'un appareil qui n'a jamais
-- pu lire `game_config`, et un appareil lit ces trois lignes à son lancement.
update public.game_config set value = 2 where key = 'ads.first';
update public.game_config set value = 3 where key = 'ads.gap';
update public.game_config set value = 1 where key = 'ads.growth';
