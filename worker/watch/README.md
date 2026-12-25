# La sonde extérieure

`lm-watchdog` voit presque tout, mais meurt avec le serveur qu'il surveille.
Ce Worker Cloudflare le remplace dans ce cas-là : chaque minute, il lit une
ligne de `game_config` sur `https://db.fongue.net` avec la clé publique, comme
l'app d'un joueur. Trois refus en quarante secondes, et un mail part à
fongue.jeremy@gmail.com ; un rappel toutes les six heures tant que ça dure,
puis un dernier mail au retour. Un redémarrage de la base (vingt secondes) ne
réveille personne.

- `npm ci && npm run check` ; `npm run deploy` (compte Cloudflare de fongue.net,
  `npx wrangler login`).
- Le mail passe par Email Routing (`send_email`), qui n'écrit qu'à une adresse
  vérifiée du compte : pas de clé, pas de Brevo, donc rien de commun avec les
  alertes du serveur.
- L'état (panne en cours, dernier mail) est une seule clé KV, `outage`, écrite
  seulement quand quelque chose change.
- Aucune route : on ne peut pas l'appeler d'Internet. Pour essayer l'alerte :
  `npx wrangler deploy --var PROBE_URL:https://db.fongue.net/essai`, attendre
  deux minutes, puis `npm run deploy`, qui envoie le mail de retour.
