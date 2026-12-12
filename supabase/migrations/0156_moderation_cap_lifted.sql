-- Le plafond de votes de modération payés par jour est levé (décision du
-- 12 décembre 2026) : 200, le haut de sa plage (0143), qu'aucun modérateur
-- n'atteint en une journée. Les votes déjà réglés à 0 XP le restent.
update public.game_config set value = 200 where key = 'moderation.rewardedPerDay';
