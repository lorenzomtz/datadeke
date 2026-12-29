# Serve Published snapshots as immutable raw slices pinned by a current pointer

The sync could ship precomputed derived tables, but DataDeke's derived analytics and provenance rules already live in `src/lib` with contract tests, and the raw slices each view needs are small once `gameLog` and full shots are moved out of league-wide payloads (per-team shot slices peak at ~1.4 MB; all-team skater rows without `gameLog` are ~0.6 MB). A **Published snapshot** is therefore published as compact raw JSON slices at snapshot-scoped URLs; the SPA resolves a small no-cache `current.json` pointer once per session, pins that snapshot id, and fetches only the slices the current Page needs while deriving every metric client-side.

## Considered Options

- **Precompute derived leaderboards and team metrics in the sync** — rejected: duplicates derived-analytics and provenance logic between Node and TypeScript and weakens the existing shared tests.
- **Fixed `/data/...` URLs revalidated with ETag on every load** — rejected: more revalidation traffic, and rollback would overwrite files under live URLs.
- **Always coordinate SPA deploys with data publishes** — rejected: recouples data refresh to app releases.

## Consequences

- **Caching:** snapshot-scoped slices are immutable (`Cache-Control: public, max-age=31536000, immutable`); `current.json` is `no-cache` with ETag revalidation. A session stays on its pinned snapshot; a reload picks up a new one.
- **Identity and integrity:** snapshot ids are UTC timestamps; the snapshot manifest records counts and each slice's SHA-256 and byte size; the publisher and rollback path verify them, and a sync whose slice hashes match the current snapshot is a no-op. Browsers rely on TLS plus schema/shape validation rather than recomputing hashes.
- **Compatibility:** additive slice changes stay within `schemaVersion: 1`; breaking slice-contract changes publish both old and new layouts in one Published snapshot, deploy the compatible SPA, then drop the old layout and bump the schema version on the next snapshot. The SPA rejects unknown schema versions explicitly.
- **Client contract:** the data layer moves from full-provider-snapshot loaders to view-scoped loaders while page components keep consuming the existing derived-data contracts.
