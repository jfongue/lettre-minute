#!/usr/bin/env bash
# Opens a working tree for one task, ready to build and publish, or removes it
# once its branch is merged. Every agent did this by hand (thirty times in each
# harness, three folder conventions): this is the one way now.
#
#   scripts/worktree.sh <sujet> [base]   new branch <sujet> from base (main), in .claude/worktrees/<sujet>
#   scripts/worktree.sh --done <sujet>   remove the tree, delete the branch locally and on origin if merged
#
# A sujet with a slash (claude/x, agent/x) names the branch; its last part names
# the folder. The secrets are copied, not linked: a tree may be built for a
# release while the main checkout changes branch.
set -euo pipefail

main_root="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"
cd "$main_root"

if [ "${1:-}" = --done ]; then
  branch="${2:?usage: scripts/worktree.sh --done <sujet>}"
  dir="$main_root/.claude/worktrees/${branch##*/}"
  if ! git merge-base --is-ancestor "$branch" main; then
    echo "Refusé : « $branch » n'est pas fusionnée dans main." >&2
    exit 1
  fi
  [ -d "$dir" ] && git worktree remove "$dir"
  git branch -D "$branch"  # merged into main, checked above; -d would test the main checkout's HEAD
  if git ls-remote --exit-code --heads origin "$branch" >/dev/null 2>&1; then
    git push origin --delete "$branch"
  fi
  exit 0
fi

branch="${1:?usage: scripts/worktree.sh <sujet> [base]}"
base="${2:-main}"
dir="$main_root/.claude/worktrees/${branch##*/}"

if [ -e "$dir" ]; then
  echo "Existe déjà : $dir" >&2
  exit 1
fi

# The same subject may already sit in another tree or an unmerged branch: the
# fix you are about to write may exist there (« tu as vérifié que le fix n'avait
# pas déjà été fait dans un autre worktree ? »).
node --experimental-strip-types scripts/release-status.ts | sed -n '/^Branches/,$p'

git worktree add -q -b "$branch" "$dir" "$base"

for file in .env.local android/app/google-services.json android/keystore.properties android/local.properties; do
  [ -f "$file" ] && cp "$file" "$dir/$file"
done
[ -d supabase/.temp ] && cp -R supabase/.temp "$dir/supabase/.temp"
for link in node_modules reddit/node_modules .cache; do
  [ -e "$link" ] && ln -s "$main_root/$link" "$dir/$link"
done

echo
echo "Prêt : $dir (branche $branch depuis $base)"
