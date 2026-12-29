# Publish and roll back the whole league dataset as one Published snapshot

A sync produces NHL facts, provider snapshots, provider statuses, and the default model together, and league metadata, **Capability** status, and cross-provider comparison assume one coherent sync. One **Published snapshot** — identified by one snapshot id and validated as a whole — is therefore the atomic publish and rollback unit: the current pointer moves only after the full snapshot validates, and rollback repoints it to a prior Published snapshot. Current + two prior snapshots are retained; older snapshots are pruned.

## Considered Options

- **Per-provider versioned snapshots** — rejected: league metadata, Provider status, the default model, and comparison views would mix sync times and versions across providers, and a single-provider rollback could leave the rest of the league inconsistent.

## Consequences

- Rollback reverts all league and provider data together to a prior Published snapshot.
- Rollback is exposed both as a `workflow_dispatch` mode on the data workflow and through the local CLI; both verify the target manifest's hashes and counts before flipping the current pointer.
- A provider that is intentionally unavailable is still part of a valid Published snapshot; an adapter failure fails the whole publish before the pointer moves.
