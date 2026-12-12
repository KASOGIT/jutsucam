#!/usr/bin/env bash
# Uploads a Chrome package to the existing Chrome Web Store item and submits it for review (API v2), signed in
# as the service account added in the dashboard's Account section. Needs jq, openssl and curl.
# Env: CWS_SERVICE_ACCOUNT_KEY (the JSON key), CWS_PUBLISHER_ID, CWS_ITEM_ID. Usage: cws-publish.sh <zip>
set -euo pipefail

zip=${1:?usage: cws-publish.sh <zip>}
: "${CWS_SERVICE_ACCOUNT_KEY:?}" "${CWS_PUBLISHER_ID:?}" "${CWS_ITEM_ID:?}"
api="https://chromewebstore.googleapis.com"
item="publishers/$CWS_PUBLISHER_ID/items/$CWS_ITEM_ID"

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }

# Service account JWT, exchanged for an access token.
email=$(jq -r .client_email <<<"$CWS_SERVICE_ACCOUNT_KEY")
keyfile=$(mktemp)
trap 'rm -f "$keyfile"' EXIT
jq -r .private_key <<<"$CWS_SERVICE_ACCOUNT_KEY" >"$keyfile"
now=$(date +%s)
header=$(printf '{"alg":"RS256","typ":"JWT"}' | b64url)
claims=$(jq -cn --arg iss "$email" --argjson iat "$now" \
  '{iss: $iss, scope: "https://www.googleapis.com/auth/chromewebstore", aud: "https://oauth2.googleapis.com/token", iat: $iat, exp: ($iat + 600)}' | b64url)
signature=$(printf '%s.%s' "$header" "$claims" | openssl dgst -sha256 -sign "$keyfile" | b64url)
token=$(curl -sS --fail-with-body https://oauth2.googleapis.com/token \
  --data-urlencode "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer" \
  --data-urlencode "assertion=$header.$claims.$signature" | jq -r .access_token)
auth=(-H "Authorization: Bearer $token")

echo "Uploading $zip"
upload=$(curl -sS --fail-with-body "${auth[@]}" -X POST -T "$zip" "$api/upload/v2/$item:upload")
state=$(jq -r .uploadState <<<"$upload")
for _ in $(seq 1 30); do
  [ "$state" = IN_PROGRESS ] || break
  sleep 10
  state=$(curl -sS --fail-with-body "${auth[@]}" "$api/v2/$item:fetchStatus" | jq -r .lastAsyncUploadState)
done
if [ "$state" != SUCCEEDED ]; then
  echo "Upload ended in $state: $upload" >&2
  exit 1
fi

echo "Submitting for review"
publish=$(curl -sS --fail-with-body "${auth[@]}" -X POST -H "Content-Type: application/json" \
  -d '{"publishType":"DEFAULT_PUBLISH"}' "$api/v2/$item:publish")
state=$(jq -r .state <<<"$publish")
case "$state" in
  PENDING_REVIEW | PUBLISHED) echo "Chrome Web Store: $state" ;;
  *) echo "Publish ended in $state: $publish" >&2; exit 1 ;;
esac
