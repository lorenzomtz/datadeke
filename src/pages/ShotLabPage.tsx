import { useEffect, useMemo, useState } from 'react';
import ActiveModelCredit from '../components/ActiveModelCredit';
import CapabilityGate from '../components/CapabilityGate';
import PageScaffold from '../components/PageScaffold';
import ShotLogPanel from '../components/ShotLogPanel';
import ShotMapPanel, { type ShotMapDatesStatus } from '../components/ShotMap';
import ShotPeriodChart from '../components/ShotPeriodChart';
import ShotSummaryPanel from '../components/ShotSummaryPanel';
import TopShootersPanel from '../components/TopShootersPanel';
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
import { useTeamProviderData } from '../hooks/useTeamProviderData';
import { usePlayerIndex } from '../hooks/usePlayerIndex';
import { snapshotMetadata } from '../lib/derivedAnalytics';
import { buildShotMapGameDates } from '../lib/shotMap';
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
  SHOT_LAB_SITUATION_SUMMARY_LABELS,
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
  const { leagueStatus, selectedTeam, loadTeamPayload } = useTeamContext();
  const {
    status: teamDataStatus,
    snapshot: teamSnapshot,
    error: teamDataError,
    retry: retryTeamData,
  } = useTeamProviderData();
  const { players, status: playerIndexStatus } = usePlayerIndex();
  const [filters, setFilters] = useTeamScopedState<ShotLabFilters>(() => ({
    ...SHOT_LAB_DEFAULT_FILTERS,
  }));
  const [shooterQuery, setShooterQuery] = useTeamScopedState('');
  const [datesReload, setDatesReload] = useState(0);
  const [datesState, setDatesState] = useState<{
    teamAbbrev: string | null;
    status: ShotMapDatesStatus;
    dates: Map<number, string>;
    error: string | null;
  }>({
    teamAbbrev: null,
    status: 'idle',
    dates: new Map(),
    error: null,
  });

  const teamAbbrev = selectedTeam?.team.abbrev ?? null;

  useEffect(() => {
    if (!teamAbbrev || leagueStatus !== 'ready') {
      setDatesState({
        teamAbbrev: null,
        status: 'idle',
        dates: new Map(),
        error: null,
      });
      return;
    }
    const controller = new AbortController();
    setDatesState({
      teamAbbrev,
      status: 'loading',
      dates: new Map(),
      error: null,
    });
    loadTeamPayload(teamAbbrev, controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) {
          return;
        }
        setDatesState({
          teamAbbrev,
          status: 'ready',
          dates: buildShotMapGameDates(payload?.games),
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setDatesState({
          teamAbbrev,
          status: 'error',
          dates: new Map(),
          error: error instanceof Error ? error.message : String(error),
        });
      });
    return () => controller.abort();
  }, [datesReload, leagueStatus, loadTeamPayload, teamAbbrev]);

  const metadata = useMemo(
    () => (teamSnapshot ? snapshotMetadata(teamSnapshot) : null),
    [teamSnapshot],
  );

  const perspectiveOptions = useMemo(
    () =>
      teamAbbrev &&
      teamSnapshot &&
      teamDataStatus === 'ready' &&
      playerIndexStatus === 'ready'
        ? buildShotLabShooterOptions(
            teamSnapshot.shots,
            teamAbbrev,
            filters.perspective,
            players,
          )
        : [],
    [
      filters.perspective,
      playerIndexStatus,
      players,
      teamAbbrev,
      teamDataStatus,
      teamSnapshot,
    ],
  );
  const filteredShots = useMemo(
    () =>
      teamAbbrev &&
      teamSnapshot &&
      teamDataStatus === 'ready' &&
      playerIndexStatus === 'ready'
        ? filterShotLabShots(teamSnapshot.shots, teamAbbrev, filters)
        : [],
    [
      filters,
      playerIndexStatus,
      teamAbbrev,
      teamDataStatus,
      teamSnapshot,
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

  if (teamDataStatus === 'error') {
    return (
      <StatePanel
        className="shot-lab-state"
        state="error"
        title="Shot Lab unavailable"
        description={teamDataError ?? 'Active-model shot attempts could not be loaded.'}
        action={
          <Button size="sm" onClick={retryTeamData}>
            Retry shot data
          </Button>
        }
      />
    );
  }

  if (
    leagueStatus !== 'ready' ||
    !selectedTeam ||
    teamDataStatus !== 'ready' ||
    !teamSnapshot ||
    !metadata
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

  const activeTeamAbbrev = selectedTeam.team.abbrev;
  const datesForTeam =
    datesState.teamAbbrev === activeTeamAbbrev ? datesState : null;
  const datesStatus: ShotMapDatesStatus = datesForTeam?.status ?? 'loading';
  const gameDates =
    datesForTeam?.status === 'ready' ? datesForTeam.dates : null;
  const datesError = datesForTeam?.error ?? null;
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
            ? `Showing ${SHOT_LAB_SHOOTER_OPTION_LIMIT} of ${matchCount} matching shooters.`
            : `${matchCount} matching ${matchCount === 1 ? 'shooter' : 'shooters'}.`;
    } else if (perspectiveOptions.length > SHOT_LAB_SHOOTER_OPTION_LIMIT) {
      shooterHint = `Showing ${SHOT_LAB_SHOOTER_OPTION_LIMIT} of ${perspectiveOptions.length} shooters. Search to find more.`;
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

  return (
    <div className="shot-lab__workspace">
      <Card className="shot-lab__controls-card">
        <SectionHeader
          className="shot-lab__header"
          title={`${selectedTeam.team.name} · ${
            SHOT_LAB_PERSPECTIVE_LABELS[filters.perspective]
          }`}
          titleId="shot-lab-filters-title"
          actions={
            <>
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
              <Button
                variant="ghost"
                size="sm"
                disabled={resetDisabled}
                onClick={handleReset}
              >
                Reset filters
              </Button>
            </>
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
        </form>
        <p
          className="sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-label="Current Shot Lab selection"
        >
          {summary}
        </p>
      </Card>

      <ShotSummaryPanel
        shots={filteredShots}
        metadata={metadata}
        selection={{
          teamName: selectedTeam.team.name,
          teamAbbrev: selectedTeam.team.abbrev,
          perspective: filters.perspective,
          perspectiveLabel: SHOT_LAB_PERSPECTIVE_LABELS[filters.perspective],
          situationLabel: SHOT_LAB_SITUATION_SUMMARY_LABELS[filters.situation],
          periodLabel: SHOT_LAB_PERIOD_LABELS[filters.period],
          shooterLabel: selectedShooter?.label ?? null,
        }}
      />

      <ShotPeriodChart
        shots={filteredShots}
        perspective={filters.perspective}
        perspectiveLabel={SHOT_LAB_PERSPECTIVE_LABELS[filters.perspective]}
        teamName={selectedTeam.team.name}
        periodFilter={filters.period}
        metadata={metadata}
      />

      <TopShootersPanel
        shots={filteredShots}
        players={players}
        perspective={filters.perspective}
        perspectiveLabel={SHOT_LAB_PERSPECTIVE_LABELS[filters.perspective]}
        selectedTeamName={selectedTeam.team.name}
        selectedTeamAbbrev={selectedTeam.team.abbrev}
        metadata={metadata}
      />

      <ShotMapPanel
        shots={filteredShots}
        teamName={selectedTeam.team.name}
        perspectiveLabel={SHOT_LAB_PERSPECTIVE_LABELS[filters.perspective]}
        metadata={metadata}
        players={players}
        gameDates={gameDates}
        datesStatus={datesStatus}
        viewMode={filters.viewMode}
        datesError={datesError}
        onRetryDates={() => setDatesReload((version) => version + 1)}
      />

      <ShotLogPanel
        shots={filteredShots}
        players={players}
        metadata={metadata}
      />
    </div>
  );
}

export default function ShotLabPage() {
  const { activeModel, activeModelOption } = useTeamContext();
  const modelCredit = activeModel ?? activeModelOption;
  return (
    <PageScaffold page="shotLab">
      {modelCredit && (
        <ActiveModelCredit
          className="shot-lab__credit shot-lab__page-credit"
          name={modelCredit.name}
          attribution={modelCredit.attribution}
          modelVersion={modelCredit.modelVersion}
          syncedAt={modelCredit.syncedAt}
          status="ready"
        />
      )}
      <CapabilityGate capability="shotLevel" title="Shot Lab unavailable">
        <ShotLabWorkspace />
      </CapabilityGate>
    </PageScaffold>
  );
}
