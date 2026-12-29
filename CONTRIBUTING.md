# Contributing to DataDeke

Thanks for helping build DataDeke. The project is an independent hockey analytics workspace for exploring free, public expected-goals models across all 32 NHL teams. DataDeke consumes public models; it does not train, fit, tune, calibrate, or blend an xG model of its own.

Read [Getting Started](docs/getting-started.md), [Provider Setup](docs/providers.md), [Architecture](docs/architecture.md), and [GLOSSARY.md](GLOSSARY.md) before making changes.

## Development workflow

1. **Find or open an issue.** Work is tracked in [GitHub Issues](https://github.com/lorenzomtz/datadeke/issues). Issues use the triage labels documented in `docs/agents/triage-labels.md`.
2. **Create a focused branch.** Keep each branch scoped to one issue or coherent change.
3. **Implement with tests.** Add or update behavior tests at public seams and use the provider fixtures for full, partial, aggregate-only, and unconfigured cases.
4. **Run checks locally:**

   ```bash
   pnpm browser:install # once per machine
   pnpm check
   ```

   `pnpm check` runs tests, typecheck, production build, and Playwright browser smoke checks together; CI runs the same command on pull requests and pushes to `main` after installing Chromium with system dependencies. You can run the browser checks alone with `pnpm test:browser` after `pnpm browser:install`. You can optionally install the pre-commit hook with `pnpm hooks:install` (bypass a work-in-progress commit with `git commit --no-verify`).

   For data or provider changes, also run `pnpm data --status` and, when network access and local credentials allow, `pnpm data`; `pnpm data:fixtures` writes the deterministic fixture snapshot offline for tests and local development.
5. **Commit your work** with a clear message.
6. **Open a pull request** using the repository template (`.github/pull_request_template.md`): include `Closes #<issue-number>`, a concise Summary visual, Evidence with before/after command or test output, and Merge Danger (Door and Blast Radius).

When a PR is merged, the `issue-resolution` workflow comments on linked issues to explain their resolution; no manual bookkeeping comment is required.

Merges to `main` that pass CI also trigger the cross-repo production release: `release.yml` publishes an immutable public GHCR image and dispatches deployment to `homelab-infra`, which deploys CT 112, verifies public health and `/release.json`, and commits the Compose pin. Maintainers: keep the `HOMELAB_INFRA_DISPATCH_TOKEN` secret rotated and the GHCR package public-read; see [Docker Deployment](docs/deployment.md#release-images-and-ghcr) for setup, troubleshooting, and reminders.

## Coding standards

- **TypeScript and React:** Strict TypeScript is enabled. Keep Page code on normalized contracts (`src/types/data.ts`, `src/lib/modelRegistry.ts`) rather than provider-specific raw fields.
- **Domain language:** Use the terms in [GLOSSARY.md](GLOSSARY.md): **Page**, **Route**, **Public model provider**, **Provider registry**, **Provider status**, and **Capability**. Use “Page” instead of “screen” or “tab”, and “Route” for the canonical hash path.
- **Design system:** Reuse tokens and primitives from `src/styles/` and `src/components/ui/`; do not re-implement buttons, cards, tables, badges, or state panels per Page. Follow [Design System](docs/design-system.md) and accessibility rules.
- **Metadata:** Page titles follow `{Page} · DataDeke`; resolve Page metadata through `getPageMetadata()` and keep `index.html` placeholders in sync with `src/lib/pageMeta.ts`.
- **No model fitting or blending:** Do not add xG fitting, training, tuning, calibration, cross-provider averaging, or inferred values for missing fields. Missing Capabilities or fields stay unavailable with a reason.
- **All 32 teams:** The full league is always in scope; every NHL club is first-class. Never restrict a data view to a team subset or mock a team list.
- **Secrets:** Never commit credentials, access keys, `.env.local`, `.env.*` files, `.secrets/`, or provider exports. `.env.example` contains placeholders only. Never use `VITE_*` for secrets.
- **Tests:** Vitest covers app behavior in `src/**/*.test.{ts,tsx}`, pipeline scripts in `scripts/**/*.test.mjs`, and workflow scripts in `.github/scripts/**/*.test.mjs`. Playwright browser smoke checks live in `e2e/` and target the app, the league-wide team switcher, and the `design-system.html` preview at 390 px, 768 px, 1024 px, 1280 px, and 1440 px. Keep tests at public interfaces and use independent expected values.
- **Checks and review rules:** Run `pnpm check` before opening a PR; see [CODING_STANDARDS.md](CODING_STANDARDS.md) for review-only judgement calls.

## Adding a provider adapter

DataDeke’s provider set is intentionally limited to free, non-paid Public model providers with documented, legitimate access paths. Paid or subscription-gated providers, scraping human-facing pages, bypassing rate limits, or mirroring restricted files are out of scope.

### 1. Confirm provider metadata in the registry

Provider metadata lives in `src/lib/providerRegistry.mjs` with declarations in `src/lib/providerRegistry.d.mts` and a typed re-export in `src/lib/modelRegistry.ts`. Each `XgProvider` definition must include:

- `id`, `displayName`, `modelVersion`
- `accessTier`: `public-download` or `key-required`
- `methodology`: plain-language `summary` and `url`
- `attribution`: exact `label`, provider `url`, and `termsUrl`
- `capabilities`: boolean flags for `shotLevel`, `team`, `skater`, `goalie`, `gameLog`, `situation`, and `periodSplits`
- `coverage`: `teams`, `seasons`, and a `summary`
- `syncMethods`: non-empty method names
- `credentials`: `envVar`, `fileEnvVar`, and `setupUrl` for key-required providers; `null` for public downloads
- `sync(config)`: the adapter method

The registry validates duplicate/unsupported IDs, missing capability flags, invalid attribution/terms links, methodology, coverage, sync methods, and required credential metadata. `CAPABILITY_LABELS` and `getEnabledCapabilities()` provide UI labels; do not hard-code Capability labels in Pages.

If a new provider is added, update the strict `ProviderId` union in `src/lib/providerRegistry.d.mts`, runtime `PROVIDER_IDS`, provider fixtures in `src/lib/providerFixtures.mjs`, provider setup docs, attribution text, and any badge tokens needed in `src/styles/tokens.css`.

### 2. Add the adapter module

Adapters live at `scripts/data/adapters/{providerId}.mjs` and are loaded by `scripts/data/providers.mjs`. Export the typed contract:

```js
// scripts/data/adapters/{providerId}.mjs
export async function sync(config) {
  // config: providerId, season, cacheDir, refreshMode, env,
  // concurrency, rateLimitPerMinute, credentialPath, fetchImpl, logger, now
  if (!config.env.PROVIDER_KEY) {
    return {
      status: 'unavailable',
      reason: 'PROVIDER_KEY is not configured.',
    };
  }

  // Fetch and parse only documented provider endpoints, then normalize. A capability
  // marked true must have at least one matching record; false requires an empty array.
  const normalizedTeams = teams.map(normalizeTeam);
  const normalizedGames = games.map(normalizeGame);
  const normalizedSkaters = skaters.map(normalizeSkater);
  const normalizedGoalies = goalies.map(normalizeGoalie);

  return {
    modelVersion: 'provider-model-version',
    capabilities: {
      shotLevel: false,
      team: true,
      skater: true,
      goalie: true,
      gameLog: true,
      situation: true,
      periodSplits: false,
    },
    teams: normalizedTeams,
    games: normalizedGames,
    skaters: normalizedSkaters,
    goalies: normalizedGoalies,
    shots: [],
  };
}
```

The legacy `fetchSnapshot(context)` export shape is also accepted, where context contains the same ProviderConfig fields plus `config`.

Adapter requirements:

- Return only documented provider outputs normalized to the canonical snapshot shape: required non-empty `modelVersion` and `capabilities` (with at least one enabled capability for an available provider), optional `syncedAt` / `attribution`, and record arrays `teams`, `games`, `skaters`, `goalies`, `shots`.
- Capability flags must match the records you return. The five record-backed flags are `team` → `teams`, `gameLog` → `games`, `skater` → `skaters`, `goalie` → `goalies`, and `shotLevel` → `shots`; a record-backed flag marked `true` requires at least one record, and `false` requires an empty array. `situation` and `periodSplits` declare split support without dedicated arrays in this schema.
- Return `{ status: 'unavailable', reason }` with actionable guidance for missing/invalid credentials, rate limits, plan restrictions, or intentionally unavailable provider data. Throw a clear error for missing or corrupt downloads, schema/column drift, or partial-season files so the sync fails without delivering a partial snapshot. Never scrape, bypass limits, or substitute another provider’s values.
- Do not invent xG for blocked attempts or missing fields. Preserve provider-published values and metadata; the pipeline stamps `providerId`, `modelVersion`, `syncedAt`, and `attribution` onto every record and rejects mismatches.
- Read credentials from `config.env` or `config.credentialPath`; never log them, write them to cache, or expose them to client output.
- Respect provider caching, concurrency, and rate-limit limits. Use `createCache` from `scripts/data/cache.mjs` (`fetchJson`, `fetchText`, `fetchBuffer`) with the configured `cacheDir`/`refreshMode`, and respect `concurrency` and `rateLimitPerMinute` rather than unbounded parallel requests.
- Never fit, train, tune, or blend a model. Only map and normalize the provider’s published values.

### 3. Provider references

Use each provider’s official documentation and terms when implementing an adapter:

- **MoneyPuck:** [Download Data](https://moneypuck.com/data.htm), [About & How It Works](https://moneypuck.com/about.htm)
- **Natural Stat Trick:** [Bot & Scraping Policy](https://www.naturalstattrick.com/scraping.php), [Glossary](https://www.naturalstattrick.com/glossary.php?lines=), [Home](https://www.naturalstattrick.com/)
- **onice.dev:** [API documentation](https://onice.dev/docs/api/), [API plans and limits](https://onice.dev/developers/plans/), [Data downloads](https://onice.dev/data/), [Attribution](https://onice.dev/developers/attribution/), [Terms & Conditions](https://onice.dev/terms/)
- **Puck Nightly:** [Data license (CC BY 4.0)](https://pucknightly.com/data-license), [Methodology](https://pucknightly.com/methodology/), [Open JSON](https://pucknightly.com/api/open), [Terms of use](https://pucknightly.com/terms/)

### 4. Test and document the adapter

- Add unit tests for normalization, missing credentials, schema drift, rate-limit/plan errors, and provider-specific attribution.
- Use `createNhlFixture`, `createFixtureProviderSnapshot`, and the provider fixtures (`full`, `partial`, `aggregate-only`, `unconfigured`) to validate capability/record consistency and status behavior.
- Verify `pnpm data --status` distinguishes enabled/configured/unconfigured/disabled providers and never prints a test secret.
- Update [Provider Setup](docs/providers.md) with access tier, local configuration, attribution, terms/restrictions, and coverage; update [League Data Pipeline](docs/data-pipeline.md) if the adapter contract or validation rules change.
- Document setup steps for users without committing real keys or private provider exports.

## Reporting data issues

Open a GitHub issue with the provider ID, `modelVersion`, `syncedAt`, `snapshotDate`, `season`, affected canonical entity (team, game, player, or shot), and observed versus expected behavior. State whether a value is provider-published or DataDeke-derived. Do not include credentials or restricted provider files; if a provider changes its schema or access policy, include the public source/date so the adapter can be updated or disabled with clear guidance.

## Attribution requirements

Provider outputs remain attributed to their creators. Keep these exact credit labels visible on every Page that displays the associated provider-derived values; one visible page-level credit next to the Page’s analytics content is sufficient (individual cards should not repeat it):

| Provider | Required credit |
| --- | --- |
| MoneyPuck | `xG data: MoneyPuck.com` with link to <https://moneypuck.com/> |
| Natural Stat Trick | `Natural Stat Trick (naturalstattrick.com)` with link to <https://www.naturalstattrick.com/> |
| onice.dev | `Data: onice.dev` with link to <https://onice.dev/> |
| Puck Nightly | `Source: Puck Nightly (pucknightly.com)` with link to <https://pucknightly.com/> |

Always show the active model version and sync date alongside that visible credit. DataDeke is not affiliated with or endorsed by any provider; provider names and marks belong to their respective owners.
