# DataDeke

**Hockey Visualizations · All 32 teams · Public models, clearly credited**

DataDeke is an independent hockey analytics workspace for exploring publicly available expected-goals
models across every NHL team, skater, and shot. It does not train or publish an expected-goals model of its
own; it normalizes and presents outputs from user-configurable public models with clear attribution.

> **Status:** Foundation. Issue [#1](https://github.com/lorenzomtz/datadeke/issues/1) establishes the DataDeke
> brand, metadata, landing page, and project scaffold. Feature work is tracked in
> [GitHub Issues](https://github.com/lorenzomtz/datadeke/issues) across six milestones.

## Principles

- **All 32 teams.** The full league is in scope — every team, player, and game. There is no tracked-team
  shortlist.
- **Public models, chosen by the user.** DataDeke is designed to work with free, non-paid public xG models
  that have clear, legitimate access paths. Each view names the active model, version, and sync date.
- **No blended black box.** Models stay separate. DataDeke does not average providers, invent missing values,
  or fit its own xG model. Missing capabilities are shown as unavailable.
- **Attribution stays separate.** Provider names, marks, and data belong to their creators. DataDeke is not
  affiliated with or endorsed by any provider, and each adapter follows that provider's published terms and
  access rules.

## Public model providers

| Provider | Focus | Planned access path |
| --- | --- | --- |
| [MoneyPuck](https://moneypuck.com/) | Gradient-boosted xG with public shot-level data | Listed public downloads; credit required; non-commercial/journalistic use; no unapproved scraping |
| [Natural Stat Trick](https://www.naturalstattrick.com/) | Public xG and advanced-stat tables | Approved free account access key on `data.naturalstattrick.com`; aggregate-only; rate-limited |
| [onice.dev](https://onice.dev/) | Independent xG, Corsi, RAPM, and advanced-stat tables | Free account API key on `onice.dev/api/v1/` (newest two seasons; 3,000 credits/month and 100/day; aggregate-only; “Data: onice.dev” link next to numbers; non-commercial); free non-commercial CSV downloads as an optional offline fallback; no paid endpoints or scraping |
| [Puck Nightly](https://pucknightly.com/) | Own logistic-regression xG with open shot-level data (unblocked shots) and team/skater/goalie/game logs | Open CC BY 4.0 datasets via hourly JSON at `pucknightly.com/api/open` or weekly CSV exports; attribution “Source: Puck Nightly (pucknightly.com)” with link; current-season open tables; no website scraping |

The planned provider set is intentionally limited to free, non-paid models with documented access paths.
Paid or subscription-gated providers are out of scope. MoneyPuck and the onice.dev free plan are limited to
non-commercial use with attribution; Natural Stat Trick requires an approved free access key; Puck Nightly’s
original analytics are CC BY 4.0 with attribution.

DataDeke is independent and is not affiliated with or endorsed by these providers. Provider names and marks
belong to their respective owners. Provider metadata, methodology/terms links, access tiers, and capability
flags live in the public model provider registry (`src/lib/providerRegistry.mjs`, typed by
`src/lib/providerRegistry.d.mts` and exposed through `src/lib/modelRegistry.ts`); see
[`docs/data-pipeline.md`](docs/data-pipeline.md) for configuration, status output, and the adapter contract.

## Getting started

Requires Node.js 20+ and pnpm 12.

```bash
pnpm install
pnpm dev       # local development server
pnpm build     # type-check and production build
pnpm preview   # preview the production build
pnpm test      # run Vitest tests
pnpm typecheck # TypeScript project build check
pnpm data      # sync, validate, and deliver the league snapshot
pnpm data --status # report enabled/configured provider status without secrets
```

The league data pipeline writes split index, team, player, and provider payloads to `public/data/`. See
[`docs/data-pipeline.md`](docs/data-pipeline.md) for configuration, cached refresh modes, NHL endpoints,
provider adapter contracts, and delivered file layout.

The current app shell provides shareable hash routes for the five pages (`#/overview`, `#/shot-lab`,
`#/players`, `#/standings`, `#/models`), desktop sidebar and mobile navigation, a shared top bar with team and
model switcher slots, and a footer. Overview is the landing page; the remaining pages are placeholders until
their feature milestones land.

## Brand and metadata

- **Name:** DataDeke
- **Tagline:** Hockey Visualizations
- **Short description:** An independent hockey analytics workspace for exploring public expected-goals models
  across all 32 NHL teams.
- **Wordmark:** `Data` (ink `#132629` or white) + `Deke` (deep teal `#006B6E` on light surfaces, mint
  `#74E5DC` on dark surfaces), set in Barlow Condensed.
- **Mark:** A deep teal tile (`#1A4447` → `#0B2022`) with a mint-teal deke route (`#46D9CB`) around a pale
  aqua possession node (`#A5E3E2`), starting at an ice-white puck and ending at a teal puck. The same artwork
  powers the app favicon and OG image.
- **Palette — Glacier:** canvas `#F1F5F4`, surface `#FFFFFF`, ink `#132629`, deep ink `#1F3D41`, slate
  `#405B60`, muted `#587176`, accent `#0B8A8C`, deep accent `#006B6E`, bright accent `#6FE3D8`, soft accent
  `#DFF3F0`, ice highlight `#C7ECE8`, brand tile `#1A4447` → `#0B2022`.
- **Character:** teal, graphite, and rink ice — crisp, editorial, and cold-weather clean. The palette is
  locked in and defined once as tokens in `src/styles/tokens.css`; there is no runtime theme switcher.

### Page title convention

Document titles follow **`{Page} · DataDeke`**. Pages are defined in the page catalog in
`src/lib/pageMeta.ts` (`Overview`, `Shot Lab`, `Players`, `Standings`, `Model Hub`); resolve page metadata
through `getPageMetadata()` so titles, the description fallback, and social metadata stay consistent when
routing is added.

### Metadata locations

- `src/lib/pageMeta.ts` — site metadata, the page catalog, `getPageMetadata()`, and
  `resolveMetadataPlaceholders()` used by the Vite HTML transform.
- `src/lib/documentMeta.ts` — runtime adapter that applies page-scoped title, description, Open Graph, and
  Twitter text.
- `index.html` — structured document markup and `%DD_*%` metadata placeholders, including theme colour,
  favicon, and web manifest links.
- `public/favicon.svg` — standalone favicon and manifest icon.
- `public/site.webmanifest` — install metadata.
- `public/og-image.png` — 1200×630 social preview image.
- `src/components/Brand.tsx` — inline `BrandMark` and `Brand` components (mark is decorative beside the visible
  wordmark; pass `label` when using the mark standalone).
- `src/content/providers.ts` — free public provider names, links, and short descriptions kept separate from
  DataDeke brand copy.
- `docs/design-system.md` — design tokens, shared primitives, state patterns, and accessibility rules.

Set `VITE_SITE_URL` (see `.env.example`) to the production origin before building; the Vite HTML transform
resolves `%DD_*%` placeholders (including `og:url`, `og:image`, and `twitter:image`) from the metadata module
and fails the build on unknown placeholders. When unset, local builds fall back to `http://localhost:5173`.

## Project structure

```text
.
├── index.html                  # document markup and %DD_*% metadata placeholders
├── public/
│   ├── favicon.svg             # DataDeke mark / favicon
│   ├── og-image.png            # social preview image
│   └── site.webmanifest        # install metadata
├── src/
│   ├── App.tsx                 # hash route state + page rendering
│   ├── main.tsx                # React entry, font imports, global styles
│   ├── components/
│   │   ├── AppShell.tsx        # sidebar, mobile nav, top bar, footer
│   │   ├── Brand.tsx           # BrandMark + Brand wordmark
│   │   └── ui/                 # shared design-system primitives
│   ├── content/providers.ts    # normalized public model metadata from the provider registry
│   ├── lib/
│   │   ├── documentMeta.ts     # runtime page-scoped metadata adapter
│   │   ├── documentMeta.test.ts
│   │   ├── modelRegistry.ts    # typed re-export of the provider registry contract
│   │   ├── pageMeta.ts         # site metadata, page catalog, build placeholder resolver
│   │   ├── pageMeta.test.ts
│   │   ├── providerFixtures.mjs/.ts/.d.mts # full, partial, aggregate-only, unconfigured fixtures
│   │   ├── providerRegistry.mjs/.d.mts     # provider metadata, validation, status, capability labels
│   │   ├── router.ts           # canonical hash route resolution
│   │   └── router.test.ts
│   ├── pages/
│   │   ├── OverviewPage.tsx    # brand, principles, and provider landing content
│   │   └── PlaceholderPage.tsx # in-progress page content for upcoming milestones
│   └── styles/
│       ├── tokens.css          # published design tokens
│       ├── ui.css              # shared primitive styles
│       └── global.css          # app shell and page layout
├── package.json
├── pnpm-workspace.yaml
├── tsconfig*.json
├── vite.config.ts
└── vitest.config.ts
```

## Roadmap

Work is organized into six milestones:

1. **M1 — Platform, Brand & League Data** — branding, app shell, design system, 32-team context, league-wide data
   sync and delivery, derived analytics plumbing, and documentation.
2. **M2 — Model Hub & Public Providers** — free public provider registry/adapters, capability gating,
   active-model persistence, Model Hub, and cross-model comparison.
3. **M3 — Overview** — team header/KPIs, trend chart, finishing leaders, shot-map preview, goaltending, and form.
4. **M4 — Shot Lab** — filters, D3 rink, xG heat map, summary metrics, period chart, top shooters, and shot log.
5. **M5 — Players** — finishing scatter, player card with mini shot map, and league-wide leaderboard.
6. **M6 — Standings & Quality** — pace map, conference tables, cut-line insights, and cross-page QA.

See the [issue tracker](https://github.com/lorenzomtz/datadeke/issues) for the full feature specs, acceptance
criteria, dependencies, and attribution requirements.

## Notes

- This repository is independent and not a gambling or projection product.
- Public play-by-play data lacks player and puck tracking, so public xG models cannot see passes, screens,
  rush type, or goalie positioning. Those limits belong in every provider's methodology summary.
- No provider credentials or access keys should ever be committed. Local environment files are ignored by
  git.
