import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  Disclosure,
  Eyebrow,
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
} from './index';

afterEach(() => {
  cleanup();
});

describe('layout primitives', () => {
  it('renders eyebrow, section header, card, and button primitives', () => {
    const onClick = vi.fn();
    render(
      <>
        <Eyebrow>Workspace</Eyebrow>
        <SectionHeader
          eyebrow="Overview"
          title="League-wide workspace"
          description="All 32 teams in scope."
          titleId="section-title"
          actions={<Button onClick={onClick}>Action</Button>}
        />
        <Card tone="subtle" data-testid="card">
          Card body
        </Card>
        <ButtonLink href="#/overview" variant="ghost">
          Home
        </ButtonLink>
      </>,
    );

    expect(screen.getByText('Workspace').className).toBe('eyebrow');
    expect(screen.getByRole('heading', { name: 'League-wide workspace' }).id).toBe('section-title');
    expect(screen.getByText('All 32 teams in scope.')).toBeTruthy();
    expect(screen.getByTestId('card').className).toContain('dd-card--subtle');
    fireEvent.click(screen.getByRole('button', { name: 'Action' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('#/overview');
  });

  it('renders a shared disclosure primitive with summary and collapsible content', () => {
    render(
      <Disclosure summary="Validation details" className="provider-card__details">
        Hidden until expanded
      </Disclosure>,
    );

    const details = document.querySelector('details');
    expect(details).toBeTruthy();
    expect(details?.className).toContain('dd-disclosure');
    expect(details?.className).toContain('provider-card__details');
    expect(details?.hasAttribute('open')).toBe(false);
    const summary = screen.getByText('Validation details');
    expect(summary.tagName.toLowerCase()).toBe('summary');
    expect(summary.className).toBe('dd-disclosure__summary');
    expect(screen.getByText('Hidden until expanded').className).toBe('dd-disclosure__body');
  });

  it('renders a shared row link with navigation semantics', () => {
    render(
      <RowLink href="#/players" aria-label="Open player card">
        Player row
      </RowLink>,
    );
    const link = screen.getByRole('link', { name: 'Open player card' });
    expect(link.className).toContain('dd-row-link');
    expect(link.getAttribute('href')).toBe('#/players');
  });

  it('renders a labelled stat grid with formatters and unavailable labels', () => {
    render(
      <StatGrid
        label="Official NHL stats"
        items={[
          { key: 'gaa', label: 'GAA', value: 4.001, format: (value) => value.toFixed(2) },
          { key: 'saves', label: 'Saves', value: null },
          { key: 'streak', label: 'Streak', value: 'W3' },
        ]}
      />,
    );
    const grid = screen.getByLabelText('Official NHL stats');
    expect(within(grid).getByText('GAA')).toBeTruthy();
    expect(within(grid).getByText('4.00')).toBeTruthy();
    expect(within(grid).getByText('Saves')).toBeTruthy();
    expect(within(grid).getByText('Unavailable')).toBeTruthy();
    expect(within(grid).getByText('Streak')).toBeTruthy();
    expect(within(grid).getByText('W3')).toBeTruthy();
    expect(grid.querySelector('.dd-stat-label')).not.toBeNull();
  });

  it('renders display-size stat grids with custom unavailable dashes and reasons', () => {
    render(
      <StatGrid
        label="Shot summary metrics"
        size="display"
        items={[
          { key: 'attempts', label: 'Attempts', value: 4, format: String },
          {
            key: 'shooting',
            label: 'Shooting %',
            value: null,
            unavailableLabel: '—',
            unavailableReason: 'shots on goal is zero',
          },
        ]}
      />,
    );
    const grid = screen.getByLabelText('Shot summary metrics');
    expect(grid.className).toContain('dd-stat-grid--display');
    expect(within(grid).getByText('4')).toBeTruthy();
    expect(within(grid).getByText('—')).toBeTruthy();
    expect(within(grid).getByText('shots on goal is zero')).toBeTruthy();
  });

  it('renders buttons in disabled state and with variant classes', () => {
    render(
      <Button variant="danger" size="sm" disabled>
        Delete
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Delete' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.className).toContain('button--danger');
    expect(button.className).toContain('button--sm');
  });
});

describe('controls', () => {
  it('renders an accessible segmented control', () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Perspective"
        name="perspective"
        value="for"
        onChange={onChange}
        options={[
          { value: 'for', label: 'For' },
          { value: 'against', label: 'Against' },
          { value: 'both', label: 'Both', disabled: true },
        ]}
      />,
    );

    const group = screen.getByRole('group', { name: 'Perspective' });
    expect((within(group).getByRole('radio', { name: 'For' }) as HTMLInputElement).checked).toBe(true);
    expect((within(group).getByRole('radio', { name: 'Both' }) as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(within(group).getByRole('radio', { name: 'Against' }));
    expect(onChange).toHaveBeenCalledWith('against');
  });

  it('associates select and search fields with labels and hints', () => {
    const onSelect = vi.fn();
    const onSearch = vi.fn();
    render(
      <>
        <SelectField
          label="Provider"
          hint="Active public model"
          value="moneypuck"
          onChange={onSelect}
          options={[
            { value: 'moneypuck', label: 'MoneyPuck' },
            { value: 'onice', label: 'onice.dev' },
          ]}
        />
        <SearchField label="Search players" value="" onChange={onSearch} placeholder="Name or team" />
      </>,
    );

    const select = screen.getByLabelText('Provider') as HTMLSelectElement;
    expect(select.value).toBe('moneypuck');
    expect(select.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('Active public model')).toBeTruthy();
    fireEvent.change(select, { target: { value: 'onice' } });
    expect(onSelect).toHaveBeenCalledTimes(1);

    const search = screen.getByRole('searchbox', { name: 'Search players' });
    fireEvent.change(search, { target: { value: 'McDavid' } });
    expect(onSearch).toHaveBeenCalledTimes(1);
  });
});

describe('chip, badge, pill, and identity primitives', () => {
  it('renders chips, provider badges, and interactive pills', () => {
    const onToggle = vi.fn();
    render(
      <>
        <Chip dot>Snapshot · Not synced</Chip>
        <Badge tone="provider-moneypuck">MoneyPuck</Badge>
        <Badge tone="success">Synced</Badge>
        <Pill selected={false} onClick={onToggle}>
          All 32 teams
        </Pill>
      </>,
    );

    expect(screen.getByText('Snapshot · Not synced').className).toContain('dd-chip');
    expect(screen.getByText('MoneyPuck').className).toContain('dd-badge--provider-moneypuck');
    expect(screen.getByText('Synced').className).toContain('dd-badge--success');
    const pill = screen.getByRole('button', { name: 'All 32 teams' });
    expect(pill.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(pill);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('falls back to initials for avatars and abbreviation for team logos', () => {
    const { rerender } = render(<Avatar name="Alex Hughes" />);
    const fallback = screen.getByRole('img', { name: 'Alex Hughes' });
    expect(fallback.textContent).toBe('AH');

    rerender(<Avatar name="Alex Hughes" src="/missing.png" />);
    fireEvent.error(screen.getByRole('img', { name: 'Alex Hughes' }));
    expect(screen.getByRole('img', { name: 'Alex Hughes' }).textContent).toBe('AH');

    rerender(<TeamLogo abbr="EDM" name="Edmonton Oilers" src="/missing-logo.png" />);
    expect(screen.getByRole('img', { name: 'Edmonton Oilers logo' })).toBeTruthy();
    fireEvent.error(screen.getByRole('img', { name: 'Edmonton Oilers logo' }));
    expect(screen.getByRole('img', { name: 'Edmonton Oilers logo' }).textContent).toBe('EDM');
  });
});

describe('data table and state primitives', () => {
  const columns = [
    { key: 'team', header: 'Team', render: (row: { team: string }) => row.team },
    { key: 'xg', header: 'xG', render: (row: { team: string; xg: string }) => row.xg, priority: 'secondary' as const },
  ];
  const rows = [{ team: 'Oilers', xg: '3.2' }];

  it('renders a captioned data table with responsive column priority metadata', () => {
    render(<DataTable caption="Team xG" columns={columns} rows={rows} getRowKey={(row) => row.team} />);

    const table = screen.getByRole('table', { name: 'Team xG' });
    expect(within(table).getByRole('columnheader', { name: 'Team' })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: 'xG' }).getAttribute('data-priority')).toBe('secondary');
    expect(within(table).getByRole('cell', { name: 'Oilers' })).toBeTruthy();
    expect(within(table).getByRole('cell', { name: '3.2' }).getAttribute('data-priority')).toBe('secondary');
  });

  it('supports row-provided class names on data table rows', () => {
    const rows = [
      { team: 'Oilers', qualified: true },
      { team: 'Ducks', qualified: false },
    ];
    const tableColumns = [
      { key: 'team', header: 'Team', render: (row: (typeof rows)[number]) => row.team },
    ];
    render(
      <DataTable
        caption="Qualified teams"
        columns={tableColumns}
        rows={rows}
        getRowKey={(row) => row.team}
        rowClassName={(row) => (row.qualified ? 'is-qualified' : 'is-out')}
      />,
    );
    const table = screen.getByRole('table', { name: 'Qualified teams' });
    const bodyRows = table.querySelectorAll('tbody tr');
    expect(bodyRows[0]?.className).toContain('is-qualified');
    expect(bodyRows[1]?.className).toContain('is-out');
  });

  it('renders an empty state for an empty data table', () => {
    render(
      <DataTable
        caption="Team xG"
        columns={columns}
        rows={[]}
        getRowKey={(row, index) => `${row.team}-${index}`}
        emptyState={<span>No skater rows</span>}
      />,
    );
    expect(screen.getByText('No skater rows')).toBeTruthy();
  });

  it('supports sortable headers, selectable rows, and sticky scrolling', () => {
    type Row = { team: string; xg: string };
    const sortableColumns = [
      { key: 'team', header: 'Team', render: (row: Row) => row.team, sortable: true },
      {
        key: 'xg',
        header: 'xG',
        render: (row: Row) => row.xg,
        sortable: true,
        align: 'right' as const,
      },
    ];
    const sortableRows = [
      { team: 'Oilers', xg: '3.2' },
      { team: 'Ducks', xg: '2.8' },
    ];
    const onSort = vi.fn();
    const onSelect = vi.fn();
    render(
      <DataTable
        caption="Sortable teams"
        columns={sortableColumns}
        rows={sortableRows}
        getRowKey={(row) => row.team}
        sort={{ key: 'xg', direction: 'descending', onSort }}
        rowSelection={{ selectedKey: 'Oilers', onSelect }}
        scrollable
        stickyHeader
      />,
    );

    const table = screen.getByRole('table', { name: 'Sortable teams' });
    const xgHeader = within(table).getByRole('columnheader', { name: /xG/ });
    expect(xgHeader.getAttribute('aria-sort')).toBe('descending');
    expect(
      within(table).getByRole('columnheader', { name: /Team/ }).getAttribute('aria-sort'),
    ).toBeNull();
    const sortButton = within(table).getByRole('button', { name: /xG/ });
    expect(sortButton.querySelector('.dd-table__sort-indicator.is-active')).toBeTruthy();
    fireEvent.click(sortButton);
    expect(onSort).toHaveBeenCalledWith('xg');

    const oilersRow = within(table).getByRole('row', { name: /Oilers/ });
    expect(oilersRow.getAttribute('aria-selected')).toBe('true');
    expect(oilersRow.getAttribute('tabindex')).toBe('0');
    expect(oilersRow.className).toContain('is-selected');
    fireEvent.click(oilersRow);
    expect(onSelect).toHaveBeenCalledWith(sortableRows[0], 0);
    fireEvent.keyDown(oilersRow, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(sortableRows[0], 0);
    fireEvent.keyDown(oilersRow, { key: ' ' });
    expect(onSelect).toHaveBeenCalledWith(sortableRows[0], 0);

    const wrapper = table.parentElement as HTMLElement;
    expect(wrapper.className).toContain('dd-table-wrap--scroll');
    expect(wrapper.className).toContain('dd-table-wrap--sticky');
  });

  it('renders loading, empty, error, and unavailable states consistently', () => {
    render(
      <>
        <StatePanel state="loading" description="Fetching the league snapshot." />
        <StatePanel state="empty" title="No rows" description="Try widening the filter." />
        <StatePanel state="error" title="Sync failed" description="Retry later." action={<Button>Retry</Button>} />
        <StatePanel state="unavailable" title="Shot map unavailable" description="This model is aggregate-only." />
      </>,
    );

    const loading = document.querySelector('[data-state="loading"]') as HTMLElement;
    expect(loading.getAttribute('role')).toBe('status');
    expect(loading.getAttribute('aria-busy')).toBe('true');
    expect(document.querySelector('[data-state="empty"]')).toBeTruthy();
    const error = document.querySelector('[data-state="error"]') as HTMLElement;
    expect(error.getAttribute('role')).toBe('alert');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(document.querySelector('[data-state="unavailable"]')).toBeTruthy();
  });
});

describe('provider notices, capability warnings, and chart tooltips', () => {
  it('provides reusable provider notice and capability warning patterns', () => {
    render(
      <>
        <ProviderNotice provider="MoneyPuck">
          xG data: MoneyPuck.com · synced Dec 20
        </ProviderNotice>
        <CapabilityWarning title="Shot-level xG unavailable">
          This provider is aggregate-only.
        </CapabilityWarning>
      </>,
    );

    const notice = screen.getByRole('note');
    expect(within(notice).getByText('MoneyPuck')).toBeTruthy();
    expect(within(notice).getByText('xG data: MoneyPuck.com · synced Dec 20')).toBeTruthy();
    const warning = screen.getByRole('status');
    expect(within(warning).getByText('Shot-level xG unavailable')).toBeTruthy();
    expect(within(warning).getByText('This provider is aggregate-only.')).toBeTruthy();
  });

  it('renders an accessible static sparkline with last-point marker and flat-series handling', () => {
    const { rerender } = render(
      <Sparkline values={[1, 2, 3]} label="Rolling xGF: 1.00 to 3.00" tone="accent" />,
    );
    const chart = screen.getByRole('img', { name: 'Rolling xGF: 1.00 to 3.00' });
    expect(chart.tagName.toLowerCase()).toBe('svg');
    expect(chart.getAttribute('class')).toContain('dd-sparkline--accent');
    expect(chart.querySelector('polyline')).not.toBeNull();
    expect(chart.querySelector('circle')).not.toBeNull();

    rerender(<Sparkline values={[4, 4, 4]} label="Flat series" tone="secondary" />);
    const flat = screen.getByRole('img', { name: 'Flat series' });
    const points = flat.querySelector('polyline')?.getAttribute('points') ?? '';
    expect(points).not.toMatch(/NaN/);
    expect(flat.getAttribute('class')).toContain('dd-sparkline--secondary');

    rerender(<Sparkline values={[2.5]} label="Single point" tone="neutral" />);
    const single = screen.getByRole('img', { name: 'Single point' });
    expect(single.querySelector('circle')).not.toBeNull();
    expect(single.querySelector('polyline')).toBeNull();
  });

  it('renders an HTML chart tooltip with labelled values and swatches', () => {
    render(
      <ChartTooltip
        title="Oilers · Dec 20"
        items={[
          { label: 'xG', value: '3.2', color: 'var(--dd-chart-1)' },
          { label: 'Goals', value: '2', color: 'var(--dd-chart-2)' },
        ]}
      />,
    );

    expect(screen.getByRole('tooltip')).toBeTruthy();
    expect(screen.getByText('Oilers · Dec 20')).toBeTruthy();
    expect(screen.getByText('xG')).toBeTruthy();
    expect(screen.getByText('3.2')).toBeTruthy();
    expect(screen.getByText('Goals')).toBeTruthy();
  });
});
