#!/usr/bin/env bash
set -euo pipefail

# --== VARIABLES ==--
platform=$1; shift
tag="v$VERSION"

# --== PUBLISH ==--
if [ "$platform" = windows ]; then
  gh release view "$tag" >/dev/null 2>&1 && exit 0
  gh release create "$tag" "$@" --title "Whaddabout-U $VERSION" --target "$GITHUB_SHA" --generate-notes --latest
  exit 0
fi

# --== ADD TO THE RELEASE ==--
for _ in $(seq 60); do
  if gh release view "$tag" >/dev/null 2>&1; then
    exec gh release upload "$tag" "$@" --clobber
  fi
  sleep 20
done
echo "Release $tag never appeared"
exit 1
