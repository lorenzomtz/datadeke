# DataDeke

DataDeke is an independent hockey analytics workspace for exploring public expected-goals models across all 32 NHL teams.

## Language

**Page**:
A top-level view in DataDeke: Overview, Shot Lab, Players, Standings, or Model Hub.
_Avoid_: Screen, tab

**Page catalog**:
The complete set of DataDeke **pages**, each with its name, route, and optional description.
_Avoid_: Route table, page list

**Page metadata**:
The resolved document metadata for one **page**: its key, name, full title, and description. The title follows the `{Page} · DataDeke` convention, and a missing page description falls back to the **site metadata** description.
_Avoid_: Page tags, meta config

**Route**:
The canonical hash path that identifies a **page**, in the form `#/{path}`. Unknown routes resolve to Overview and normalize to its canonical **route**.
_Avoid_: URL, screen path

**Site metadata**:
Site-wide facts used in document metadata and product identity, including the site name, tagline, default description, and social image defaults.
_Avoid_: Brand metadata, meta object

**Public model provider**:
A free, public expected-goals model that DataDeke consumes and credits (MoneyPuck, Natural Stat Trick, onice.dev, or Puck Nightly) through a normalized `XgProvider` contract.
_Avoid_: Data source, vendor, xG engine

**Provider registry**:
The validated catalogue of public model providers, their access tiers, capabilities, coverage, methodology, terms, attribution, and sync methods, plus the configured default model.
_Avoid_: Provider list, adapter table

**Provider status**:
The resolved configuration state of one public model provider: `enabled` (ready public download), `configured` (ready key-based provider), `unconfigured` (enabled but missing credentials), or `disabled` (not enabled locally).
_Avoid_: Provider state, health check

**Derived analytic**:
A comparison metric computed only with transparent arithmetic over the active provider's published outputs, labeled `derived`, such as xG share or goals minus xG. DataDeke never fits, trains, tunes, calibrates, or blends an xG model.
_Avoid_: House model, blended rating

**Provenance**:
The label on every analytics output: `provider` (published by the provider), `derived` (DataDeke arithmetic), or `unavailable` (missing Capability or field, returned as null with a reason).
_Avoid_: Source tag, data origin

**Capability**:
A boolean flag on a public model provider describing published record coverage: `shotLevel`, `team`, `skater`, `goalie`, `gameLog`, `situation`, or `periodSplits`.
_Avoid_: Feature, support flag

**Provider snapshot**:
One **Public model provider**'s normalized, provider-isolated expected-goals records for one season: teams, games, skaters, goalies, and shots.
_Avoid_: Provider file, provider data, provider export

**Published snapshot**:
One validated, versioned delivery of the complete league dataset — NHL facts and every **Provider snapshot** — identified by a snapshot id.
_Avoid_: Snapshot, data snapshot, dataset version
