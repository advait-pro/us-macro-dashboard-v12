#!/usr/bin/env bash
# Publish only site/data/live.json (or the data files named as arguments) to the public site repository, on top of whatever is live there.
# The full update republishes the whole site; this runs every 15 minutes and must never roll back
# newer data from a full update, so it fetches the live branch, swaps in the one file and pushes
# with a lease: if a full update published in between, it fetches again and retries.
#   SITE_DEPLOY_KEY / SITE_DEPLOY_TOKEN / SITE_REPO: as for publish_site.sh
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
src="$(pwd)/site/data"
files=("${@:-live.json}")
for attempt in 1 2 3 4; do
  out=$(mktemp -d)
  git clone -q --depth 1 --branch main "$remote" "$out"
  cd "$out"
  head=$(git rev-parse HEAD)
  for f in "${files[@]}"; do cp "$src/$f" "data/$f"; done
  git add data
  if git diff --cached --quiet; then echo "${files[*]} unchanged"; exit 0; fi
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  # keep the public branch one commit long, as publish_site.sh does
  git commit -q --amend -m "Publish $(date -u +%Y-%m-%dT%H:%MZ) (${files[*]})"
  if git push -q --force-with-lease="main:$head" "$remote" main; then
    echo "Published ${files[*]} to https://github.com/${SITE_REPO}"
    exit 0
  fi
  echo "The site changed while publishing (attempt $attempt); retrying" >&2
  cd /; sleep $((attempt * 5))
done
echo "Could not publish ${files[*]}" >&2
exit 1
