# Docker Deployment

DataDeke is a client-side React SPA with no application server or database at runtime. The repository
owns the production image and its runtime contract. The homelab service, reverse proxy/ingress, DNS/TLS,
and custom-domain routing live in the separate `homelab-infra` repository.

## Image

[`Dockerfile`](../Dockerfile) is a two-stage build:

- **Build stage:** `node:22.22.2-bookworm-slim` installs `pnpm@12.18.0`, runs
  `pnpm install --frozen-lockfile`, and runs `pnpm build` (`tsc -b && vite build`). `VITE_SITE_URL` is a
  build argument (default `http://localhost:5173`) that resolves the `%DD_*%` Open Graph, Twitter, and
  document metadata placeholders in `index.html`.
- **Runtime stage:** `nginxinc/nginx-unprivileged:1.27-alpine` serves the built `dist/` output as the
  non-root `nginx` user (UID 101). Only the static build and
  [`docker/default.conf.template`](../docker/default.conf.template) are copied into the runtime stage.

[`.dockerignore`](../.dockerignore) keeps `.git`, dependencies, caches, build output, docs, data-sync
scripts, tests, `.env*`, `.secrets`, and `*.key`/`*.pem` files out of the image build context. Source and
tooling exist only in the intermediate build stage; the final image contains the static build, nginx
configuration, and the base image's static runtime files.

The image is dominated by the baked `public/data/` snapshot (about 260 MB at the time of writing).

### Build

```bash
docker build \
  --build-arg VITE_SITE_URL=https://datadeke.example \
  -t datadeke:latest .
```

- Replace `https://datadeke.example` with the production custom-domain origin. The value must include the
  scheme and must not include a trailing path.
- `VITE_SITE_URL` is baked into `index.html` at build time. Changing it requires rebuilding the image;
  passing it at `docker run` has no effect.
- Pinned Node.js `22.22.2` and pnpm `12.18.0` versions plus `pnpm-lock.yaml` make the build repeatable from
  the existing lockfile. Base images use version tags (`node:22.22.2-bookworm-slim`,
  `nginxinc/nginx-unprivileged:1.27-alpine`) rather than digest pins. Base images support both
  `linux/amd64` and `linux/arm64`; use `--platform` or buildx when targeting a specific homelab
  architecture.
- No manual steps or local files are required; the existing lockfile and committed `public/data/` snapshot
  are used.

### Run

```bash
docker run --rm \
  --name datadeke \
  -p 8080:8080 \
  datadeke:latest
```

Open `http://localhost:8080/`; the default hash route normalizes to `#/overview`.

## Configuration

| Name | Kind | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_SITE_URL` | build argument | `http://localhost:5173` | Public origin for absolute Open Graph/Twitter and metadata URLs. Use the custom-domain origin in production. |
| `PORT` | runtime environment variable | `8080` | Port nginx listens on inside the container. The container runs as non-root, so use a port above 1024 unless the runtime grants `CAP_NET_BIND_SERVICE`. |

`EXPOSE 8080` is declared for the default port. To publish on a different container port, set `PORT` and
publish the matching port:

```bash
docker run --rm \
  -e PORT=9090 \
  -p 9090:9090 \
  datadeke:latest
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
- `/data/*` — the delivered split-JSON league snapshot (`manifest.json`, `league.json`, teams, players,
  providers).
- `/favicon.svg`, `/og-image.png`, `/site.webmanifest` — brand and install assets.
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
| `/`, `/index.html`, `/design-system.html`, `/site.webmanifest`, `/favicon.svg`, `/og-image.png` | `no-cache` | Revalidated with ETag/Last-Modified so rebuilt deploys do not serve stale metadata. |
| `/data/*` | `no-cache` | Revalidated with ETag/Last-Modified so a new snapshot is not served stale. |
| `/healthz` | `no-store` | Not cached; access logging disabled. |

- nginx gzip compression is enabled for JavaScript, CSS, JSON, web manifest, SVG, and plain text responses
  (`gzip_vary on`, `gzip_proxied any`, level 5, minimum 256 bytes). Pre-compressed fonts and images are
  served as-is.
- Brotli is not part of the stock nginx build; if required, terminate Brotli at the homelab reverse proxy
  in front of the container.
- MIME types are explicit for the contract: `application/json` for `.json`, `application/manifest+json`
  for `.webmanifest`, `image/svg+xml` for `.svg`, `image/png` for `.png`, plus the image's standard
  JavaScript, CSS, HTML, and WOFF/WOFF2 mappings.

## Data refresh

The runtime image bakes the committed `public/data/` snapshot from the build context. Image builds do
**not** run `pnpm data`.

- `pnpm data` requires network access and may read optional provider keys (`NATURALSTATTRICK_KEY`,
  `ONICE_API_KEY`, or key files). Run it in a workspace or scheduled job outside the image build, then
  rebuild and redeploy the image with the refreshed `public/data/` snapshot.
- `.dockerignore` excludes `.env*`, `.secrets`, and key files, so local credentials are never sent to the
  Docker build context and cannot be baked into the image.
- For an out-of-band refresh without rebuilding, a read-only bind mount can replace the baked snapshot at
  `/usr/share/nginx/html/data`:

  ```bash
  docker run --rm \
    -p 8080:8080 \
    -v /srv/datadeke/data:/usr/share/nginx/html/data:ro \
    datadeke:latest
  ```

  The mounted directory must use the same delivered snapshot layout and be readable (directories
  traversable) by UID 101. The baked snapshot remains the canonical default.

## Handoff to `homelab-infra`

This repository provides the image and the contract below; `homelab-infra` owns the compose/service
definition, reverse proxy/ingress for the custom domain, DNS, and TLS.

| Handoff item | Contract |
| --- | --- |
| Image | Build from this repository's `Dockerfile` with `VITE_SITE_URL=https://<custom-domain>`, tagged for the homelab (for example `datadeke:<git-sha>` or a registry-published `<registry>/datadeke:<tag>`). Registry publishing is not automated in this repository yet. |
| Port | Container listens on `8080` by default; override with `PORT` (for example `8080` internally and publish only to the reverse proxy). |
| Config / env | Build-time `VITE_SITE_URL=https://<custom-domain>` only; runtime `PORT` optional. No runtime secrets or provider keys. |
| Healthcheck | Container `HEALTHCHECK` or external HTTP probe `GET /healthz` on the configured port; expect HTTP `200`. |
| Routing | Proxy all paths to the container; hash routes need no history-mode rewrite. Preserve `/assets/*`, `/data/*`, `/favicon.svg`, `/og-image.png`, `/site.webmanifest`, and `/healthz`. Serve at origin root as built; subpath hosting would require a separate Vite base-path build argument and proxy rewrite. |
| TLS / compression | Terminate TLS at the reverse proxy; optional Brotli can be enabled there. The container already serves gzip. |
| Data refresh | Snapshot is baked at build time; `pnpm data` runs outside image builds with network and optional provider keys, followed by an image rebuild/redeploy. Optional read-only mount at `/usr/share/nginx/html/data` supports separate refresh. |
| Architecture | Multi-arch base images; build for the homelab platform (`linux/amd64` or `linux/arm64`) with buildx/`--platform`. |

Reverse-proxy service definitions, custom-domain routing, DNS/TLS, and the homelab Notion page remain
follow-ups in `homelab-infra`. Publishing the image to a registry (for example GHCR) and scheduled data
refreshes are also follow-ups outside this image contract.

## Local smoke test and CI

[`scripts/docker-smoke.sh`](../scripts/docker-smoke.sh) checks the public container contract: configurable
`PORT`, healthcheck, non-root UID, exposed port, static-only contents, custom-domain metadata, MIME types,
gzip, cache headers, data JSON, hash assets, fonts, and brand assets.

```bash
docker build \
  --build-arg VITE_SITE_URL=https://datadeke.example \
  -t datadeke:smoke .
scripts/docker-smoke.sh datadeke:smoke https://datadeke.example
```

CI runs the same Docker build and smoke test in addition to `pnpm check`.
