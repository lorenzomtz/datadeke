import { useMemo } from 'react';
import { usePlayersData } from '../context/PlayersDataContext';
import { useTeamContext, useTeamScopedState } from '../context/TeamContext';
import {
  ALL_LEAGUE_MIN_GAMES_PLAYED,
  normalizeSkaterTeamAbbrev,
} from '../lib/skaterDataset';
import {
  LEADERBOARD_DEFAULT_SORT,
  buildLeaderboardData,
  nextLeaderboardSort,
  type LeaderboardRow,
  type LeaderboardSort,
  type LeaderboardSortKey,
} from '../lib/skaterLeaderboard';
import {
  EMPTY_VALUE,
  formatDecimal,
  formatInteger,
  formatPercent,
  formatSignedNumber,
} from '../lib/numberFormat';
import { formatSyncedDate } from '../lib/teamDirectory';
import { useSkaterDataset } from '../hooks/useSkaterDataset';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  DataTable,
  ProvenanceBadge,
  SearchField,
  SectionHeader,
  SegmentedControl,
  StatePanel,
  type DataTableColumn,
} from './ui';

function formatCount(value: number | null): string {
  return value === null ? EMPTY_VALUE : formatInteger(value);
}

function formatTwoDecimals(value: number | null): string {
  return value === null ? EMPTY_VALUE : formatDecimal(value, 2);
}

function formatSignedOne(value: number | null): string {
  return value === null ? EMPTY_VALUE : formatSignedNumber(value, 1);
}

function formatShootingPercentage(value: number | null): string {
  return value === null ? EMPTY_VALUE : formatPercent(value, 1);
}

export default function SkaterLeaderboardPanel() {
  const {
    selectedTeam,
    selectedTeamAbbrev,
    selectedPlayerId,
    setSelectedPlayerId,
  } = useTeamContext();
  const { scope, setScope } = usePlayersData();
  const [query, setQuery] = useTeamScopedState('');
  const [sort, setSort] = useTeamScopedState<LeaderboardSort>(() => ({
    ...LEADERBOARD_DEFAULT_SORT,
  }));
  const { status, result, data, error, retry } = useSkaterDataset({ scope });

  const leaderboard = useMemo(
    () =>
      data
        ? buildLeaderboardData(data.rows, {
            query,
            sort,
          })
        : null,
    [data, query, sort],
  );

  const columns = useMemo<DataTableColumn<LeaderboardRow>[]>(
    () => [
      {
        key: 'player',
        header: 'Player',
        sortable: true,
        render: (row) => (
          <span className="leaderboard__player">
            <Avatar
              name={row.name}
              src={row.headshotUrl ?? undefined}
              size="sm"
              className="leaderboard__avatar"
            />
            <span className="leaderboard__identity">
              <span className="leaderboard__name">{row.name}</span>
              <span className="leaderboard__meta">
                {`${row.teamAbbrev} · #${row.sweaterNumber ?? '—'} · ${
                  row.positionCode ?? '—'
                }`}
              </span>
            </span>
          </span>
        ),
      },
      {
        key: 'position',
        header: 'Pos',
        sortable: true,
        priority: 'secondary',
        render: (row) => row.positionCode ?? EMPTY_VALUE,
      },
      {
        key: 'gamesPlayed',
        header: 'GP',
        sortable: true,
        align: 'right',
        priority: 'secondary',
        render: (row) => formatCount(row.gamesPlayed),
      },
      {
        key: 'goals',
        header: 'G',
        sortable: true,
        align: 'right',
        priority: 'secondary',
        render: (row) => formatCount(row.goals),
      },
      {
        key: 'assists',
        header: 'A',
        sortable: true,
        align: 'right',
        priority: 'secondary',
        render: (row) => formatCount(row.assists),
      },
      {
        key: 'points',
        header: 'PTS',
        sortable: true,
        align: 'right',
        render: (row) => formatCount(row.points),
      },
      {
        key: 'xg',
        header: 'xG',
        sortable: true,
        align: 'right',
        render: (row) => formatTwoDecimals(row.xg),
      },
      {
        key: 'goalsMinusXg',
        header: 'G−xG',
        sortable: true,
        align: 'right',
        render: (row) => (
          <span className="leaderboard-bar-cell">
            <span className="leaderboard-bar" aria-hidden="true">
              <span
                className={`leaderboard-bar__fill leaderboard-bar__fill--${row.bar.side}`}
                style={{
                  left: `${row.bar.leftPct}%`,
                  width: `${row.bar.widthPct}%`,
                }}
              />
            </span>
            <span className={`leaderboard-bar__value leaderboard-bar__value--${row.bar.side}`}>
              {formatSignedOne(row.goalsMinusXg)}
            </span>
          </span>
        ),
      },
      {
        key: 'xgPer60',
        header: 'xG/60',
        sortable: true,
        align: 'right',
        priority: 'secondary',
        render: (row) => formatTwoDecimals(row.xgPer60),
      },
      {
        key: 'shotsOnGoal',
        header: 'SOG',
        sortable: true,
        align: 'right',
        priority: 'secondary',
        render: (row) => formatCount(row.shotsOnGoal),
      },
      {
        key: 'shootingPct',
        header: 'SH%',
        sortable: true,
        align: 'right',
        priority: 'secondary',
        render: (row) => formatShootingPercentage(row.shootingPct),
      },
    ],
    [],
  );

  const teamAbbrev =
    normalizeSkaterTeamAbbrev(selectedTeamAbbrev) ||
    normalizeSkaterTeamAbbrev(selectedTeam?.team.abbrev) ||
    '—';
  const description =
    scope === 'all'
      ? `All 32 teams · minimum ${data?.minimumGamesPlayed ?? ALL_LEAGUE_MIN_GAMES_PLAYED} GP · default sort G−xG`
      : `${selectedTeam?.team.name ?? 'Selected team'} · All skaters · default sort G−xG`;
  const scopeOptions = [
    {
      value: 'selected',
      label: `Selected team (${teamAbbrev})`,
      disabled: !selectedTeamAbbrev && !selectedTeam,
    },
    { value: 'all', label: 'All 32 teams' },
  ];
  const trimmedQuery = query.trim();
  const clearSearch = () => setQuery('');

  let content;
  if (status === 'loading') {
    content = (
      <StatePanel
        className="leaderboard__state"
        state="loading"
        title="Loading skater leaderboard"
        description="Reading active-model skater xG, official games, goals, and time on ice."
      />
    );
  } else if (status === 'error') {
    content = (
      <StatePanel
        className="leaderboard__state"
        state="error"
        title="Skater leaderboard unavailable"
        description={error ?? 'Active-model skater data could not be loaded.'}
        action={
          <Button size="sm" onClick={retry}>
            Retry skater data
          </Button>
        }
      />
    );
  } else if (status === 'unavailable') {
    content = (
      <StatePanel
        className="leaderboard__state"
        state="unavailable"
        title="Skater leaderboard unavailable"
        description="The active model data needed for this view is unavailable."
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else if (result && result.value === null) {
    content = (
      <StatePanel
        className="leaderboard__state"
        state="unavailable"
        title="Skater leaderboard unavailable"
        description={
          result.reason ??
          'The active model does not publish skater xG for this view.'
        }
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else if (!data || !leaderboard) {
    content = (
      <StatePanel
        className="leaderboard__state"
        state="loading"
        title="Preparing skater leaderboard"
        description="Waiting for active-model skater data."
      />
    );
  } else {
    content = (
      <>
        <p
          className="leaderboard__count"
          role="status"
          aria-label="Leaderboard result count"
          aria-live="polite"
          aria-atomic="true"
        >
          {`Showing ${formatInteger(leaderboard.filteredCount)} of ${formatInteger(
            leaderboard.totalCount,
          )} skaters`}
        </p>
        <DataTable
          className="leaderboard__table"
          caption="League-wide skater leaderboard"
          columns={columns}
          rows={leaderboard.rows}
          getRowKey={(row) => row.playerId}
          sort={{
            key: sort.key,
            direction: sort.direction,
            onSort: (columnKey) =>
              setSort((current) =>
                nextLeaderboardSort(current, columnKey as LeaderboardSortKey),
              ),
          }}
          rowSelection={{
            selectedKey: selectedPlayerId,
            onSelect: (row) => setSelectedPlayerId(row.playerId),
          }}
          scrollable={scope === 'all'}
          stickyHeader={scope === 'all'}
          emptyState={
            <StatePanel
              className="leaderboard__state"
              state="empty"
              title={
                trimmedQuery
                  ? `No skaters match “${trimmedQuery}”`
                  : 'No skaters match these filters'
              }
              description={
                trimmedQuery
                  ? 'Try a different player name, team, or position.'
                  : 'Adjust the scope to see skaters.'
              }
              action={
                trimmedQuery ? (
                  <Button variant="ghost" size="sm" onClick={clearSearch}>
                    Clear search
                  </Button>
                ) : undefined
              }
            />
          }
        />
        <p className="dd-provenance-note leaderboard__source">
          <ProvenanceBadge provenance="derived" variant="text" />
          <span>
            G−xG, xG/60, and SH% are derived by DataDeke from active-model skater xG
            and official NHL stats · model {data.metadata.modelVersion} · synced{' '}
            {formatSyncedDate(data.metadata.syncedAt)}.
          </span>
        </p>
      </>
    );
  }

  return (
    <Card
      as="section"
      tone="subtle"
      className="players-panel leaderboard-panel"
      aria-labelledby="skater-leaderboard-title"
    >
      <SectionHeader
        className="players-panel__head"
        title="League-wide skater leaderboard"
        titleId="skater-leaderboard-title"
        description={description}
      />
      <div className="leaderboard__body">
        <div className="leaderboard__controls">
          <SegmentedControl
            label="Leaderboard scope"
            name="leaderboard-scope"
            value={scope}
            options={scopeOptions}
            onChange={(value) => setScope(value as 'selected' | 'all')}
          />
          <div className="leaderboard__search">
            <SearchField
              label="Search skaters"
              placeholder="Name, team, or position"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Button
              variant="ghost"
              size="sm"
              disabled={query.length === 0}
              onClick={clearSearch}
            >
              Clear search
            </Button>
          </div>
        </div>
        {content}
      </div>
    </Card>
  );
}
