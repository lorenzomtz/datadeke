# Store Published snapshots as immutable slices in Cloudflare R2

DataDeke tracked ~260 MB of generated JSON in git and baked it into the production image, so every sync produced a 972-file, multi-megabyte commit and every refresh required an image rebuild and redeploy. A **Published snapshot** is now written to Cloudflare R2 as immutable, view-sized JSON slices under a snapshot id, with a small mutable current pointer; the SPA fetches only the slices a view needs, and the Docker image carries no snapshot data.

## Considered Options

- **Cloudflare D1 (SQLite) + Worker API** — rejected: adds a Worker, schema, migrations, and a query API for read patterns that are entity/slice lookups, while loading ~60k+ shot rows per provider into D1 on each sync works against row-write quotas.
- **Homelab SQLite/Postgres + API service** — rejected: adds a stateful service and backup/restore work to a 256 MB container on an 8 GB host that is already overcommitted in RAM.
- **Hosted Turso or Supabase** — rejected: adds a new vendor and a server-side proxy because the browser cannot hold database credentials; Supabase's 500 MB free database cannot hold one 260 MB snapshot plus rollback copies.
- **Static slices on a homelab volume** — rejected: keeps runtime data serving coupled to the homelab and requires building atomic publish, versioning, and cache semantics that R2 provides directly.

## Consequences and rationale

- **Auth:** the scheduled publish workflow reads provider credentials and a bucket-scoped R2 API token from GitHub Actions secrets; readers use anonymous GET through `data.datadeke.com` with CORS restricted to the site origin; no credentials reach the client.
- **Cost:** current + two prior snapshots (~780 MB) fit well inside R2's free 10 GB tier; egress is free.
- **Hosting:** data is served from an R2 custom domain (`data.datadeke.com`) inside the existing Cloudflare zone; the homelab tunnel, origin container, and capacity are untouched.
- **Local development:** slices stay plain JSON on the existing normalized schema, so a local output directory or fixture seed can serve the same client contract without production credentials.
- **CI:** unit tests and slice-contract checks run against fixtures with no credentials; the scheduled data workflow runs the real sync with provider credentials and publishes only after full validation passes.
- **Refresh:** a scheduled GitHub Actions workflow runs the sync daily at 07:00 UTC (11 PM PST / midnight PDT) and on `workflow_dispatch` from `main`, in a serialized concurrency group, using provider and R2 credentials stored in a `data-publish` environment; no image rebuild or redeploy is involved, and app releases no longer carry data.
- **Cutover:** publish the first snapshot to R2, deploy the SPA reading `data.datadeke.com` while the old baked data is still present, verify, then remove baked data and untrack `public/data`.
