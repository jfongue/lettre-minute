#!/usr/bin/env bash
# Prépare une session Claude Code dans le cloud (claude.ai/code, environnement
# « Cloud LM ») : ce que le Mac garde hors du dépôt — `.env.local`, clés de
# signature, Firebase, clé Play, méthode de travail — est rebâti depuis les
# variables de l'environnement cloud. Voir docs/cloud.md pour la liste.
#
#   scripts/cloud-setup.sh           dépendances npm et secrets (le hook
#                                    SessionStart le lance, quelques secondes)
#   scripts/cloud-setup.sh chrome    + un Chromium pour les captures et
#                                    crazygames:check / flows (~1 min)
#   scripts/cloud-setup.sh android   + JDK 21 et SDK Android pour
#                                    android:bundle / android:release (~3 min)
#
# Idempotent, ne fait rien hors du cloud sans y être appelé, et n'écrase jamais
# un fichier qu'aucune variable ne remplace. Les variables d'environnement
# qu'il découvre partent dans $CLAUDE_ENV_FILE, que la session relit.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
say() { echo "cloud-setup: $*" >&2; }
export_env() {
  export "$1=$2"
  [ -n "${CLAUDE_ENV_FILE:-}" ] && printf 'export %s=%q\n' "$1" "$2" >>"$CLAUDE_ENV_FILE"
  return 0
}
# Une variable base64 collée depuis macOS peut porter des retours à la ligne.
decode() { printf '%s' "$1" | tr -d ' \n\r' | base64 -d; }

# --- Dépendances ---------------------------------------------------------
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  say "npm ci"
  npm ci --no-audit --no-fund --loglevel=error >&2
fi

# --- Secrets -------------------------------------------------------------
# Dans un environnement partagé avec d'autres projets, chaque variable se
# préfixe LM_ : Vite fait passer une VITE_* de l'environnement avant les .env,
# et Wisdom Kingdom se brancherait sinon sur la base de Lettre Minute.
while IFS= read -r name; do
  [ -n "$name" ] && export "${name#LM_}=${!name}"
done < <(compgen -e | grep -E '^LM_(VITE_|ANDROID_KEY|GOOGLE_SERVICES_|PLAY_SERVICE_|SUPABASE_|CLAUDE_LOCAL_)' || true)

# .env.local : toute variable VITE_* de l'environnement, telle quelle.
vite_vars="$(env | grep -E '^VITE_[A-Z0-9_]+=' | sort || true)"
if [ -n "$vite_vars" ]; then
  printf '# Écrit par scripts/cloud-setup.sh depuis les variables de l’environnement cloud.\n%s\n' "$vite_vars" >.env.local
  say ".env.local ($(printf '%s\n' "$vite_vars" | wc -l | tr -d ' ') variables)"
elif [ ! -f .env.local ]; then
  say "aucune VITE_* : le jeu tourne sans Supabase ni pubs (voir .env.example)"
fi

if [ -n "${ANDROID_KEYSTORE_BASE64:-}" ]; then
  mkdir -p .cache
  decode "$ANDROID_KEYSTORE_BASE64" >.cache/upload.keystore
  cat >android/keystore.properties <<EOF
storeFile=../.cache/upload.keystore
storePassword=${ANDROID_KEYSTORE_PASSWORD:?ANDROID_KEYSTORE_PASSWORD manque}
keyAlias=${ANDROID_KEY_ALIAS:?ANDROID_KEY_ALIAS manque}
keyPassword=${ANDROID_KEY_PASSWORD:-$ANDROID_KEYSTORE_PASSWORD}
EOF
  say "android/keystore.properties"
fi

if [ -n "${GOOGLE_SERVICES_JSON_BASE64:-}" ]; then
  decode "$GOOGLE_SERVICES_JSON_BASE64" >android/app/google-services.json
  say "android/app/google-services.json"
fi

if [ -n "${PLAY_SERVICE_ACCOUNT_JSON:-}" ]; then
  mkdir -p .cache
  # Le JSON brut ou son base64 : les deux se collent dans l'interface.
  case "$PLAY_SERVICE_ACCOUNT_JSON" in
    \{*) printf '%s' "$PLAY_SERVICE_ACCOUNT_JSON" >.cache/play-key.json ;;
    *) decode "$PLAY_SERVICE_ACCOUNT_JSON" >.cache/play-key.json ;;
  esac
  export_env PLAY_KEY "$root/.cache/play-key.json"
  say "clé Play (.cache/play-key.json)"
fi

# CLAUDE.local.md est hors du dépôt public : il revient d'une variable, et sa
# copie part aussi sur la sortie standard, que le hook ajoute au contexte au
# cas où la session aurait lu ses fichiers de mémoire avant qu'il existe.
if [ -n "${CLAUDE_LOCAL_MD_BASE64:-}" ]; then
  decode "$CLAUDE_LOCAL_MD_BASE64" >CLAUDE.local.md
  say "CLAUDE.local.md"
  if [ "${1:-}" = "" ]; then
    printf 'Méthode de travail du propriétaire (CLAUDE.local.md, rebâti par scripts/cloud-setup.sh) :\n\n'
    cat CLAUDE.local.md
  fi
fi

# La CLI Supabase lit SUPABASE_ACCESS_TOKEN elle-même ; seul le lien au projet
# manque à un clone neuf.
if [ -n "${SUPABASE_ACCESS_TOKEN:-}" ] && [ -n "${SUPABASE_PROJECT_REF:-}" ] && [ ! -f supabase/.temp/project-ref ]; then
  mkdir -p .cache/supabase-home
  if SUPABASE_HOME="$root/.cache/supabase-home" npx -y supabase@latest link --project-ref "$SUPABASE_PROJECT_REF" >&2; then
    say "supabase lié"
  else
    say "supabase link a échoué (réseau de l’environnement ?)"
  fi
fi
# La CLI Supabase lit ce nom-là, pas le préfixé.
if [ -n "${LM_SUPABASE_ACCESS_TOKEN:-}" ]; then export_env SUPABASE_ACCESS_TOKEN "$SUPABASE_ACCESS_TOKEN"; fi
export_env SUPABASE_HOME "$root/.cache/supabase-home"

# --- Outils lourds, à la demande -----------------------------------------
find_chrome() {
  for c in "${CHROME:-}" google-chrome google-chrome-stable chromium chromium-browser; do
    [ -n "$c" ] && command -v "$c" >/dev/null 2>&1 && { command -v "$c"; return; }
  done
  ls -d "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | tail -1 || true
}

if [ "${1:-}" = chrome ] && [ -z "$(find_chrome)" ]; then
  say "installation de Chromium (playwright)"
  npx -y playwright@1.49.1 install --with-deps chromium >&2
fi
chrome="$(find_chrome)"
[ -n "$chrome" ] && export_env CHROME "$chrome"

if [ "${1:-}" = android ]; then
  if ! java -version 2>&1 | grep -q '"21'; then
    say "installation du JDK 21"
    (apt-get update -qq && apt-get install -y -qq openjdk-21-jdk-headless) >&2
  fi
  java_home="$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")"
  export_env JAVA_HOME "$java_home"
  sdk="${ANDROID_HOME:-$HOME/android-sdk}"
  if [ ! -x "$sdk/cmdline-tools/latest/bin/sdkmanager" ]; then
    say "installation du SDK Android dans $sdk"
    mkdir -p "$sdk/cmdline-tools"
    curl -sSLo "$sdk/ct.zip" https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
    unzip -q "$sdk/ct.zip" -d "$sdk/cmdline-tools" && mv "$sdk/cmdline-tools/cmdline-tools" "$sdk/cmdline-tools/latest" && rm "$sdk/ct.zip"
  fi
  yes | "$sdk/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null 2>&1 || true
  "$sdk/cmdline-tools/latest/bin/sdkmanager" "platforms;android-36" "build-tools;36.0.0" "platform-tools" >/dev/null
  printf 'sdk.dir=%s\n' "$sdk" >android/local.properties
  export_env ANDROID_HOME "$sdk"
  say "Android prêt (JAVA_HOME=$java_home, ANDROID_HOME=$sdk)"
fi

exit 0
