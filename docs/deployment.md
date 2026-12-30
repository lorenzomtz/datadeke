# Docker Deployment

DataDeke is a client-side React SPA with no application server or database at runtime. The repository
owns the production image and its runtime contract. The production site is live at
<https://datadeke.com>, running from a homelab LXC container (CT 112) behind a Cloudflare Tunnel
(CT 113). Published snapshot slices are served separately from Cloudflare R2 at
<https://data.datadeke.com>; the runtime image carries no snapshot data. The homelab service
definitions, Cloudflare ingress, DNS/TLS, and edge hardening live in the separate `homelab-infra`
repository (R2/data-host setup is tracked in `homelab-infra` issue #25).

## Image

[`Dockerfile`](../Dockerfile) is a two-stage build:

- **Build stage:** `node:22.22.2-bookworm-slim` installs `pnpm@12.18.0`, runs
  `pnpm install --frozen-lockfile`, and runs `pnpm build` (`tsc -b && vite build`). `VITE_SITE_URL` is a
  build argument (default `http://localhost:5173`) that resolves the `%DD_*%` Open Graph, Twitter, and
  document metadata placeholders in `index.html`. `VITE_DATA_BASE_URL` (default
  `https://data.datadeke.com`) selects the R2 data host the SPA fetches Published snapshot slices from.
  `BUILD_SHA` (default `unknown`) is written to `/release.json` in the build output for deployment
  verification.
- **Runtime stage:** `nginxinc/nginx-unprivileged:1.27-alpine` serves the built `dist/` output as the
  non-root `nginx` user (UID 101). Only the static build and
  [`docker/default.conf.template`](../docker/default.conf.template) are copied into the runtime stage.

[`.dockerignore`](../.dockerignore) keeps `.git`, dependencies, caches, build output, docs, data-sync
scripts, tests, `.env*`, `.secrets`, and `*.key`/`*.pem` files out of the image build context. Source and
tooling exist only in the intermediate build stage; the final image contains the static build, nginx
configuration, and the base image's static runtime files.

The final image contains only the static SPA build (no snapshot data); `.dockerignore` excludes
`public/data/`, so local or generated snapshots never enter the build context.

### Build

```bash
docker buildx build --platform linux/amd64 \
  --build-arg VITE_SITE_URL=https://datadeke.com \
  --build-arg VITE_DATA_BASE_URL=https://data.datadeke.com \
  --build-arg BUILD_SHA="$(git rev-parse HEAD)" \
  -t datadeke:local --load .
```

- The production origin is `https://datadeke.com`. The value must include the scheme and must not include
  a trailing path.
- `VITE_SITE_URL` and `VITE_DATA_BASE_URL` are baked in at build time. Changing either requires
  rebuilding the image; passing them at `docker run` has no effect.
- Pinned Node.js `22.22.2` and pnpm `12.18.0` versions plus `pnpm-lock.yaml` make the build repeatable from
  the existing lockfile. Base images use version tags (`node:22.22.2-bookworm-slim`,
  `nginxinc/nginx-unprivileged:1.27-alpine`) rather than digest pins. Base images support both
  `linux/amd64` and `linux/arm64`; use `--platform` or buildx when targeting a specific homelab
  architecture.
- No data files or manual steps are required at build time; the existing lockfile is used and snapshot
  data is fetched at runtime from the data host.

### Release images and GHCR

Production delivery spans two repositories: `datadeke` owns the image build, smoke test, immutable GHCR
publish, and cross-repo dispatch; the private `homelab-infra` repository owns CT 112 deployment,
verification, Compose pinning, and rollback.

```text
datadeke main push
  -> CI (pnpm check + non-production Docker build/smoke)
  -> release.yml (workflow_run: successful main-branch push CI)
     -> build linux/amd64 with VITE_SITE_URL=https://datadeke.com and BUILD_SHA=<full-sha>
     -> scripts/docker-smoke.sh against the production image
     -> push ghcr.io/lorenzomtz/datadeke:sha-<full-sha>
     -> verify anonymous public GHCR manifest
     -> POST repository_dispatch datadeke-release {sha, image, digest} to homelab-infra
        -> Deploy DataDeke verifies the public manifest digest
        -> joins Tailscale as ephemeral tag:gh-deploy
        -> SSH gh-deploy@10.0.0.177 -> sudo /usr/local/sbin/datadeke-deploy <sha>
        -> CT 112 pulls/restarts; host verifies container health, /healthz, /release.json
           (rolls back previous Compose/image on failure)
        -> Deploy DataDeke verifies public /healthz + /release.json
        -> commits services/datadeke/docker-compose.yml pin to homelab-infra main
```

The `datadeke` release workflow runs with `contents: read` and `packages: write`, serialized under the
non-cancelling `datadeke-release` concurrency group, and:

1. Checks out the exact tested commit (`github.event.workflow_run.head_sha`).
2. Builds `linux/amd64` with `VITE_SITE_URL=https://datadeke.com` and `BUILD_SHA=<commit>`, adding OCI
   revision/source labels.
3. Runs `scripts/docker-smoke.sh <image> https://datadeke.com <commit>` against the production image.
4. Pushes only the immutable tag `ghcr.io/lorenzomtz/datadeke:sha-<full-commit>` (no `latest` or `main` tag).
5. Verifies the pushed tag can be inspected anonymously from GHCR, failing if the package is private.
6. Dispatches `datadeke-release` to `lorenzomtz/homelab-infra` with `{sha, image, digest}` and fails the
   job clearly if the image push, public-read check, or dispatch fails.

PRs and non-`main` branches never publish or dispatch.

Required setup for the cross-repo pipeline:

- The `ghcr.io/lorenzomtz/datadeke` GHCR package set to public-read so CT 112 can pull without credentials;
  the workflow verifies anonymous manifest access after each push. The first package created from a
  private repository may start private: if the public-read check fails, set **Packages → datadeke →
  Package settings → Change visibility → Public** (or
  `gh api --method PATCH /user/packages/container/datadeke -f visibility=public`) and rerun the release.
- A `datadeke` repository secret `HOMELAB_INFRA_DISPATCH_TOKEN`: a fine-grained PAT scoped only to
  `lorenzomtz/homelab-infra` with `Contents: read/write`, used to send the `datadeke-release` dispatch.
- `homelab-infra` repository secrets: `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET` (the full OAuth client
  secret, `tskey-client-…`, stored without surrounding whitespace), `HOMELAB_SSH_PRIVATE_KEY`, and
  optionally `HOMELAB_SSH_KNOWN_HOSTS`.
- Proxmox host prerequisites in `homelab-infra`: root-owned `/usr/local/sbin/datadeke-deploy` (from
  `scripts/deploy-datadeke.sh`), restricted `gh-deploy` SSH user with key-only auth and sudo access to
  only that script (`sudo` package installed), `tag:gh-deploy` Tailscale OAuth client and ACL grant for
  only `10.0.0.177:22`, and CT 112 outbound GHCR access. Full steps live in
  `homelab-infra/services/datadeke/README.md#automated-deploy-prerequisites`.

Operational reminders:

- Rotate `HOMELAB_INFRA_DISPATCH_TOKEN` before its PAT expiry and update the `datadeke` secret.
- Keep the GHCR package public-read; re-verify anonymous manifest access if package visibility or ownership
  changes.
- Rotate the Tailscale OAuth client/secret and the `gh-deploy` SSH key on schedule, updating the
  `homelab-infra` secrets; refresh `HOMELAB_SSH_KNOWN_HOSTS` if the host key changes.
- In `homelab-infra`, reinstall `/usr/local/sbin/datadeke-deploy` whenever `scripts/deploy-datadeke.sh`
  changes. Any Compose configuration change requires updating the approved-shape check and tests in
  `scripts/deploy-datadeke.sh` / `scripts/deploy-datadeke.test.sh`; automated releases only change the
  `image:` line.
- Rollback is a `Deploy DataDeke` `workflow_dispatch` with the previous published SHA. Emergency manual
  fallback uses the installed host script with the candidate Compose on stdin (see
  `homelab-infra/services/datadeke/README.md#emergency-manual-fallback`); build/smoke the image locally
  first using the commands below if the image still needs to be published.

The deploy side (Compose pinning, CT 112 rollout, verification, and rollback) lives in the private
`homelab-infra` repository; see `services/datadeke/README.md` there for its runbook, troubleshooting, and
operational reminders.

### Run

```bash
docker run --rm \
  --name datadeke \
  -p 8080:8080 \
  datadeke:local
```

Open `http://localhost:8080/`; the default hash route normalizes to `#/overview`. The homelab
production instance is served at <https://datadeke.com>.

## Configuration

| Name | Kind | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_SITE_URL` | build argument | `http://localhost:5173` | Public origin for absolute Open Graph/Twitter and metadata URLs. Production uses `https://datadeke.com`. |
| `VITE_DATA_BASE_URL` | build argument | `https://data.datadeke.com` | Base URL for Published snapshot slices. Local dev falls back to `/data/` in `src/lib/leagueData.ts`. |
| `BUILD_SHA` | build argument | `unknown` | Commit SHA written to `/release.json` for deploy verification. |
| `PORT` | runtime environment variable | `8080` | Port nginx listens on inside the container. The container runs as non-root, so use a port above 1024 unless the runtime grants `CAP_NET_BIND_SERVICE`. |

`EXPOSE 8080` is declared for the default port. To publish on a different container port, set `PORT` and
publish the matching port:

```bash
docker run --rm \
  -e PORT=9090 \
  -p 9090:9090 \
  datadeke:local
```

No runtime secrets or provider credentials are used by the container. Provider keys (`NATURALSTATTRICK_KEY`,
`ONICE_API_KEY`, and key files) belong only to the server-side `pnpm data` sync and must never be passed as
build arguments or baked into the image.

## Runtime contract

The container serves:

- `/` and `/design-system.html` — the SPA and design-system preview documents; hash routes such as
  `#/overview`, `#/shot-lab`, `#/players`, `#/standings`, and `#/models` resolve in the browser with no
  history-mode rewrite. Unknown paths return `404`.
- `/assets/*` — content-hashed Vite JavaScript, CSS, and local font assets.
- The origin does **not** serve `/data/*`; Published snapshot slices come from `https://data.datadeke.com`
  (R2 custom domain). Requests to `/data/*` return 404.
- `/favicon.svg`, `/og-image.png`, `/site.webmanifest` — brand and install assets.
- `/release.json` — build metadata `{"sha":"<BUILD_SHA>"}` (`application/json`, `no-cache`) used to verify the deployed commit.
- `/healthz` — healthcheck endpoint returning `200` with `text/plain` `ok`.

### Healthcheck

The image defines a Docker `HEALTHCHECK` (see [`Dockerfile`](../Dockerfile)) with a 30-second interval,
3-second timeout, 5-second start period, and 3 retries that requests `http://127.0.0.1:${PORT}/healthz`
with `wget`.

`/healthz` is also suitable as a homelab HTTP probe (`GET /healthz` on the configured container port,
expect `200`). Inspect the container health while it runs:

```bash
docker inspect --format '{{json .State.Health}}' datadeke
```

### Caching, compression, and MIME types

| Path | `Cache-Control` | Notes |
| --- | --- | --- |
| `/assets/*` | `public, max-age=31536000, immutable` | Existing content-hashed files; safe to cache indefinitely. Missing assets return `404` without the immutable header. |
| `/`, `/index.html`, `/design-system.html`, `/site.webmanifest`, `/favicon.svg`, `/og-image.png`, `/release.json` | `no-cache` | Revalidated with ETag/Last-Modified so rebuilt deploys do not serve stale metadata. |
| `/healthz` | `no-store` | Not cached; access logging disabled. |

Published snapshot caching is owned by the data host: snapshot-scoped slice URLs are immutable
(`Cache-Control: public, max-age=31536000, immutable`) and `current.json` is `no-cache` with ETag
revalidation. Cloudflare preserves these headers (Browser Cache TTL = Respect Existing Headers).

- nginx gzip compression is enabled for JavaScript, CSS, JSON, web manifest, SVG, and plain text responses
  (`gzip_vary on`, `gzip_proxied any`, level 5, minimum 256 bytes). Pre-compressed fonts and images are
  served as-is.
- Brotli is not part of the stock nginx build; if required, terminate Brotli at the homelab edge in
  front of the container. Production preserves the origin `Cache-Control` headers through Cloudflare
  (Browser Cache TTL = Respect Existing Headers).
- MIME types are explicit for the contract: `application/json` for `.json`, `application/manifest+json`
  for `.webmanifest`, `image/svg+xml` for `.svg`, `image/png` for `.png`, plus the image's standard
  JavaScript, CSS, HTML, and WOFF/WOFF2 mappings.

## Data refresh

Image builds do **not** run `pnpm data` and the runtime image carries no snapshot data. Snapshot
refreshes are independent of app releases:

- The scheduled GitHub Actions workflow `.github/workflows/data-publish.yml` runs `pnpm data --publish`
  daily at 07:00 UTC (11 PM PST / midnight PDT) and on `workflow_dispatch` (main only, serialized under the `published-snapshot`
  concurrency group). Provider and R2 credentials come from the `data-publish` environment secrets:
  `ONICE_API_KEY`, `NATURALSTATTRICK_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
- The publisher validates the snapshot and local slice checksums, uploads immutable slices and
  `manifest.json` under `snapshots/<snapshotId>/`, verifies the uploads, and only then flips
  `current.json`. When every slice hash matches the current snapshot it skips publishing. Failed uploads
  never move the pointer. Only the current plus two prior Published snapshots are retained.
- Rollback is available through `workflow_dispatch` (`mode: rollback`, `snapshot_id`) or locally with
  `pnpm data --rollback <snapshotId>`; both verify the target manifest, counts, and every slice checksum
  before repointing `current.json`.
- A missing or rejected provider credential publishes an explicit unavailable Provider status with a
  workflow warning; it never substitutes another provider or zero-fills values.
- `.dockerignore` excludes `public/data/`, `.env*`, `.secrets`, and key files, so local credentials and
  snapshots are never sent to the Docker build context.
- To run a local snapshot instead of R2 for development, seed `public/data/` with `pnpm data` or
  `pnpm data:fixtures` and build with `VITE_DATA_BASE_URL=/data/`.

The full Published snapshot slice catalog, manifest schema, and retention/publish rules are documented
in [League Data Pipeline](data-pipeline.md#delivered-files).

## Homelab handoff and production deployment

This repository provides the image and the contract below; the private `homelab-infra` repository
owns the origin Compose definition, Cloudflare Tunnel ingress for `datadeke.com`, DNS/TLS, edge
hardening, and backup/restore runbooks.

| Handoff item | Contract |
| --- | --- |
| Image | Built by `.github/workflows/release.yml` on successful `main` CI with `VITE_SITE_URL=https://datadeke.com`, `VITE_DATA_BASE_URL=https://data.datadeke.com`, and `BUILD_SHA=<commit>`, pushed to public-read GHCR as immutable `ghcr.io/lorenzomtz/datadeke:sha-<full-commit>`; `homelab-infra` pins that tag in its Compose file. |
| Port | Container listens on `8080` by default; production publishes port `8080` on the private origin network and only the Cloudflare Tunnel can reach it. |
| Config / env | Build-time `VITE_SITE_URL=https://datadeke.com`, `VITE_DATA_BASE_URL=https://data.datadeke.com`, and `BUILD_SHA=<commit>`; runtime `PORT=8080`. No runtime secrets or provider keys. |
| Healthcheck | Container `HEALTHCHECK` (`GET http://127.0.0.1:8080/healthz`) plus external probe at `https://datadeke.com/healthz`; expect HTTP `200`. |
| Routing | Proxy all paths to the container; hash routes need no history-mode rewrite. Preserve `/assets/*`, `/favicon.svg`, `/og-image.png`, `/site.webmanifest`, `/release.json`, and `/healthz`. Serve at origin root as built. |
| TLS / compression | TLS terminates at Cloudflare; the Cloudflare Tunnel forwards plain HTTP to the origin container on the private LAN. The container serves gzip. |
| Data refresh | Independent of images: GitHub Actions `data-publish.yml` runs `pnpm data --publish` daily and on dispatch, flipping `current.json` in R2; rollback is an R2 pointer flip. The image carries no data and serves no `/data/*`. |
| Architecture | Production builds for the homelab `linux/amd64` platform with buildx/`--platform`. |

### Production deployment

The production deployment is live at **<https://datadeke.com>** and was verified on 2026-12-27.
Internal connection details, credentials, and operational steps deliberately stay in the private
`homelab-infra` repository.

**Origin — homelab LXC CT 112 `datadeke`**

| | |
| --- | --- |
| Host | Proxmox LXC container (`CT 112`, unprivileged Debian 12) |
| Resources | 1 core, 256 MB RAM, 512 MB swap, 8 GB disk |
| Runtime | Docker Engine `29.10.2` + Compose plugin `5.8.1` |
| Compose | Single `datadeke` service — `restart: unless-stopped`, `no-new-privileges`, publishes container port `8080`, no volumes/mounts |
| Image | `ghcr.io/lorenzomtz/datadeke:sha-<full-commit>` published by the `main` release workflow for `linux/amd64`; deployment and Compose pinning live in `homelab-infra` |
| State | Stateless: no database, user data, or persistent volume; snapshot data is served from the R2 data host and is not baked into the image |
| Health | Container healthcheck healthy at `/healthz` |

Production releases are driven automatically by `.github/workflows/release.yml` after successful
`main` CI: build, smoke test, immutable GHCR push, and `datadeke-release` dispatch to `homelab-infra`.
The private `homelab-infra` repository owns deployment to CT 112, public verification, Compose pinning,
and rollback; see its `services/datadeke/README.md` runbook for details and reminders. The previous
locally built production tag is retired; manual validation uses the same production build and smoke
command:

```bash
docker buildx build --platform linux/amd64 \
  --build-arg VITE_SITE_URL=https://datadeke.com \
  --build-arg VITE_DATA_BASE_URL=https://data.datadeke.com \
  --build-arg BUILD_SHA="$(git rev-parse HEAD)" \
  -t datadeke:manual --load .
scripts/docker-smoke.sh datadeke:manual https://datadeke.com "$(git rev-parse HEAD)"
```

Emergency fallback for an already-published image uses the installed host script (see
`homelab-infra/services/datadeke/README.md#emergency-manual-fallback`); normal rollback is a
`Deploy DataDeke` `workflow_dispatch` with the prior published SHA. Do not expose port `8080` publicly;
only the Cloudflare Tunnel reaches the origin.

**Public ingress — LXC CT 113 `cloudflared` + Cloudflare edge**

| | |
| --- | --- |
| Public hostnames | `https://datadeke.com` apex; `https://www.datadeke.com` 301-redirects to the apex preserving path/query |
| Registrar / DNS | Registered at Namecheap and delegated to Cloudflare DNS; zone active with DNSSEC enabled; only proxied apex and `www` records remain (no MX, SPF TXT, CAA, or wildcard records) |
| Ingress | Homelab LXC CT 113 runs `cloudflared` `2026.12.2` as an outbound-only systemd service for a remotely managed Cloudflare Tunnel |
| Routing | Only hostname `datadeke.com` → HTTP origin port `8080`, fallback `http_status:404`; no WARP routing and no inbound router port forwards |
| Tunnel token | Stored outside this repository in the private homelab secret/backup stores; never committed to git |
| TLS | Cloudflare Universal SSL (Let's Encrypt); Always Use HTTPS; HSTS `max-age=15552000`; minimum TLS 1.2 with TLS 1.3 enabled |
| Edge security | Cloudflare Free Managed Ruleset; WAF custom rules block methods other than `GET`/`HEAD`/`OPTIONS` and common scanner paths; one per-IP rate-limiting rule on `/`, `/index.html`, `/healthz`; static response headers `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin` (origin still sends `X-Content-Type-Options: nosniff`) |
| Caching | Browser Cache TTL = Respect Existing Headers, preserving nginx `Cache-Control` for `/assets/*`, brand assets, and HTML, and R2 object `Cache-Control` on `data.datadeke.com` (immutable snapshot slices; `current.json` no-cache) |

Verified from the public internet: `https://datadeke.com/` 200 with metadata pointing at
`https://datadeke.com`; `/healthz` 200 `ok`; HTTP and `www` 301 redirects to the HTTPS apex; TLS
certificate valid 2026-12-28 → 2027-03-28; brand assets `no-cache`; hashed `/assets/*` immutable + gzip; unknown paths and `/data/*` 404; WAF-blocked methods and scanner paths 403. `https://data.datadeke.com` serves the Published snapshot pointer and slices with the configured CORS/cache headers (tracked in homelab-infra #25).

Data refreshes are independent of this image contract and run in the `data-publish` workflow against R2 (`data.datadeke.com`).

## Local smoke test and CI

[`scripts/docker-smoke.sh`](../scripts/docker-smoke.sh) checks the public container contract: configurable
`PORT`, healthcheck, non-root UID, exposed port, static-only contents, custom-domain metadata, release
metadata, MIME types, gzip, cache headers, data JSON, hash assets, fonts, and brand assets. Passing a third
argument verifies `/release.json` against the expected commit SHA. The script uses Node (matching `.nvmrc`)
to validate the release metadata; the CI Docker job sets up Node explicitly.

```bash
docker buildx build --platform linux/amd64 \
  --build-arg VITE_SITE_URL=https://datadeke.com \
  --build-arg VITE_DATA_BASE_URL=https://data.datadeke.com \
  --build-arg BUILD_SHA="$(git rev-parse HEAD)" \
  -t datadeke:smoke --load .
scripts/docker-smoke.sh datadeke:smoke https://datadeke.com "$(git rev-parse HEAD)"
```

CI runs the same Docker build and smoke test (using `https://datadeke.example` as a non-production
test origin) in addition to `pnpm check`. After CI succeeds on `main`, `release.yml` repeats the production
build/smoke with `https://datadeke.com` and the exact commit SHA before publishing to GHCR.
