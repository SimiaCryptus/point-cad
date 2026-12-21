#!/usr/bin/env bash
set -euo pipefail

export AWS_PAGER=""
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --no-recurse) ;; # leaf repo; accepted for uniform invocation
    --dry-run) DRY_RUN=1 ;;
    -h|--help)
      echo "Usage: ./deploy.sh [--no-recurse] [--dry-run]"
      exit 0
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      exit 2
      ;;
  esac
done

./fixup.sh --no-recurse
npm run build

if [[ "$DRY_RUN" -eq 1 ]]; then
  echo "[dry-run] Would sync ./theme-designer/ to s3://pcad.cognotik.com/ and invalidate CloudFront EKDUFGIO25T04"
  exit 0
fi

aws s3 sync --delete \
  --exclude "node_modules/*" \
  --exclude "*/node_modules/*" \
  --exclude ".git/*" \
  --exclude ".*" \
  --exclude ".*/*" \
  --exclude "*.sh" \
  ./theme-designer/ s3://pcad.cognotik.com/

aws cloudfront create-invalidation \
  --no-cli-pager \
  --distribution-id EKDUFGIO25T04 \
  --paths "/*"
