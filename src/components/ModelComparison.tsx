import { useEffect, useMemo, useState } from 'react';
import { useTeamContext } from '../context/TeamContext';
import type { ProviderId } from '../lib/modelRegistry';
import {
  buildComparisonChart,
  buildComparisonCsv,
  buildComparisonEntities,
  buildProviderCoverage,
  compareEntityMetric,
  createComparisonSnapshotIndex,
  getComparisonMetric,
  getComparisonMetrics,
  type ComparisonChartData,
  type ComparisonEntity,
  type ComparisonMetricDefinition,
  type ComparisonRow,
  type ComparisonScope,
  type ComparisonSnapshotIndex,
  type ComparisonValues,
} from '../lib/modelComparison';
import { formatModelSyncDate } from '../lib/modelSelection';
import type {
  PlayerRef,
  ProviderSnapshot,
} from '../types/data';
import ComparisonChart from './ComparisonChart';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  DataTable,
  ModelCredit,
  ModelStatusBadge,
  ProvenanceBadge,
  SearchField,
  SectionHeader,
  SegmentedControl,
  SelectField,
  StatePanel,
  type DataTableColumn,
} from './ui';
import { cx } from './ui/cx';

const PLAYER_ROW_LIMIT = 25;

const ENTITY_LABELS: Record<ComparisonEntity, string> = {
  team: 'Team',
  skater: 'Skater',
  goalie: 'Goalie',
};

function scrollToProviderCards(): void {
  const target = document.getElementById('provider-cards');
  target?.scrollIntoView({
    behavior:
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    block: 'start',
  });
}

function ComparisonValueCell({
  result,
  metric,
  optionName,
}: {
  result: ComparisonValues[ProviderId];
  metric: ComparisonMetricDefinition;
  optionName: string;
}) {
  if (!result) {
    return (
      <span className="comparison-value comparison-value--unavailable">
        N/A
        <span className="sr-only"> — no snapshot loaded for {optionName}</span>
      </span>
    );
  }
  if (result.value === null) {
    const reason = result.reason ?? 'Value unavailable.';
    return (
      <span
        className="comparison-value comparison-value--unavailable"
        data-provenance={result.provenance}
        title={reason}
      >
        N/A
        <span className="sr-only"> — {reason}</span>
      </span>
    );
  }
  return (
    <span
      className="comparison-value"
      data-provenance={result.provenance}
      title={`${optionName} · model ${result.metadata.modelVersion} · synced ${formatModelSyncDate(
        result.metadata.syncedAt,
      )} · ${result.metadata.attribution.text}`}
    >
      <span className="comparison-value__number">{metric.format(result.value)}</span>
      <ProvenanceBadge provenance={result.provenance} />
    </span>
  );
}

export default function ModelComparison() {
  const {
    leagueStatus,
    leagueError,
    league,
    modelOptions,
    selectedTeamAbbrev,
    loadProviderSnapshot,
    loadPlayerIndex,
    retry,
  } = useTeamContext();
  const [entity, setEntity] = useState<ComparisonEntity>('team');
  const [metricKey, setMetricKey] = useState<string>(getComparisonMetrics('team')[0].key);
  const [scope, setScope] = useState<ComparisonScope>('all');
  const [search, setSearch] = useState('');
  const [showAllPlayers, setShowAllPlayers] = useState(false);
  const [playerDirectory, setPlayerDirectory] = useState<
    Map<number, Pick<PlayerRef, 'name' | 'teamAbbrev'>>
  >(new Map());
  const [snapshots, setSnapshots] = useState<Map<ProviderId, ProviderSnapshot>>(new Map());
  const [snapshotErrors, setSnapshotErrors] = useState<Partial<Record<ProviderId, string>>>(
    {},
  );
  const [snapshotStatus, setSnapshotStatus] = useState<'idle' | 'loading' | 'ready'>('idle');

  const metrics = getComparisonMetrics(entity);
  const metric = getComparisonMetric(entity, metricKey);
  const entityLabel = ENTITY_LABELS[entity];

  useEffect(() => {
    if (leagueStatus !== 'ready') {
      return;
    }
    const controller = new AbortController();
    loadPlayerIndex(controller.signal)
      .then((index) => {
        if (controller.signal.aborted || !index) {
          return;
        }
        setPlayerDirectory(
          new Map(index.players.map((player) => [player.playerId, player])),
        );
      })
      .catch(() => {
        // Player names fall back to provider records and player ids.
      });
    return () => controller.abort();
  }, [leagueStatus, loadPlayerIndex]);

  const coverage = useMemo(
    () => buildProviderCoverage(modelOptions, metric),
    [modelOptions, metric],
  );
  const includedKey = coverage.included.map((option) => option.providerId).join(',');

  useEffect(() => {
    if (leagueStatus !== 'ready' || coverage.included.length < 2) {
      setSnapshots(new Map());
      setSnapshotErrors({});
      setSnapshotStatus('idle');
      return;
    }
    const controller = new AbortController();
    setSnapshots(new Map());
    setSnapshotErrors({});
    setSnapshotStatus('loading');

    Promise.all(
      coverage.included.map((option) =>
        loadProviderSnapshot(option.providerId, controller.signal)
          .then((snapshot) => ({
            providerId: option.providerId,
            snapshot,
            error: null as string | null,
          }))
          .catch((error: unknown) => ({
            providerId: option.providerId,
            snapshot: null,
            error: error instanceof Error ? error.message : String(error),
          })),
      ),
    ).then((results) => {
      if (controller.signal.aborted) {
        return;
      }
      const nextSnapshots = new Map<ProviderId, ProviderSnapshot>();
      const nextErrors: Partial<Record<ProviderId, string>> = {};
      for (const result of results) {
        if (result.snapshot) {
          nextSnapshots.set(result.providerId, result.snapshot);
        } else {
          nextErrors[result.providerId] =
            result.error ?? `${result.providerId} snapshot could not be loaded.`;
        }
      }
      setSnapshots(nextSnapshots);
      setSnapshotErrors(nextErrors);
      setSnapshotStatus('ready');
    });

    return () => controller.abort();
    // The included provider list is represented by includedKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagueStatus, includedKey, loadProviderSnapshot]);

  const readyOptions = useMemo(
    () => coverage.included.filter((option) => snapshots.has(option.providerId)),
    [coverage.included, snapshots],
  );

  const snapshotIndexes = useMemo(() => {
    const indexes = new Map<ProviderId, ComparisonSnapshotIndex>();
    for (const [providerId, snapshot] of snapshots) {
      indexes.set(providerId, createComparisonSnapshotIndex(snapshot));
    }
    return indexes;
  }, [snapshots]);

  const entities = useMemo(() => {
    if (leagueStatus !== 'ready' || !league) {
      return [];
    }
    return buildComparisonEntities({
      entity,
      teams: league.teams,
      snapshots,
      playerDirectory,
      scope,
      selectedTeamAbbrev,
      search,
    });
  }, [
    entity,
    league,
    leagueStatus,
    playerDirectory,
    scope,
    search,
    selectedTeamAbbrev,
    snapshots,
  ]);

  const displayedEntities = useMemo(() => {
    if (entity === 'team' || showAllPlayers) {
      return entities;
    }
    return entities.slice(0, PLAYER_ROW_LIMIT);
  }, [entities, entity, showAllPlayers]);

  const comparisonRows: ComparisonRow[] = useMemo(
    () =>
      displayedEntities.map((entityRef) => ({
        entity: entityRef,
        values: compareEntityMetric(
          entity,
          metric.key,
          entityRef,
          snapshots,
          snapshotIndexes,
        ),
      })),
    [displayedEntities, entity, metric.key, snapshotIndexes, snapshots],
  );

  const chartData: ComparisonChartData = useMemo(
    () => buildComparisonChart(comparisonRows, readyOptions),
    [comparisonRows, readyOptions],
  );

  const columns: DataTableColumn<ComparisonRow>[] = useMemo(
    () => [
      {
        key: 'entity',
        header: entityLabel,
        render: (row) => (
          <span className="comparison-entity">
            <span className="comparison-entity__name">{row.entity.label}</span>
            <span className="comparison-entity__meta">{row.entity.teamAbbrev}</span>
          </span>
        ),
      },
      ...readyOptions.map<DataTableColumn<ComparisonRow>>((option) => ({
        key: option.providerId,
        header: (
          <span className="comparison-provider-head">
            <Badge tone={`provider-${option.providerId}`}>{option.name}</Badge>
            <ModelCredit
              attribution={option.attribution}
              modelVersion={option.modelVersion}
              syncedAt={option.syncedAt ?? ''}
              className="comparison-provider-head__credit"
            />
          </span>
        ),
        render: (row) => (
          <ComparisonValueCell
            result={row.values[option.providerId]}
            metric={metric}
            optionName={option.name}
          />
        ),
      })),
    ],
    [entityLabel, metric, readyOptions],
  );

  const handleEntityChange = (value: string) => {
    const nextEntity = value as ComparisonEntity;
    setEntity(nextEntity);
    setMetricKey(getComparisonMetrics(nextEntity)[0].key);
    setSearch('');
    setShowAllPlayers(false);
  };

  const handleExportCsv = () => {
    const csv = buildComparisonCsv(
      entity,
      metric,
      readyOptions,
      entities,
      snapshots,
      snapshotIndexes,
    );
    const link = document.createElement('a');
    link.download = `datadeke-model-comparison-${entity}-${metric.key}.csv`;
    if (typeof URL.createObjectURL === 'function') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      link.href = url;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } else {
      link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
      document.body.append(link);
      link.click();
      link.remove();
    }
  };

  const snapshotsPending =
    snapshotStatus === 'loading' ||
    (snapshotStatus === 'idle' && coverage.included.length >= 2);

  const inclusionRows = modelOptions.map((option) => {
    const exclusion = coverage.excluded.find((entry) => entry.option.providerId === option.providerId);
    if (exclusion) {
      return { option, included: false, reason: exclusion.reason };
    }
    if (snapshotErrors[option.providerId]) {
      return {
        option,
        included: false,
        reason: `Snapshot unavailable: ${snapshotErrors[option.providerId]}`,
      };
    }
    if (snapshots.has(option.providerId)) {
      const snapshot = snapshots.get(option.providerId);
      return {
        option,
        included: true,
        reason: `${metric.label} · model ${snapshot?.modelVersion ?? option.modelVersion} · synced ${formatModelSyncDate(
          snapshot?.syncedAt ?? option.syncedAt,
        )}`,
      };
    }
    return {
      option,
      included: coverage.included.some((entry) => entry.providerId === option.providerId),
      reason:
        snapshotsPending
          ? 'Loading provider snapshot…'
          : `${metric.label} · model ${option.modelVersion} · synced ${formatModelSyncDate(
              option.syncedAt,
            )}`,
    };
  });

  if (leagueStatus === 'loading') {
    return (
      <StatePanel
        state="loading"
        title="Loading model comparison"
        description="Reading public model providers and Capabilities from the league snapshot."
      />
    );
  }

  if (leagueStatus === 'error') {
    return (
      <StatePanel
        state="error"
        title="Model comparison unavailable"
        description={leagueError ?? 'The league snapshot could not be loaded.'}
        action={
          <Button size="sm" onClick={retry}>
            Retry model data
          </Button>
        }
      />
    );
  }

  const loadingSnapshots = snapshotsPending;
  const insufficientProviders = !snapshotsPending && readyOptions.length < 2;
  const excludedReasons = inclusionRows
    .filter((row) => !row.included)
    .map((row) => `${row.option.name}: ${row.reason}`);
  const scopeOptions = [
    { value: 'all', label: 'All 32 teams' },
    {
      value: 'selected',
      label: selectedTeamAbbrev ? `Selected team · ${selectedTeamAbbrev}` : 'Selected team',
      disabled: !selectedTeamAbbrev,
    },
  ];

  return (
    <div className="model-comparison">
      <div className="comparison-controls">
        <SegmentedControl
          label="Entity"
          name="comparison-entity"
          value={entity}
          options={[
            { value: 'team', label: 'Team' },
            { value: 'skater', label: 'Skater' },
            { value: 'goalie', label: 'Goalie' },
          ]}
          onChange={handleEntityChange}
        />
        <SelectField
          label="Metric"
          value={metric.key}
          options={metrics.map((entry) => ({ value: entry.key, label: entry.label }))}
          onChange={(event) => setMetricKey(event.target.value)}
        />
        <SegmentedControl
          label="Scope"
          name="comparison-scope"
          value={scope}
          options={scopeOptions}
          onChange={(value) => setScope(value as ComparisonScope)}
        />
        {entity !== 'team' && (
          <SearchField
            label={`Search ${entity}s`}
            value={search}
            placeholder="Search by name or team"
            onChange={(event) => {
              setSearch(event.target.value);
              setShowAllPlayers(false);
            }}
          />
        )}
      </div>

      <Card
        as="section"
        tone="subtle"
        className="comparison-coverage"
        aria-labelledby="comparison-coverage-title"
      >
        <div className="comparison-coverage__head">
          <h3 id="comparison-coverage-title">Provider coverage</h3>
          <Badge tone="info">
            {metric.label} · {entityLabel}
          </Badge>
        </div>
        <ul className="comparison-coverage__list">
          {inclusionRows.map(({ option, included, reason }) => (
            <li
              key={option.providerId}
              className={cx(
                'comparison-coverage__item',
                included ? 'is-included' : 'is-excluded',
              )}
              data-provider-id={option.providerId}
              data-included={included ? 'true' : 'false'}
            >
              <Badge tone={included ? 'success' : 'unavailable'}>
                {included ? 'Included' : 'Excluded'}
              </Badge>
              <span className="comparison-coverage__provider">
                {option.name}
                <ModelStatusBadge status={option.status} />
              </span>
              <span className="comparison-coverage__reason">{reason}</span>
            </li>
          ))}
        </ul>
      </Card>

      {loadingSnapshots ? (
        <StatePanel
          state="loading"
          title="Loading provider snapshots"
          description="Reading the selected public model snapshots for side-by-side comparison."
        />
      ) : insufficientProviders ? (
        <StatePanel
          state="unavailable"
          title={
            coverage.included.length < 2
              ? 'Add a second public model to compare'
              : 'Two loaded provider snapshots are needed to compare'
          }
          description={
            <>
              At least two enabled, configured providers that publish {metric.label} are required.
              {excludedReasons.length > 0
                ? ` Currently excluded: ${excludedReasons.join('; ')}.`
                : ''}{' '}
              Missing Capabilities stay unavailable and are never filled from another provider.
            </>
          }
          action={
            <ButtonLink href="#/models" onClick={(event) => {
              event.preventDefault();
              scrollToProviderCards();
            }}>
              Open Model Hub provider setup
            </ButtonLink>
          }
        />
      ) : (
        <>
          <section
            className="comparison-chart-section"
            aria-labelledby="comparison-chart-title"
          >
            <SectionHeader
              eyebrow="Observable Plot"
              title="Provider differences"
              titleId="comparison-chart-title"
              description="Compare provider values side by side. Differences are descriptive — models differ in inputs, training, and strength-state handling — not “correct vs. wrong”."
            />
            <ComparisonChart chart={chartData} metric={metric} />
          </section>

          <section
            className="comparison-table-section"
            aria-labelledby="comparison-table-title"
          >
            <SectionHeader
              eyebrow="Accessible data table"
              title="Values by provider"
              titleId="comparison-table-title"
              description="Every value keeps its provider's model version, sync date, and attribution. Missing values are marked N/A and are never interpolated, blended, or filled from another provider."
            />
            <div className="comparison-table__toolbar">
              <p className="comparison-table__count" role="status">
                {entity === 'team'
                  ? `${entities.length} of 32 teams shown.`
                  : `Showing ${displayedEntities.length} of ${entities.length} matching ${entity}s.`}
              </p>
              <div className="comparison-table__actions">
                {entity !== 'team' && entities.length > PLAYER_ROW_LIMIT && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAllPlayers((current) => !current)}
                  >
                    {showAllPlayers
                      ? `Show first ${PLAYER_ROW_LIMIT} ${entity}s`
                      : `Show all ${entities.length} ${entity}s`}
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={handleExportCsv}>
                  Export CSV
                </Button>
              </div>
            </div>
            <DataTable
              caption={`Model comparison for ${metric.label} across ${entityLabel.toLowerCase()}s`}
              columns={columns}
              rows={comparisonRows}
              getRowKey={(row) => row.entity.key}
              emptyState={
                <StatePanel
                  state="empty"
                  title={`No ${entity}s match`}
                  description={
                    search
                      ? `No ${entity}s match “${search}” in the current scope.`
                      : `No ${entity} records are available in the loaded provider snapshots.`
                  }
                />
              }
            />
          </section>
        </>
      )}
    </div>
  );
}
