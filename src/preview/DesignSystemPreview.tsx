import { useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  CapabilityWarning,
  Card,
  ChartTooltip,
  Chip,
  DataTable,
  Eyebrow,
  Pill,
  ProviderNotice,
  SearchField,
  SectionHeader,
  SegmentedControl,
  SelectField,
  StatePanel,
  TeamLogo,
  type DataTableColumn,
} from '../components/ui';
import { PUBLIC_MODEL_PROVIDERS } from '../content/providers';

const DEFAULT_PROVIDER = PUBLIC_MODEL_PROVIDERS[0]?.id ?? 'moneypuck';

interface TableRow {
  id: string;
  skater: string;
  team: string;
  position: string;
  xg: string;
  shots: string;
}

const TABLE_ROWS: readonly TableRow[] = [
  { id: 'mcdavid', skater: 'Connor McDavid', team: 'EDM', position: 'C', xg: '12.4', shots: '84' },
  { id: 'draisaitl', skater: 'Leon Draisaitl', team: 'EDM', position: 'C', xg: '11.8', shots: '79' },
  { id: 'matthews', skater: 'Auston Matthews', team: 'TOR', position: 'C', xg: '11.1', shots: '76' },
];

const TABLE_COLUMNS: readonly DataTableColumn<TableRow>[] = [
  { key: 'skater', header: 'Skater', render: (row) => row.skater },
  { key: 'team', header: 'Team', render: (row) => row.team },
  { key: 'position', header: 'Pos', render: (row) => row.position },
  {
    key: 'xg',
    header: 'xG',
    render: (row) => row.xg,
    align: 'right',
    priority: 'secondary',
  },
  {
    key: 'shots',
    header: 'Shots',
    render: (row) => row.shots,
    align: 'right',
    priority: 'secondary',
  },
];

export default function DesignSystemPreview() {
  const [perspective, setPerspective] = useState('for');
  const [provider, setProvider] = useState<string>(DEFAULT_PROVIDER);
  const [search, setSearch] = useState('');
  const [selectedPill, setSelectedPill] = useState(true);

  return (
    <main className="shell-content">
      <section className="page-scaffold" aria-labelledby="preview-title">
        <div className="container">
          <header className="page-scaffold__header">
            <Eyebrow>Design system preview</Eyebrow>
            <h1 id="preview-title">Design system preview</h1>
            <p className="page-scaffold__description">
              A committed preview of the shared DataDeke primitives for responsive browser smoke
              checks.
            </p>
            <div className="dd-section-header__actions">
              <Button>Preview primary action</Button>
              <Button variant="ghost">Preview ghost action</Button>
              <ButtonLink href="#/overview" variant="ghost">
                Preview link action
              </ButtonLink>
            </div>
          </header>
        </div>
      </section>

      <section className="section" aria-labelledby="preview-layout-title">
        <div className="container">
          <SectionHeader
            eyebrow="Layout and actions"
            title="Cards, headers, and buttons."
            titleId="preview-layout-title"
            description="Shared surfaces and actions inherit Glacier tokens, focus rings, and interaction states."
          />
          <div className="dd-card-grid">
            <Card>
              <Eyebrow>Default card</Eyebrow>
              <h3>Card title</h3>
              <p>Default surface with the shared elevation and radius.</p>
            </Card>
            <Card tone="subtle">
              <Eyebrow dot={false}>Subtle card</Eyebrow>
              <h3>Quiet surface</h3>
              <p>Muted surface for secondary details and state panels.</p>
            </Card>
            <Card>
              <div className="dd-action-row">
                <Button size="sm">Small primary</Button>
                <Button variant="danger" size="sm">
                  Danger action
                </Button>
                <Button disabled>Disabled action</Button>
              </div>
            </Card>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="preview-badges-title">
        <div className="container">
          <SectionHeader
            eyebrow="Chips, badges, and identity"
            title="Status and identity primitives."
            titleId="preview-badges-title"
          />
          <ul className="provider-capabilities" aria-label="Chip and badge examples">
            <li>
              <Chip dot>Snapshot · Not synced</Chip>
            </li>
            <li>
              <Chip tone="accent">Accent chip</Chip>
            </li>
            <li>
              <Chip tone="muted">Muted chip</Chip>
            </li>
            <li>
              <Badge>Neutral</Badge>
            </li>
            <li>
              <Badge tone="info">Info</Badge>
            </li>
            <li>
              <Badge tone="success">Synced</Badge>
            </li>
            <li>
              <Badge tone="warning">Warning</Badge>
            </li>
            <li>
              <Badge tone="danger">Error</Badge>
            </li>
            <li>
              <Badge tone="unavailable">Unavailable</Badge>
            </li>
            {PUBLIC_MODEL_PROVIDERS.map((publicProvider) => (
              <li key={publicProvider.id}>
                <Badge tone={`provider-${publicProvider.id}`}>{publicProvider.name}</Badge>
              </li>
            ))}
          </ul>
          <div className="dd-action-row">
            <Pill selected={selectedPill} onClick={() => setSelectedPill((selected) => !selected)}>
              All 32 teams
            </Pill>
            <Pill>Secondary pill</Pill>
            <Pill disabled>Disabled pill</Pill>
            <Avatar name="Alex Hughes" />
            <TeamLogo abbr="EDM" name="Edmonton Oilers" />
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="preview-controls-title">
        <div className="container">
          <SectionHeader
            eyebrow="Controls"
            title="Native controls with shared states."
            titleId="preview-controls-title"
          />
          <div className="dd-card-grid">
            <Card>
              <SegmentedControl
                label="Perspective"
                name="preview-perspective"
                value={perspective}
                onChange={setPerspective}
                options={[
                  { value: 'for', label: 'For' },
                  { value: 'against', label: 'Against' },
                  { value: 'both', label: 'Both', disabled: true },
                ]}
              />
            </Card>
            <Card>
              <SelectField
                label="Provider"
                hint="Active public model"
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
                options={PUBLIC_MODEL_PROVIDERS.map((publicProvider) => ({
                  value: publicProvider.id,
                  label: publicProvider.name,
                }))}
              />
            </Card>
            <Card>
              <SearchField
                label="Search players"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name or team"
              />
            </Card>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="preview-data-title">
        <div className="container">
          <SectionHeader
            eyebrow="Data and states"
            title="Tables and state panels."
            titleId="preview-data-title"
          />
          <DataTable
            caption="Preview skater xG"
            columns={TABLE_COLUMNS}
            rows={TABLE_ROWS}
            getRowKey={(row) => row.id}
          />
          <div className="dd-card-grid">
            <StatePanel state="loading" title="Loading league snapshot" description="Fetching rows." />
            <StatePanel state="empty" title="No rows" description="Try widening the filter." />
            <StatePanel
              state="error"
              title="Sync failed"
              description="Retry the snapshot sync."
              action={<Button size="sm">Retry</Button>}
            />
            <StatePanel
              state="unavailable"
              title="Shot-level xG unavailable"
              description="This model is aggregate-only."
            />
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="preview-notices-title">
        <div className="container">
          <SectionHeader
            eyebrow="Notices and tooltips"
            title="Attribution and chart details."
            titleId="preview-notices-title"
          />
          <div className="dd-card-grid">
            <ProviderNotice provider="MoneyPuck">
              xG data: MoneyPuck.com · synced Dec 20
            </ProviderNotice>
            <CapabilityWarning
              title="Shot map unavailable"
              action={<Button size="sm">Switch model</Button>}
            >
              Natural Stat Trick provides aggregate tables only.
            </CapabilityWarning>
            <ChartTooltip
              title="Oilers · Dec 20"
              items={[
                { label: 'xG', value: '3.2', color: 'var(--dd-chart-1)' },
                { label: 'Goals', value: '2', color: 'var(--dd-chart-2)' },
              ]}
            />
          </div>
        </div>
      </section>
    </main>
  );
}
