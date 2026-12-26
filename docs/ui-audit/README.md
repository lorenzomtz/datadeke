# UI slop audit

All screenshots use identical fixture data (`team=ANA`, `model=moneypuck`). Viewports: 1440×900, 1280×800, 1024×768, 768×900, 390×844.

## Page-by-page audit

- **Shared shell** — breadcrumb duplicated sidebar state; snapshot/model/team context repeated in topbar, context bar and page headers; sidebar used zero-padded numbering, duplicate snapshot status and a footer slogan. Consolidated to one topbar, one sidebar snapshot summary, single page-level attribution and a compact footer.
- **Overview** — oversized marketing hero/brand plate, principles cards and provider catalogue sat below the team dashboard; KPI cards repeated provenance credits and `derived` badges; section heading scale competed with the team name. Removed off-task marketing sections, moved provenance to one visible note per analytics group, simplified card and heading hierarchy.
- **Shot Lab** — generic page lead, filter narration and duplicated visible summary; reset sat alone below controls. Compact page title, filter actions aligned with attempts count, visible selection summary made screen-reader-only live status; removed duplicate copy.
- **Model Hub** — generic page lead, marketing-style active-model heading, duplicated fieldset legend, always-expanded policy cards, badge-heavy provider/capability cards and nested cards in disclosures. Simplified headings, moved policy to shared disclosure, made capability presentation consistent, removed nested cards/badges, restored comparison shortcut.
- **Players / Standings** — huge placeholder headings, repeated generic site description and engineering milestone copy. Compact page headers with page-specific descriptions and concise states.

## Prioritised issues addressed

1. Repeated page/shell chrome and provenance; display each fact once per page.
2. Off-task marketing content on Overview.
3. Tiny uppercase/mono labels, oversized headings and excessive shadows/radii/gradients.
4. Badge noise for default/metadata states.
5. Duplicate disclosure implementations and missing interaction states.
6. Stale docs and design-system preview layout after CSS cleanup.
7. Responsive coverage limited to 390/1024/1440.

## Removed elements

- Shell: `TeamContextBar`, `ModelAttributionChip`, breadcrumb, topbar snapshot chip, sidebar numbering and slogan.
- Overview: hero/brand plate, principles and provider catalogue, per-card credit footers, repeated `derived` pills, duplicate snapshot chip/eyebrow.
- Copy: filter narration, duplicate summary, placeholder milestone copy, credential disclaimers, `Provider-reported`/`Default` badges, artificial contrast slogans.
- Styles/tokens: hero/brand-plate/principles/context-bar CSS, page-local `<details>` summary styles, left-border accents, hover transforms, ambient gradients, unused `--dd-highlight`, `--dd-shadow-plate`, plate/footer glow tokens, `--dd-tracking-label`, `--dd-space-9`.

## Before → after copy examples

| Before | After |
| --- | --- |
| `SHOT LAB WORKSPACE` + generic site description | `Shot Lab` |
| `SHOT-LEVEL FILTERS` + “Filter active-model shot attempts…” | `Anaheim Ducks · For` with attempts count and Reset |
| `Choose one public model at a time` + fieldset legend `Active model` | `Active model` |
| `A model consumer, not a model author` | `How DataDeke uses public models` |
| “Differences are descriptive, not ‘correct vs. wrong’.” | “Differences are descriptive and reflect each model’s methodology.” |
| “The application shell is ready; this page’s analysis tools arrive in its milestone.” | Removed; compact `In progress` state |
| Per-KPI “Derived from xG data…” ×4 + `DERIVED` pill | One provenance note: “Derived from active-model xG and official goals.” |

## Components simplified / reused

- Added shared `Disclosure` primitive (hover/active/focus-visible/open states) and reused it in Provider card validation/setup, Model Hub policy, Shot Map methodology, and Trend chart game log.
- Added shared `.dd-card-grid` / `.dd-action-row` layout helpers and refactored the design-system preview onto them and `.page-scaffold`.
- Extended `ProvenanceBadge` with a text variant; added `MetricValue` `showProvenance` opt-out; unified provenance notes via `.dd-provenance-note`.
- Shared tokens updated for compact type/radius scale; docs, tests and preview aligned.

## Responsive verification

- Playwright viewport matrix: 390, 768, 1024, 1280, 1440 px.
- No horizontal overflow, clipping or console errors; KPI grid reflows 4→2→1; Shot Lab controls stack; mobile nav fits all five page links.

## Functional regression results

- `pnpm test`: 54 files / 437 tests passed.
- `pnpm typecheck`: passed.
- `pnpm build`: passed.
- `pnpm test:browser`: 93 Playwright tests passed across five viewports.

## Obsolete code removed

Removed `TeamContextBar`, `ModelAttributionChip`, unused hero/brand/context-bar/summary/credit CSS, unused tokens and page-local disclosure state styles; updated architecture/README/contributing/design-system docs.

## Remaining manual design decisions

- Model Hub remains long (provider cards + capability matrix + 32-team comparison table + formula reference); pagination/splitting would be a navigation/URL change.
- Provider setup commands/env names remain in setup disclosures; decide whether to move setup to docs for non-technical audiences.
- Mobile topbar wraps team/model controls into two rows; a combined compact control would be a larger interaction change.
- Some compact metadata still uses dot separators (e.g. tooltips, player meta); converting all to layout spacing would require broader copy/test churn.

## Screenshots

| Page | Viewport | Before | After |
| --- | --- | --- | --- |
| Overview | 1440 | [before](before/overview-1440.png) | [after](after/overview-1440.png) |
| Overview | 1280 | [before](before/overview-1280.png) | [after](after/overview-1280.png) |
| Overview | 1024 | [before](before/overview-1024.png) | [after](after/overview-1024.png) |
| Overview | 768 | [before](before/overview-768.png) | [after](after/overview-768.png) |
| Overview | 390 | [before](before/overview-390.png) | [after](after/overview-390.png) |
| Shot Lab | 1440 | [before](before/shot-lab-1440.png) | [after](after/shot-lab-1440.png) |
| Shot Lab | 1280 | [before](before/shot-lab-1280.png) | [after](after/shot-lab-1280.png) |
| Shot Lab | 1024 | [before](before/shot-lab-1024.png) | [after](after/shot-lab-1024.png) |
| Shot Lab | 768 | [before](before/shot-lab-768.png) | [after](after/shot-lab-768.png) |
| Shot Lab | 390 | [before](before/shot-lab-390.png) | [after](after/shot-lab-390.png) |
| Model Hub | 1440 | [before](before/model-hub-1440.png) | [after](after/model-hub-1440.png) |
| Model Hub | 1280 | [before](before/model-hub-1280.png) | [after](after/model-hub-1280.png) |
| Model Hub | 1024 | [before](before/model-hub-1024.png) | [after](after/model-hub-1024.png) |
| Model Hub | 768 | [before](before/model-hub-768.png) | [after](after/model-hub-768.png) |
| Model Hub | 390 | [before](before/model-hub-390.png) | [after](after/model-hub-390.png) |
| Players | 1440 | [before](before/players-1440.png) | [after](after/players-1440.png) |
| Players | 1280 | [before](before/players-1280.png) | [after](after/players-1280.png) |
| Players | 1024 | [before](before/players-1024.png) | [after](after/players-1024.png) |
| Players | 768 | [before](before/players-768.png) | [after](after/players-768.png) |
| Players | 390 | [before](before/players-390.png) | [after](after/players-390.png) |
| Standings | 1440 | [before](before/standings-1440.png) | [after](after/standings-1440.png) |
| Standings | 1280 | [before](before/standings-1280.png) | [after](after/standings-1280.png) |
| Standings | 1024 | [before](before/standings-1024.png) | [after](after/standings-1024.png) |
| Standings | 768 | [before](before/standings-768.png) | [after](after/standings-768.png) |
| Standings | 390 | [before](before/standings-390.png) | [after](after/standings-390.png) |
