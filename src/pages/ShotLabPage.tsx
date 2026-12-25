import { useMemo } from 'react';
import ActiveModelCredit from '../components/ActiveModelCredit';
import CapabilityGate from '../components/CapabilityGate';
import PageScaffold from '../components/PageScaffold';
import {
  Button,
  Card,
  Chip,
  SearchField,
  SectionHeader,
  SegmentedControl,
  SelectField,
  StatePanel,
} from '../components/ui';
import { useTeamContext, useTeamScopedState } from '../context/TeamContext';
import { usePlayerIndex } from '../hooks/usePlayerIndex';
import {
  ALL_SHOOTERS,
  SHOT_LAB_DEFAULT_FILTERS,
  SHOT_LAB_PERIODS,
  SHOT_LAB_PERIOD_LABELS,
  SHOT_LAB_PERSPECTIVES,
  SHOT_LAB_PERSPECTIVE_LABELS,
  SHOT_LAB_SHOOTER_OPTION_LIMIT,
  SHOT_LAB_SHOOTER_SEARCH_THRESHOLD,
  SHOT_LAB_SITUATIONS,
  SHOT_LAB_SITUATION_LABELS,
  SHOT_LAB_VIEW_MODES,
  SHOT_LAB_VIEW_MODE_LABELS,
  buildShotLabShooterOptions,
  filterShotLabShooterOptions,
  filterShotLabShots,
  formatShotLabAttemptCount,
  isDefaultShotLabFilters,
  type ShotLabFilters,
  type ShotLabPeriod,
  type ShotLabPerspective,
  type ShotLabSituation,
  type ShotLabViewMode,
} from '../lib/shotLabFilters';

function ShotLabWorkspace() {
  const {
    leagueStatus,
    selectedTeam,
    activeModel,
    activeModelOption,
    activeModelStatus,
    activeProviderSnapshot,
  } = useTeamContext();
  const { players, status: playerIndexStatus } = usePlayerIndex();
  const [filters, setFilters] = useTeamScopedState<ShotLabFilters>(() => ({
    ...SHOT_LAB_DEFAULT_FILTERS,
  }));
  const [shooterQuery, setShooterQuery] = useTeamScopedState('');

  const teamAbbrev = selectedTeam?.team.abbrev ?? null;
  const perspectiveOptions = useMemo(
    () =>
      teamAbbrev &&
      activeProviderSnapshot &&
      playerIndexStatus === 'ready'
        ? buildShotLabShooterOptions(
            activeProviderSnapshot.shots,
            teamAbbrev,
            filters.perspective,
            players,
          )
        : [],
    [
      activeProviderSnapshot,
      filters.perspective,
      playerIndexStatus,
      players,
      teamAbbrev,
    ],
  );
  const filteredShots = useMemo(
    () =>
      teamAbbrev && activeProviderSnapshot && playerIndexStatus === 'ready'
        ? filterShotLabShots(activeProviderSnapshot.shots, teamAbbrev, filters)
        : [],
    [
      activeProviderSnapshot,
      filters,
      playerIndexStatus,
      teamAbbrev,
    ],
  );

  const showShooterSearch =
    perspectiveOptions.length > SHOT_LAB_SHOOTER_SEARCH_THRESHOLD;
  const matchingShooterOptions = useMemo(
    () =>
      showShooterSearch
        ? filterShotLabShooterOptions(perspectiveOptions, shooterQuery)
        : perspectiveOptions,
    [perspectiveOptions, shooterQuery, showShooterSearch],
  );
  const visibleShooterOptions = useMemo(() => {
    const limited = matchingShooterOptions.slice(
      0,
      SHOT_LAB_SHOOTER_OPTION_LIMIT,
    );
    const selected = perspectiveOptions.find(
      (option) => option.key === filters.shooter,
    );
    return selected && !limited.some((option) => option.key === selected.key)
      ? [selected, ...limited]
      : limited;
  }, [filters.shooter, matchingShooterOptions, perspectiveOptions]);

  if (
    leagueStatus !== 'ready' ||
    !selectedTeam ||
    activeModelStatus !== 'ready' ||
    !activeProviderSnapshot
  ) {
    return (
      <StatePanel
        className="shot-lab-state"
        state="loading"
        title="Loading Shot Lab"
        description="Reading active-model shot attempts and the selected team’s shot data."
      />
    );
  }

  if (playerIndexStatus !== 'ready') {
    return (
      <StatePanel
        className="shot-lab-state"
        state="loading"
        title="Loading Shot Lab"
        description="Reading active-model shot attempts and shooter identities."
      />
    );
  }

  const attemptLabel = formatShotLabAttemptCount(filteredShots.length);
  const resetDisabled =
    isDefaultShotLabFilters(filters) && shooterQuery.trim() === '';
  const selectedShooter =
    filters.shooter === ALL_SHOOTERS
      ? null
      : perspectiveOptions.find((option) => option.key === filters.shooter) ??
        null;
  const shooterSummary =
    filters.shooter === ALL_SHOOTERS
      ? 'All shooters'
      : selectedShooter?.label ?? 'Unknown shooter';
  const summary = `${selectedTeam.team.name} · ${
    SHOT_LAB_PERSPECTIVE_LABELS[filters.perspective]
  } · ${SHOT_LAB_SITUATION_LABELS[filters.situation]} · ${
    SHOT_LAB_PERIOD_LABELS[filters.period]
  } · ${shooterSummary} · ${SHOT_LAB_VIEW_MODE_LABELS[filters.viewMode]} view`;

  let shooterHint: string | undefined;
  if (showShooterSearch) {
    if (shooterQuery.trim()) {
      const matchCount = matchingShooterOptions.length;
      shooterHint =
        matchCount === 0
          ? `No shooters match “${shooterQuery.trim()}”.`
          : matchCount > SHOT_LAB_SHOOTER_OPTION_LIMIT
            ? `Showing top ${SHOT_LAB_SHOOTER_OPTION_LIMIT} of ${matchCount} matching shooters.`
            : `${matchCount} matching ${matchCount === 1 ? 'shooter' : 'shooters'}.`;
    } else if (perspectiveOptions.length > SHOT_LAB_SHOOTER_OPTION_LIMIT) {
      shooterHint = `Showing top ${SHOT_LAB_SHOOTER_OPTION_LIMIT} of ${perspectiveOptions.length} shooters by attempts. Search to find more.`;
    } else {
      shooterHint = `${perspectiveOptions.length} shooters sorted by attempts.`;
    }
  }

  const shooterSelectOptions = [
    { value: ALL_SHOOTERS, label: 'All shooters' },
    ...visibleShooterOptions.map((option) => ({
      value: option.key,
      label: option.label,
    })),
  ];

  const handlePerspectiveChange = (value: string) => {
    setFilters((current) => ({
      ...current,
      perspective: value as ShotLabPerspective,
      shooter: ALL_SHOOTERS,
    }));
    setShooterQuery('');
  };

  const handleReset = () => {
    setFilters({ ...SHOT_LAB_DEFAULT_FILTERS });
    setShooterQuery('');
  };

  const modelCredit = activeModel ?? activeModelOption;

  return (
    <div className="shot-lab__workspace">
      <Card className="shot-lab__controls-card">
        <SectionHeader
          className="shot-lab__header"
          eyebrow="Shot-level filters"
          title={`${selectedTeam.team.name} · ${
            SHOT_LAB_PERSPECTIVE_LABELS[filters.perspective]
          }`}
          titleId="shot-lab-filters-title"
          description="Filter active-model shot attempts by perspective, situation, period, shooter, and visualization view."
          actions={
            <Chip
              dot
              role="status"
              aria-live="polite"
              aria-atomic="true"
              aria-label="Filtered attempt count"
              className="shot-lab__attempt-pill"
            >
              {attemptLabel}
            </Chip>
          }
        />
        <form
          className="shot-lab__controls"
          aria-label="Shot Lab filters"
          onSubmit={(event) => event.preventDefault()}
        >
          <SegmentedControl
            className="shot-lab__control"
            label="Perspective"
            name="shot-lab-perspective"
            options={SHOT_LAB_PERSPECTIVES.map((perspective) => ({
              value: perspective,
              label: SHOT_LAB_PERSPECTIVE_LABELS[perspective],
            }))}
            value={filters.perspective}
            onChange={handlePerspectiveChange}
          />
          <SelectField
            className="shot-lab__control"
            label="Situation"
            value={filters.situation}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                situation: event.target.value as ShotLabSituation,
              }))
            }
            options={SHOT_LAB_SITUATIONS.map((situation) => ({
              value: situation,
              label: SHOT_LAB_SITUATION_LABELS[situation],
            }))}
          />
          <SelectField
            className="shot-lab__control"
            label="Period"
            value={filters.period}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                period: event.target.value as ShotLabPeriod,
              }))
            }
            options={SHOT_LAB_PERIODS.map((period) => ({
              value: period,
              label: SHOT_LAB_PERIOD_LABELS[period],
            }))}
          />
          <div className="shot-lab__shooter-field">
            <SelectField
              label="Shooter"
              value={filters.shooter}
              hint={shooterHint}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  shooter: event.target.value,
                }))
              }
              options={shooterSelectOptions}
            />
            {showShooterSearch && (
              <SearchField
                className="shot-lab__shooter-search"
                label="Search shooters"
                placeholder="Name or team"
                value={shooterQuery}
                onChange={(event) => setShooterQuery(event.target.value)}
              />
            )}
          </div>
          <SegmentedControl
            className="shot-lab__control"
            label="View"
            name="shot-lab-view"
            options={SHOT_LAB_VIEW_MODES.map((viewMode) => ({
              value: viewMode,
              label: SHOT_LAB_VIEW_MODE_LABELS[viewMode],
            }))}
            value={filters.viewMode}
            onChange={(value) =>
              setFilters((current) => ({
                ...current,
                viewMode: value as ShotLabViewMode,
              }))
            }
          />
          <div className="shot-lab__actions">
            <Button
              variant="ghost"
              size="sm"
              disabled={resetDisabled}
              onClick={handleReset}
            >
              Reset filters
            </Button>
          </div>
        </form>
        <p className="shot-lab__summary" aria-label="Current Shot Lab selection">
          {summary}
        </p>
        {modelCredit && (
          <ActiveModelCredit
            className="shot-lab__credit"
            name={modelCredit.name}
            attribution={modelCredit.attribution}
            modelVersion={modelCredit.modelVersion}
            syncedAt={modelCredit.syncedAt}
            status="ready"
          />
        )}
      </Card>

      <Card
        as="section"
        tone="subtle"
        className="shot-lab__panel-placeholder"
        aria-labelledby="shot-lab-panels-title"
      >
        <SectionHeader
          className="shot-lab__panel-head"
          eyebrow="Workspace panels"
          title="Filtered shot workspace"
          titleId="shot-lab-panels-title"
          description="Shot map, xG heat map, summary, period chart, top shooters, and shot log panels render from this filtered active-model shot set."
        />
        {filteredShots.length === 0 ? (
          <StatePanel
            className="shot-lab__empty-state"
            state="empty"
            title="No shots match these filters"
            description="Adjust perspective, situation, period, or shooter to see attempts."
          />
        ) : (
          <p className="shot-lab__panel-note">
            {attemptLabel} match the current filters and are ready for the Shot Lab
            workspace panels.
          </p>
        )}
      </Card>
    </div>
  );
}

export default function ShotLabPage() {
  return (
    <PageScaffold page="shotLab" eyebrow="Shot Lab workspace">
      <CapabilityGate capability="shotLevel" title="Shot Lab unavailable">
        <ShotLabWorkspace />
      </CapabilityGate>
    </PageScaffold>
  );
}
