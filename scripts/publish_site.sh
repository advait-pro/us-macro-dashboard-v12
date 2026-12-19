#!/usr/bin/env bash
# Publish the built site/ folder to the public site-only repository, which serves it with GitHub Pages.
# The private repository keeps the code and archive; only the page and its data files go public.
# Each publish replaces the public branch with a single commit, so its history stays one commit long.
#   SITE_DEPLOY_KEY    private half of a deploy key with write access on the public repository, or
#   SITE_DEPLOY_TOKEN  fine-grained token with Contents read/write on the public repository
#   SITE_REPO          owner/name of the public repository
set -euo pipefail
: "${SITE_REPO:?SITE_REPO is not set}"
if [ -n "${SITE_DEPLOY_KEY:-}" ]; then
  keyfile=$(mktemp)
  printf '%s\n' "$SITE_DEPLOY_KEY" > "$keyfile"
  chmod 600 "$keyfile"
  export GIT_SSH_COMMAND="ssh -i $keyfile -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
  remote="git@github.com:${SITE_REPO}.git"
elif [ -n "${SITE_DEPLOY_TOKEN:-}" ]; then
  remote="https://x-access-token:${SITE_DEPLOY_TOKEN}@github.com/${SITE_REPO}.git"
else
  echo "Neither SITE_DEPLOY_KEY nor SITE_DEPLOY_TOKEN is set: skipping publish" >&2
  exit 0
fi
out=$(mktemp -d)
cp -r site/. "$out"
touch "$out/.nojekyll"   # serve files as they are
cat > "$out/README.md" <<'MD'
# US Macro Dashboard

The published site. It is rebuilt automatically from a private repository, so changes made here are overwritten.
MD
cd "$out"
git init -q -b main
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A
git commit -q -m "Publish $(date -u +%Y-%m-%dT%H:%MZ)"
git push -q --force "$remote" main
echo "Published to https://github.com/${SITE_REPO}"
