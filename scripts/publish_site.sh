#!/usr/bin/env bash
# Publish the built site/ folder to the public site-only repository, which serves it with GitHub Pages.
# The private repository keeps the code and archive; only the page and its data files go public.
# Each publish replaces the public branch with a single commit, so its history stays one commit long.
#   SITE_DEPLOY_TOKEN  fine-grained token with Contents read/write on the public repository
#   SITE_REPO          owner/name of the public repository
set -euo pipefail
: "${SITE_REPO:?SITE_REPO is not set}"
if [ -z "${SITE_DEPLOY_TOKEN:-}" ]; then
  echo "SITE_DEPLOY_TOKEN is not set: skipping publish" >&2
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
git push -q --force "https://x-access-token:${SITE_DEPLOY_TOKEN}@github.com/${SITE_REPO}.git" main
echo "Published to https://github.com/${SITE_REPO}"
