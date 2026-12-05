-- Des duels et des défis plus faciles.
--
-- Duel : une minute de réserve par joueur au lieu de trente secondes, et, pour
-- les tables aux règles 4 (`DUEL_RULES`), chaque manche tire une lettre
-- facile — parmi les cinq de la catégorie qui ont le plus de mots connus — et
-- le passe devient gratuit après quinze secondes de tour (`duel.freePassAfter`).
-- Une table aux règles 3 lit la réserve de son instantané, mais ni le passe
-- gratuit ni la lettre facile, que son rejeu ne connaît pas.
--
-- Défi : les trois premiers couples d'un défi créé après cette migration
-- prennent une lettre facile (`run.easyOpening`, figé dans `challenges.tuning`).
-- Un défi créé avant garde son instantané, sans la clé : le jeu y lit 0.

insert into public.game_config (key, value, min, max, note) values
  ('run.easyOpening', 0, 0, 20, 'Défi : premiers couples tirés sur une lettre facile'),
  ('duel.freePassAfter', 15, 0, 120, 'Duel : secondes de tour après lesquelles passer est gratuit (règles 4)');

update public.game_config set value = 3 where key = 'run.easyOpening';
update public.game_config set value = 60 where key = 'duel.reserve';
