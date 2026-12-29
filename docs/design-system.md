# DataDeke Design System

The design system lives in two shared modules:

- `src/styles/tokens.css` — published design tokens for the Glacier palette, typography, spacing, radii, shadows, motion, chart series, provider badges, and state colours.
- `src/components/ui/` — reusable React primitives with styles in `src/styles/ui.css`.

Use these primitives instead of re-implementing page-specific controls, cards, badges, tables, or state panels. Overview, Shot Lab, Players, Standings, Model Hub, and AppShell already reuse them.

## Tokens

Glacier is the locked DataDeke UI and brand palette. Do not introduce alternate brand or UI colours; the documented data-mark exceptions are the dedicated sequential `--dd-heat-*` ramp for shot-density heatmaps (yellow → orange → red), the `--dd-perspective-for` / `--dd-perspective-against` accents (orange For / blue Against) for perspective-aware Shot Lab chart bars, pips, legends, and list bars, and the `--dd-position-forward` / `--dd-position-defense` accents (orange Fwd / blue Def) for the Players finishing scatter. These data-mark accents must not be used for UI chrome or brand elements. The Standings conference accents (`--dd-conference-east` orange / `--dd-conference-west` blue) are data-mark accents for pace-map bubbles and legends (paired with circles for East and diamonds for West so colour is never the only cue), and the Players Player card hero may additionally use canonical NHL team identity colours (`team.colors.primary`/`secondary` from the league snapshot) for its decorative gradient and watermark; those values are data-driven identity accents only and are never used for controls, status, or other Page chrome.

| Group | Tokens | Notes |
| --- | --- | --- |
| Colour | `--dd-ink`, `--dd-ink-2`, `--dd-slate`, `--dd-muted`, `--dd-bg`, `--dd-surface`, `--dd-surface-muted`, `--dd-line`, `--dd-accent*` | Glacier palette and derived surfaces. |
| Typography | `--dd-font-display`, `--dd-font-sans`, `--dd-font-mono`, `--dd-text-xs`…`--dd-text-xl` | Local Fontsource fonts: Barlow Condensed, DM Sans, JetBrains Mono. |
| Spacing | `--dd-space-1`…`--dd-space-10` | 4 px-based spacing scale. |
| Radii | `--dd-radius-xs`, `--dd-radius-sm`, `--dd-radius-md`, `--dd-radius-lg`, `--dd-radius-card`, `--dd-radius-pill` | Shared corner language. |
| Elevation | `--dd-shadow-card`, `--dd-shadow-popover` | Surface elevation. |
| Focus | `--dd-focus-ring` | Shared visible focus outline token. |
| Motion | `--dd-duration-fast`, `--dd-duration-base`, `--dd-ease-standard` | Paired with `prefers-reduced-motion`. |
| Chart series | `--dd-chart-1`…`--dd-chart-6`, `--dd-chart-grid` | Each series mark meets 3:1 non-text contrast against canvas and surface. |
| Perspective accents | `--dd-perspective-for`, `--dd-perspective-against` | Orange For and blue Against accents for perspective-aware chart bars, pips, and legends; paired with text/direct labels and 3:1 non-text contrast. |
| Position accents | `--dd-position-forward`, `--dd-position-defense` | Orange Fwd and blue Def data-mark accents for the Players finishing scatter; paired with direct labels and 3:1 non-text contrast. |
| Conference accents | `--dd-conference-east`, `--dd-conference-west` | Orange East (circle) and blue West (diamond) data-mark accents for the Standings pace map and legend; paired with shapes, direct labels, and 3:1 non-text contrast. |
| Heatmap | `--dd-heat-low`, `--dd-heat-mid`, `--dd-heat-high` | Conventional yellow → orange → red sequential shot-density ramp; paired with bin opacity scaling, `--dd-slate` cell outlines that preserve 3:1 mark contrast, legend labels, and tooltips. |
| Provider badges | `--dd-provider-<id>-bg`, `--dd-provider-<id>-fg` | `moneypuck`, `naturalstattrick`, `onice`, `pucknightly`. |
| State colours | `--dd-success-*`, `--dd-warning-*`, `--dd-danger-*`, `--dd-info-*`, `--dd-unavailable-*` | Each foreground/background pair meets WCAG AA text contrast. |

The locked Glacier type scale is compact (`--dd-text-xs`: 11 px, `--dd-text-sm`: 13 px, `--dd-text-base`: 16 px, `--dd-text-lg`: 18 px, `--dd-text-xl`: clamp(26 px, 3.4 vw, 36 px)) and the radius scale tightens cards to 16 px. `src/styles/tokens.test.ts` checks required token groups, these compact type/radius values, distinct warm heatmap tokens, WCAG AA text contrast, and WCAG non-text contrast for chart series.

Glacier is a locked low-hue UI palette. The dedicated `--dd-heat-*` tokens are data marks and intentionally provide the conventional yellow → orange → red shot-density ramp; `--dd-slate` cell outlines preserve 3:1 mark contrast while bin opacity varies. The locked UI palette stays low-hue, so multi-series charts must not rely on colour alone: pair series colour with direct labels, markers, annotations, or patterns. Every chart-series token still meets 3:1 contrast against the canvas and surface.

## Primitives

Import from `src/components/ui`:

```tsx
import {
  AggregateOnlyBadge,
  Avatar,
  Badge,
  Button,
  ButtonLink,
  CapabilityWarning,
  Card,
  ChartTooltip,
  Chip,
  DataTable,
  Disclosure,
  Eyebrow,
  MetricValue,
  ModelCredit,
  ModelStatusBadge,
  ProvenanceBadge,
  Pill,
  ProviderNotice,
  RowLink,
  SearchField,
  SectionHeader,
  SegmentedControl,
  SelectField,
  Sparkline,
  StatGrid,
  StatePanel,
  TeamLogo,
} from '../components/ui';
```

### Layout and actions

- `Eyebrow` — small section label; `dot={false}` opts out of the accent rule.
- `SectionHeader` — eyebrow, `<h2>`, lede, and optional actions; pass `titleId` to connect `aria-labelledby`.
- `Card` — base card surface with `tone="default"` or `tone="subtle"`; `as` supports `div`, `article`, `section`, or `li`.
- `Button` / `ButtonLink` — `primary`, `ghost`, or `danger` variants; `size="sm"` for compact actions. `Button` defaults to `type="button"`.
- `RowLink` — full-row navigation anchor with shared hover, active, focus-visible, and disabled states; use for clickable list/table-style rows.
- `Disclosure` — native `<details>`/`<summary>` disclosure with shared hover, active, focus-visible, and open states. Use `variant="plain"` for inline detail panels inside cards or figure captions instead of Page-local `<details>` styles.
- Layout helpers in `src/styles/ui.css`: `.dd-card-grid` for responsive card grids and `.dd-action-row` for wrapping action rows. Use them instead of Page-local grid/flex utilities.

```tsx
<Button onClick={openModelHub}>Open Model Hub</Button>
<ButtonLink href="#/models" variant="ghost">Model Hub</ButtonLink>
```

### Chips, badges, and pills

- `Chip` — compact metadata label such as “Snapshot · Not synced”; supports `dot` and `tone="neutral" | "accent" | "muted"`.
- `Badge` — status or provider label. Tones include `neutral`, `info`, `success`, `warning`, `danger`, `unavailable`, and `provider-moneypuck`, `provider-naturalstattrick`, `provider-onice`, `provider-pucknightly`.
- `ModelStatusBadge` — shared label and tone for model statuses (`Enabled`, `Configured`, `Unconfigured`, `Disabled`, `Unavailable`) used by model options and Model Hub Provider cards.
- `AggregateOnlyBadge` — shared warning badge marking providers that do not publish shot-level xG.
- `Pill` — interactive filter/toggle button with `selected` mapped to `aria-pressed` and `.is-selected`.

### Identity

- `Avatar` — shows an image when available and falls back to initials from `name` on missing/erroring images; sizes `sm`, `md`, `lg`.
- `TeamLogo` — shows a team logo when available and falls back to the uppercased `abbr`; accessible name is `${name} logo`.

### Controls

- `SegmentedControl` — native radio group for small mutually exclusive choices (`For` / `Against`, etc.); disabled options are supported and arrow-key navigation comes from native radio behavior.
- `SelectField` — labelled native `<select>` with optional hint connected through `aria-describedby`.
- `SearchField` — labelled `type="search"` input.

### Data and states

- `DataTable` — typed columns/rows, accessible caption (or `hideCaption` for a visually hidden caption), optional `emptyState`, and horizontal overflow wrapper. Mark secondary columns with `priority: 'secondary'`; at phone widths those columns collapse via CSS. Optional `density="compact"` tightens cell padding/fonts, `secondaryCollapse="below-760"` collapses secondary columns below 760 px, and `rowClassName` adds row-level classes such as qualified standings rows. Optional `sort` adds button sortable headers (`aria-sort`, active indicator), `rowSelection` adds `aria-selected` keyboard/click selectable rows with shared hover/active/focus-visible styles, and `scrollable`/`stickyHeader` provide an internal vertical scroll region with sticky header for large lists.

```tsx
<DataTable
  caption="Team xG"
  columns={[
    { key: 'team', header: 'Team', render: (row) => row.team },
    { key: 'xg', header: 'xG', render: (row) => row.xg, priority: 'secondary' },
  ]}
  rows={rows}
  getRowKey={(row) => row.team}
  emptyState={<StatePanel state="empty" title="No teams match" />}
/>
```

- `StatePanel` — consistent `loading`, `empty`, `error`, and `unavailable` panels. Loading uses `aria-busy` and a spinner; errors use `role="alert"`; other states use `role="status"`. Default titles are provided but should be overridden with page-specific copy.

### Provider notices and capability warnings

- `ProviderNotice` — credit/model notice (`role="note"`) for active-provider attribution, model version, and sync/import date.
- `CapabilityWarning` — reusable `role="status"` warning when the active model lacks a capability (for example, aggregate-only models on Shot Lab). Accepts an optional `action` for a model-switch CTA.

Provider notices and capability warnings render their title and message directly; they do not add a separate uppercase kicker label.

```tsx
<ProviderNotice provider="MoneyPuck">
  xG data: MoneyPuck.com · synced Dec 20
</ProviderNotice>

<CapabilityWarning title="Shot-level xG unavailable" action={<Button size="sm">Switch model</Button>}>
  Natural Stat Trick provides aggregate tables only.
</CapabilityWarning>
```

### Derived values and provenance

- `ProvenanceBadge` — text label for derived-analytics provenance: `provider` (info), `derived` (success), or `unavailable` (unavailable tone). Set `variant="text"` for a compact plain-text label (for dense comparison table cells). Never relies on colour alone. Pair the badge with `.dd-provenance-note` for one visible provenance note per analytics group.
- `MetricValue` — renders a `MetricResult<T>` value with optional formatter, provenance badge, unavailable reason, and visible provider credit, model version, and sync date. Missing values render the `Unavailable` label with a reason, never zero. Optional `tone` maps positive, negative, or neutral value semantics to shared state tokens. Set `showProvenance={false}` when provenance is stated once elsewhere on the page (for example KPI cards and summary grids) so repeated `derived` badges do not become visual noise.
- `StatGrid` — labelled definition-list grid for secondary or summary stats; renders numeric items with optional formatters, text items as-is, and an explicit `Unavailable` label (or a custom `unavailableLabel` with optional `unavailableReason`) when a value is null. `size="display"` uses larger display-font values for summary panels.

```tsx
<MetricValue result={team.metrics.xgShare} format={(value) => `${Math.round(value * 100)}%`} />
```

### Chart tooltips

`ChartTooltip` renders the shared HTML tooltip pattern for charts: title, labelled values with tabular numerals, and optional colour swatches using `--dd-chart-*` tokens.

Perspective-aware charts use `useChartWidth` (`src/hooks/useChartWidth.ts`) with `ResizeObserver` so Plot charts redraw at the measured container width; text, marks, axes, and ticks consume the site font tokens, and perspective fills use `--dd-perspective-for` / `--dd-perspective-against` rather than colour alone.

### Sparklines

`Sparkline` renders a static responsive SVG trend line with an end-point marker, a required accessible `label`, and `tone="accent" | "secondary" | "neutral"` mapped to chart-series or ink tokens. It is not animated, so it remains reduced-motion safe; pair it with a visible caption and the underlying metric value instead of relying on the graphic alone.

## Interaction and accessibility

- `:focus-visible` outlines are always visible; segmented-control radios receive a visible outline on their label via `input:focus-visible + span`.
- Hover, active, and disabled states are defined for buttons, pills, segmented options, selects, and search fields. Focus styling consumes the shared `--dd-focus-ring` token.
- `prefers-reduced-motion` removes transitions/animations, including the loading spinner.
- The shell `TeamSwitcher` follows the WAI-ARIA menu-button pattern with searchable options, roving focus, arrow/Home/End/Enter/Escape keyboard support, outside-click close, focus return, and shared `TeamLogo`, `SearchField`, `Badge`, and `--dd-focus-ring` states.
- Provider/status colours and essential text tokens are tested for WCAG AA contrast; chart series are tested for 3:1 non-text contrast.
- Tables collapse secondary columns at phone widths (≤680 px); primary columns remain readable and wrappers scroll horizontally rather than overflowing the document.
- Responsive layout is verified by the committed Playwright suite (`pnpm test:browser`) against the app and the `design-system.html` preview at 390 px, 768 px, 1024 px, 1280 px, and 1440 px widths; DataTable secondary columns collapse at phone widths (≤680 px), and the compact Standings tables collapse W/L/OTL/L10 below 760 px. The suite also covers keyboard-focus outlines, reduced-motion spinner behavior, console errors from shared primitives, all-32-team/provider/active-model QA flows, and automated axe scans with no serious or critical violations.
