#!/usr/bin/env bash
# Uploads the Firefox zip of a GitHub release (built clean by release.yml) to addons.mozilla.org as a new
# listed version, with the tag's source zip for the reviewers (the bundle is minified), through the AMO API v5.
# Run from the developer's machine, after their OK: it publishes. Needs gh, jq, node, curl.
# Config in ~/.config/jutsucam (or $AMO_CONFIG): amo.env (AMO_JWT_ISSUER=..., AMO_JWT_SECRET=...), created at
# https://addons.mozilla.org/developers/addon/api/key/. The zips land in ../jutsucam-releases/v<x>/ beside the repo.
# Usage: scripts/amo-publish.sh v0.0.43, or scripts/amo-publish.sh --status (read-only: the listed versions).
set -euo pipefail

tag=${1:?usage: amo-publish.sh v<version> | --status}
config=${AMO_CONFIG:-$HOME/.config/jutsucam}
# shellcheck source=/dev/null
source "$config/amo.env"
: "${AMO_JWT_ISSUER:?}" "${AMO_JWT_SECRET:?}"
export AMO_JWT_ISSUER AMO_JWT_SECRET
api="${AMO_API:-https://addons.mozilla.org}/api/v5/addons"
addon="$api/addon/jutsucam@kasogit"
repo=$(cd "$(dirname "$0")/.." && pwd)

# AMO refuses a token that lives over five minutes, so each request signs its own.
jwt() {
  node -e '
    const { createHmac, randomUUID } = require("node:crypto");
    const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const iat = Math.floor(Date.now() / 1000);
    const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ iss: process.env.AMO_JWT_ISSUER, jti: randomUUID(), iat, exp: iat + 240 })}`;
    console.log(`${body}.${createHmac("sha256", process.env.AMO_JWT_SECRET).update(body).digest("base64url")}`);'
}

# Prints the response body; on an HTTP error prints it to stderr and fails.
request() {
  local token body
  token=$(jwt)
  if ! body=$(curl -sS --fail-with-body -H "Authorization: JWT $token" "$@"); then
    echo "$body" >&2
    return 1
  fi
  printf '%s' "$body"
}

if [ "$tag" = --status ]; then
  versions=$(request "$addon/versions/?filter=all_without_unlisted")
  jq '[.results[] | {version, status: .file.status, created: .file.created, reviewed}]' <<<"$versions"
  exit 0
fi

dir="$(dirname "$repo")/jutsucam-releases/$tag"
zip="$dir/jutsucam-firefox-$tag.zip"
source_zip="$dir/jutsucam-source-$tag.zip"
mkdir -p "$dir"
[ -f "$zip" ] || gh release download "$tag" -R KASOGIT/jutsucam -p "jutsucam-firefox-$tag.zip" -D "$dir"
[ -f "$source_zip" ] || git -C "$repo" archive --format=zip -o "$source_zip" "$tag" -- . ':(exclude)docs/media' ':(exclude)docs/store'

echo "Uploading $zip"
upload=$(request -F "channel=listed" -F "upload=@$zip" "$api/upload/")
uuid=$(jq -r .uuid <<<"$upload")
for _ in $(seq 1 60); do
  [ "$(jq -r .processed <<<"$upload")" = false ] || break
  sleep 5
  upload=$(request "$api/upload/$uuid/")
done
if [ "$(jq -r '.processed and .valid' <<<"$upload")" != true ]; then
  echo "Validation failed or still running (upload $uuid):" >&2
  jq '{processed, valid, errors: [.validation.messages[]? | select(.type == "error")]}' <<<"$upload" >&2
  exit 1
fi

# The source only goes through as multipart, which takes no notes: they follow in a JSON call.
echo "Submitting version with $source_zip"
version=$(request -F "upload=$uuid" -F "source=@$source_zip" "$addon/versions/")
echo "addons.mozilla.org: $(jq -r '"\(.version) \(.file.status)"' <<<"$version")"

notes="Source: https://github.com/KASOGIT/jutsucam/tree/$tag (README media left out of the source zip).
Build with Node.js 22.18 or later: npm ci && npm run release. The Firefox package is dist-firefox/.
The build downloads the MediaPipe models and the font, each checked against a sha256 in scripts/fetch-models.mjs."
if ! request -X PATCH -H "Content-Type: application/json" -d "$(jq -n --arg notes "$notes" '{approval_notes: $notes}')" \
  "$addon/versions/$(jq -r .id <<<"$version")/" >/dev/null; then
  echo "The version is submitted, but its notes to the reviewers were not saved: add them in the dashboard" >&2
  exit 1
fi
