#!/usr/bin/env bash
# The data branch holds snapshots, season data and logos, apart from the code on main.
#   data-branch.sh checkout          put the data branch in ./data (an empty one on the first run)
#   data-branch.sh commit "message"  commit ./data and push it, retrying if another run pushed first
# DATA_REMOTE overrides the remote, which lets this run against a local repository.
set -euo pipefail

remote="${DATA_REMOTE:-https://x-access-token:${GITHUB_TOKEN:-}@github.com/${GITHUB_REPOSITORY:-}.git}"

case "${1:-}" in
  checkout)
    rm -rf data
    if git ls-remote --exit-code --heads "$remote" data >/dev/null 2>&1; then
      git clone --quiet --branch data --depth 1 "$remote" data
    else
      echo "No data branch yet. Starting an empty one."
      mkdir data
      git -C data init --quiet --initial-branch=data
      git -C data remote add origin "$remote"
    fi
    ;;
  commit)
    message="${2:?commit needs a message}"
    cd data
    git config user.name "extra-point-bot"
    git config user.email "extra-point-bot@users.noreply.github.com"
    git add -A
    if git diff --cached --quiet; then
      echo "No data changes."
      exit 0
    fi
    git commit --quiet -m "$message"
    for attempt in 1 2 3 4; do
      if git push --quiet origin HEAD:data; then
        echo "Pushed the data branch."
        exit 0
      fi
      echo "Push failed (attempt $attempt). Rebasing and retrying."
      git pull --rebase --quiet origin data || true
      sleep $((attempt * 2))
    done
    echo "Could not push the data branch." >&2
    exit 1
    ;;
  *)
    echo "usage: data-branch.sh checkout | commit <message>" >&2
    exit 2
    ;;
esac
