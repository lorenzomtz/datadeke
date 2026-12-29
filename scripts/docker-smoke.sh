#!/usr/bin/env bash
# Smoke test the DataDeke production image through its public HTTP contract.
# Usage: scripts/docker-smoke.sh <image> [expected-site-url] [expected-build-sha]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IMAGE="${1:-}"
EXPECTED_SITE_URL="${2:-http://localhost:5173}"
EXPECTED_BUILD_SHA="${3:-${EXPECTED_BUILD_SHA:-}}"

if [ -z "$IMAGE" ]; then
  echo "usage: $0 <image> [expected-site-url] [expected-build-sha]" >&2
  exit 2
fi

EXPECTED_SITE_URL="${EXPECTED_SITE_URL%/}"
CONTAINER_PORT="${CONTAINER_PORT:-8088}"
HOST_PORT="${HOST_PORT:-18088}"
CONTAINER="datadeke-smoke-$$"
TMP_DIR="$(mktemp -d)"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

header_value() {
  grep -i -m 1 "^$2:" "$1" | sed 's/^[^:]*:[[:space:]]*//' | tr -d '\r'
}

assert_header() {
  local file="$1" name="$2" pattern="$3" label="$4" value
  value="$(header_value "$file" "$name" || true)"
  [ -n "$value" ] || fail "$label missing $name header"
  printf '%s' "$value" | grep -Eiq "$pattern" || fail "$label expected $name matching /$pattern/, got '$value'"
}

fetch() {
  local url="$1" prefix="$2"
  shift 2
  curl -fsS -D "$prefix.headers" -o "$prefix.body" "$@" "$url"
}

assert_status() {
  local url="$1" expected="$2" label="$3" code
  code="$(curl -sS -o /dev/null -w '%{http_code}' "$url")" || fail "$label request failed"
  [ "$code" = "$expected" ] || fail "$label expected HTTP $expected, got $code"
}

assert_revalidates() {
  local headers="$1" url="$2" label="$3" etag code
  etag="$(header_value "$headers" "ETag" || true)"
  [ -n "$etag" ] || fail "$label missing ETag for revalidation"
  code="$(curl -sS -o /dev/null -w '%{http_code}' -H "If-None-Match: ${etag}" "$url")" || fail "$label conditional request failed"
  [ "$code" = "304" ] || fail "$label expected 304 on revalidation, got $code"
}

BASE="http://127.0.0.1:${HOST_PORT}"

echo "Starting $IMAGE on container port $CONTAINER_PORT (host port $HOST_PORT)..."
docker run -d --name "$CONTAINER" \
  -e "PORT=${CONTAINER_PORT}" \
  -p "127.0.0.1:${HOST_PORT}:${CONTAINER_PORT}" \
  --health-interval=2s --health-timeout=2s --health-start-period=1s --health-retries=15 \
  "$IMAGE" >/dev/null

for _ in $(seq 1 30); do
  if curl -fsS "$BASE/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

status=""
for _ in $(seq 1 30); do
  status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$CONTAINER")"
  if [ "$status" = "healthy" ]; then
    break
  fi
  if [ "$status" = "unhealthy" ]; then
    fail "container reported unhealthy"
  fi
  sleep 1
done
[ "$status" = "healthy" ] || fail "container healthcheck did not become healthy (status: ${status:-unknown})"

# Health endpoint
fetch "$BASE/healthz" "$TMP_DIR/healthz"
assert_header "$TMP_DIR/healthz.headers" "Content-Type" '^text/plain' "/healthz"

# Root shell and metadata
fetch "$BASE/" "$TMP_DIR/index"
assert_header "$TMP_DIR/index.headers" "Content-Type" '^text/html' "/"
assert_header "$TMP_DIR/index.headers" "Cache-Control" 'no-cache' "/"
grep -Fq '<div id="root">' "$TMP_DIR/index.body" || fail "/ does not serve the SPA shell"
assert_revalidates "$TMP_DIR/index.headers" "$BASE/" "/"
grep -Fq "content=\"${EXPECTED_SITE_URL}/\"" "$TMP_DIR/index.body" || fail "/ metadata og:url does not point at ${EXPECTED_SITE_URL}"
grep -Fq "content=\"${EXPECTED_SITE_URL}/og-image.png\"" "$TMP_DIR/index.body" ||
  fail "/ metadata og:image does not point at ${EXPECTED_SITE_URL}"
if [ "$EXPECTED_SITE_URL" != "http://localhost:5173" ]; then
  ! grep -Fq "localhost:5173" "$TMP_DIR/index.body" || fail "/ metadata still contains localhost:5173"
fi

# Content-hashed scripts, styles, and fonts
ASSET_PATH="$(grep -oE '/assets/[A-Za-z0-9._-]+\.js' "$TMP_DIR/index.body" | head -n 1 || true)"
[ -n "$ASSET_PATH" ] || fail "could not find a hashed JS asset in index.html"
fetch "$BASE$ASSET_PATH" "$TMP_DIR/asset" --compressed
assert_header "$TMP_DIR/asset.headers" "Content-Type" 'javascript' "$ASSET_PATH"
assert_header "$TMP_DIR/asset.headers" "Cache-Control" 'immutable' "$ASSET_PATH"
assert_header "$TMP_DIR/asset.headers" "Content-Encoding" '^gzip$' "$ASSET_PATH"

CSS_PATH="$(grep -oE '/assets/[A-Za-z0-9._-]+\.css' "$TMP_DIR/index.body" | head -n 1 || true)"
[ -n "$CSS_PATH" ] || fail "could not find a hashed CSS asset in index.html"
fetch "$BASE$CSS_PATH" "$TMP_DIR/css" --compressed
assert_header "$TMP_DIR/css.headers" "Content-Type" '^text/css' "$CSS_PATH"
assert_header "$TMP_DIR/css.headers" "Cache-Control" 'immutable' "$CSS_PATH"

FONT_PATH="$(grep -oE '/assets/[A-Za-z0-9._-]+\.woff2' "$TMP_DIR/css.body" | head -n 1 || true)"
[ -n "$FONT_PATH" ] || fail "could not find a font asset in CSS"
fetch "$BASE$FONT_PATH" "$TMP_DIR/font"
assert_header "$TMP_DIR/font.headers" "Content-Type" '^font/woff2' "$FONT_PATH"
assert_header "$TMP_DIR/font.headers" "Cache-Control" 'immutable' "$FONT_PATH"

# Release metadata revalidates and matches the expected build when provided
if ! command -v node >/dev/null 2>&1; then
  fail "node is required to validate /release.json"
fi
fetch "$BASE/release.json" "$TMP_DIR/release"
assert_header "$TMP_DIR/release.headers" "Content-Type" '^application/json' "/release.json"
assert_header "$TMP_DIR/release.headers" "Cache-Control" 'no-cache' "/release.json"
assert_revalidates "$TMP_DIR/release.headers" "$BASE/release.json" "/release.json"
node "$SCRIPT_DIR/check-release-json.mjs" "$TMP_DIR/release.body" "$EXPECTED_BUILD_SHA" ||
  fail "/release.json is missing, malformed, or does not match expected sha '${EXPECTED_BUILD_SHA}'"

# Data snapshot JSON revalidates and compresses
fetch "$BASE/data/manifest.json" "$TMP_DIR/manifest" --compressed
assert_header "$TMP_DIR/manifest.headers" "Content-Type" '^application/json' "/data/manifest.json"
assert_header "$TMP_DIR/manifest.headers" "Cache-Control" 'no-cache' "/data/manifest.json"
assert_header "$TMP_DIR/manifest.headers" "Content-Encoding" '^gzip$' "/data/manifest.json"
assert_revalidates "$TMP_DIR/manifest.headers" "$BASE/data/manifest.json" "/data/manifest.json"
assert_status "$BASE/data/league.json" 200 "/data/league.json"

# Brand assets and web manifest MIME types
fetch "$BASE/favicon.svg" "$TMP_DIR/favicon"
assert_header "$TMP_DIR/favicon.headers" "Content-Type" '^image/svg\+xml' "/favicon.svg"
fetch "$BASE/og-image.png" "$TMP_DIR/og"
assert_header "$TMP_DIR/og.headers" "Content-Type" '^image/png' "/og-image.png"
fetch "$BASE/site.webmanifest" "$TMP_DIR/webmanifest"
assert_header "$TMP_DIR/webmanifest.headers" "Content-Type" '^application/manifest\+json' "/site.webmanifest"
assert_header "$TMP_DIR/webmanifest.headers" "Cache-Control" 'no-cache' "/site.webmanifest"
fetch "$BASE/design-system.html" "$TMP_DIR/design"
assert_header "$TMP_DIR/design.headers" "Cache-Control" 'no-cache' "/design-system.html"
assert_status "$BASE/not-a-route" 404 "unknown path"
assert_status "$BASE/assets/missing-file.js" 404 "missing hashed asset"
curl -sS -D "$TMP_DIR/missing.headers" -o /dev/null "$BASE/assets/missing-file.js"
missing_cache="$(header_value "$TMP_DIR/missing.headers" "Cache-Control" || true)"
if printf '%s' "$missing_cache" | grep -Eiq 'immutable'; then
  fail "missing hashed asset must not be immutable-cached (got '$missing_cache')"
fi

# Image contract: non-root, configurable port, static-only contents
uid="$(docker run --rm --entrypoint id "$IMAGE" -u)"
[ -n "$uid" ] || fail "image user could not be determined"
[ "$uid" != "0" ] || fail "image runs as root"

exposed="$(docker inspect --format '{{json .Config.ExposedPorts}}' "$IMAGE")"
printf '%s' "$exposed" | grep -Fq '"8080/tcp"' || fail "image does not expose port 8080 (got $exposed)"

docker run --rm --entrypoint sh "$IMAGE" -c '
  set -eu
  test ! -e /app
  test ! -e /usr/src/app
  test ! -e /usr/share/nginx/html/src
  test ! -e /usr/share/nginx/html/docs
  test ! -e /usr/share/nginx/html/node_modules
  test ! -e /usr/share/nginx/html/package.json
  if find /usr/share/nginx/html -type f \( -name ".env*" -o -name "*.key" -o -name "*.pem" -o -name "*.ts" -o -name "*.tsx" -o -name "*.test.*" -o -name "*.md" \) | grep -q .; then
    exit 1
  fi
' || fail "image contains source, tests, dependencies, caches, or secret files"
docker run --rm --entrypoint sh "$IMAGE" -c \
  'test -f /usr/share/nginx/html/index.html && test -f /usr/share/nginx/html/design-system.html && test -f /usr/share/nginx/html/data/manifest.json && test -f /usr/share/nginx/html/release.json' ||
  fail "image is missing static build output"

echo "PASS: $IMAGE"
