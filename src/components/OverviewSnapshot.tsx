import { useMemo, type ReactNode } from 'react';
import { useTeamContext } from '../context/TeamContext';
import type { LeagueCoverage, LeagueAverageMetric, MetricResult } from '../lib/derivedAnalytics';
import {
  buildTeamOverview,
  formatFinishing,
  formatLeagueRank,
  formatPerGame,
  formatSignedValue,
  formatXgValue,
  TEAM_OVERVIEW_ROLLING_LABEL,
  type TeamOverview,
} from '../lib/teamOverview';
import { formatTeamPoints, formatTeamRecord } from '../lib/teamDirectory';
import ActiveModelCredit from './ActiveModelCredit';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Chip,
  Eyebrow,
  InlineAlert,
  MetricValue,
  ModelCredit,
  Sparkline,
  StatePanel,
  TeamLogo,
} from './ui';

function formatCoverage(denominator: LeagueCoverage): string {
  const base = denominator.complete
    ? `all ${denominator.expected} teams`
    : `${denominator.covered} of ${denominator.expected} teams`;
  const missing =
    !denominator.complete && denominator.missingTeamAbbrevs && denominator.missingTeamAbbrevs.length > 0
      ? ` · missing ${denominator.missingTeamAbbrevs.join(', ')}`
      : '';
  return `${base}${missing}`;
}

function CardCredit({ overview }: { overview: TeamOverview }) {
  const { metadata } = overview.analytics;
  return (
    <p className="overview-kpi-card__credit">
      Derived from{' '}
      <ModelCredit
        attribution={metadata.attribution}
        modelVersion={metadata.modelVersion}
        syncedAt={metadata.syncedAt}
      />
    </p>
  );
}

function XgShareDonut({ overview }: { overview: TeamOverview }) {
  const { xgFor, xgAgainst, xgShare } = overview.metrics;
  if (
    xgFor.value === null ||
    xgAgainst.value === null ||
    xgShare.value === null ||
    xgFor.value + xgAgainst.value <= 0
  ) {
    return null;
  }
  const forShare = xgFor.value / (xgFor.value + xgAgainst.value);
  const forPct = forShare * 100;
  const againstPct = 100 - forPct;
  const forLabel = formatXgValue(xgFor.value);
  const againstLabel = formatXgValue(xgAgainst.value);
  const label = `xG share donut: xG for ${forLabel} (${Math.round(forPct)}%), xG against ${againstLabel} (${Math.round(againstPct)}%)`;

  return (
    <svg className="overview-donut" viewBox="0 0 120 120" role="img" aria-label={label}>
      <circle
        className="overview-donut__track"
        cx="60"
        cy="60"
        r="44"
        fill="none"
        strokeWidth="16"
      />
      <circle
        className="overview-donut__segment overview-donut__segment--for"
        cx="60"
        cy="60"
        r="44"
        fill="none"
        strokeWidth="16"
        pathLength="100"
        strokeDasharray={`${forPct} ${againstPct}`}
        transform="rotate(-90 60 60)"
      />
      <circle
        className="overview-donut__segment overview-donut__segment--against"
        cx="60"
        cy="60"
        r="44"
        fill="none"
        strokeWidth="16"
        pathLength="100"
        strokeDasharray={`${againstPct} ${forPct}`}
        strokeDashoffset={-forPct}
        transform="rotate(-90 60 60)"
      />
    </svg>
  );
}

function ShareLegend({ overview }: { overview: TeamOverview }) {
  const rows = [
    { key: 'for', label: 'xG for', metric: overview.metrics.xgFor },
    { key: 'against', label: 'xG against', metric: overview.metrics.xgAgainst },
  ] as const;
  return (
    <dl className="overview-share-legend">
      {rows.map((row) => (
        <div className="overview-share-legend__row" key={row.key}>
          <dt>
            <span
              className={`overview-share-legend__swatch overview-share-legend__swatch--${row.key}`}
              aria-hidden="true"
            />
            {row.label}
          </dt>
          <dd title={row.metric.reason ?? undefined}>
            {row.metric.value === null ? '—' : formatXgValue(row.metric.value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function LeagueDelta({
  result,
  leagueAverage,
  lowerIsBetter,
}: {
  result: MetricResult<number>;
  leagueAverage: LeagueAverageMetric;
  lowerIsBetter?: boolean;
}) {
  if (result.value === null) {
    return (
      <p className="overview-kpi-note">
        {result.reason ?? 'Comparison with the league average is unavailable.'}
      </p>
    );
  }
  const value = result.value;
  const good = lowerIsBetter ? value < 0 : value > 0;
  const tone = value === 0 ? 'neutral' : good ? 'good' : 'bad';
  const badgeTone = tone === 'good' ? 'success' : tone === 'bad' ? 'danger' : 'neutral';
  const direction = value > 0 ? 'above' : value < 0 ? 'below' : 'at';
  return (
    <p className="overview-kpi-delta" data-tone={tone}>
      <Badge tone={badgeTone} className="overview-kpi-delta__value">
        {formatSignedValue(value, 2)}
      </Badge>
      <span className="overview-kpi-delta__text">
        {direction} league avg {leagueAverage.value === null ? '—' : formatPerGame(leagueAverage.value)}
      </span>
      <span className="overview-kpi-delta__coverage">
        ({formatCoverage(leagueAverage.denominator)})
      </span>
    </p>
  );
}

function SparklineBlock({
  result,
  gameCount,
  tone,
  labelPrefix,
  caption,
  formatValue,
}: {
  result: MetricResult<number[]>;
  gameCount: number;
  tone: 'accent' | 'secondary' | 'neutral';
  labelPrefix: string;
  caption: ReactNode;
  formatValue: (value: number) => string;
}) {
  if (result.value === null || result.value.length === 0) {
    return (
      <InlineAlert
        tone="warning"
        role="status"
        title="Sparkline unavailable"
        action={
          <ButtonLink href="#/models" variant="ghost" size="sm">
            Supported models
          </ButtonLink>
        }
      >
        {result.reason ?? 'No game-log values are available.'}
      </InlineAlert>
    );
  }
  const values = result.value;
  const first = values[0];
  const last = values[values.length - 1];
  const label = `${labelPrefix}: ${formatValue(first)} to ${formatValue(last)}`;
  return (
    <figure className="overview-kpi-sparkline">
      <Sparkline values={values} label={label} tone={tone} />
      <figcaption>
        {caption} · {gameCount} games
      </figcaption>
    </figure>
  );
}

function OverviewUnavailable({
  reason,
  activeModel,
  action,
}: {
  reason: ReactNode;
  activeModel: ReturnType<typeof useTeamContext>['activeModel'];
  action?: ReactNode;
}) {
  return (
    <div className="overview-snapshot-unavailable">
      <StatePanel
        state="unavailable"
        title="Team xG unavailable"
        description={reason}
        action={action}
      />
      {activeModel?.attribution && (
        <p className="overview-snapshot-unavailable__credit">
          Active model:{' '}
          <ModelCredit
            attribution={activeModel.attribution}
            modelVersion={activeModel.modelVersion}
            syncedAt={activeModel.syncedAt}
          />
        </p>
      )}
    </div>
  );
}

function KpiCard({
  overview,
  title,
  headingAdornment,
  children,
}: {
  overview: TeamOverview;
  title: string;
  headingAdornment?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card as="li" className="overview-kpi-card">
      <div className="overview-kpi-card__head">
        <Eyebrow as="h2" dot={false} className="overview-kpi-card__title">
          {title}
        </Eyebrow>
        {headingAdornment}
      </div>
      {children}
      <CardCredit overview={overview} />
    </Card>
  );
}

function KpiCards({ overview }: { overview: TeamOverview }) {
  const { metrics, leagueAverages, trends } = overview;
  return (
    <ul className="overview-kpi-grid" aria-label="Team KPI snapshot">
      <KpiCard overview={overview} title="xG share">
        <MetricValue
          result={metrics.xgShare}
          format={(value) => `${Math.round(value * 100)}%`}
          showMetadata={false}
          size="display"
        />
        <div className="overview-share-body">
          <XgShareDonut overview={overview} />
          <ShareLegend overview={overview} />
        </div>
      </KpiCard>

      <KpiCard overview={overview} title="xGF per game">
        <MetricValue
          result={metrics.xgForPerGame}
          format={formatPerGame}
          showMetadata={false}
          size="display"
        />
        <LeagueDelta
          result={metrics.xgForPerGameDelta}
          leagueAverage={leagueAverages.xgForPerGame}
        />
        <SparklineBlock
          result={trends.xgForRolling}
          gameCount={trends.gameCount}
          tone="accent"
          labelPrefix={`${TEAM_OVERVIEW_ROLLING_LABEL} xGF per game`}
          caption={`${TEAM_OVERVIEW_ROLLING_LABEL} average`}
          formatValue={formatPerGame}
        />
      </KpiCard>

      <KpiCard
        overview={overview}
        title="xGA per game"
        headingAdornment={<Badge tone="neutral">Lower is better</Badge>}
      >
        <MetricValue
          result={metrics.xgAgainstPerGame}
          format={formatPerGame}
          showMetadata={false}
          size="display"
        />
        <LeagueDelta
          result={metrics.xgAgainstPerGameDelta}
          leagueAverage={leagueAverages.xgAgainstPerGame}
          lowerIsBetter
        />
        <SparklineBlock
          result={trends.xgAgainstRolling}
          gameCount={trends.gameCount}
          tone="secondary"
          labelPrefix={`${TEAM_OVERVIEW_ROLLING_LABEL} xGA per game`}
          caption={`${TEAM_OVERVIEW_ROLLING_LABEL} average · lower is better`}
          formatValue={formatPerGame}
        />
      </KpiCard>

      <KpiCard overview={overview} title="Finishing">
        <p className="overview-kpi-definition">Official goals − provider xG</p>
        <MetricValue
          result={metrics.finishing}
          format={formatFinishing}
          showMetadata={false}
          size="display"
        />
        <SparklineBlock
          result={trends.finishingCumulative}
          gameCount={trends.gameCount}
          tone="neutral"
          labelPrefix="Cumulative game-log goals − xG"
          caption="Cumulative game-log"
          formatValue={formatFinishing}
        />
      </KpiCard>
    </ul>
  );
}

export default function OverviewSnapshot() {
  const {
    leagueStatus,
    leagueError,
    league,
    selectedTeam,
    directory,
    activeModel,
    activeModelOption,
    activeModelStatus,
    activeModelError,
    activeProviderSnapshot,
    retry,
  } = useTeamContext();

  const overview = useMemo(() => {
    if (
      leagueStatus !== 'ready' ||
      !league ||
      !selectedTeam ||
      activeModelStatus !== 'ready' ||
      !activeModel?.valuesAvailable ||
      !activeProviderSnapshot
    ) {
      return null;
    }
    return buildTeamOverview(league, selectedTeam, activeProviderSnapshot);
  }, [
    leagueStatus,
    league,
    selectedTeam,
    activeModelStatus,
    activeModel,
    activeProviderSnapshot,
  ]);

  if (leagueStatus === 'loading') {
    return (
      <section className="overview-snapshot" aria-label="Team overview">
        <div className="container">
          <StatePanel
            state="loading"
            title="Loading team overview"
            description="Reading the league snapshot, selected team, and active public model."
          />
        </div>
      </section>
    );
  }

  if (leagueStatus === 'error' || !league) {
    return (
      <section className="overview-snapshot" aria-label="Team overview">
        <div className="container">
          <StatePanel
            state="error"
            title="Team overview unavailable"
            description={leagueError ?? 'The league snapshot could not be loaded.'}
            action={
              <Button size="sm" onClick={retry}>
                Retry snapshot
              </Button>
            }
          />
        </div>
      </section>
    );
  }

  if (!selectedTeam) {
    return (
      <section className="overview-snapshot" aria-label="Team overview">
        <div className="container">
          <StatePanel
            state="loading"
            title="Selecting team"
            description="Resolving the selected team from the league snapshot."
          />
        </div>
      </section>
    );
  }

  const headerModel = activeModel ?? (activeModelOption
    ? {
        name: activeModelOption.name,
        attribution: activeModelOption.attribution,
        modelVersion: activeModelOption.modelVersion,
        syncedAt: activeModelOption.syncedAt ?? '',
      }
    : null);
  const headerStatus =
    activeModelStatus === 'loading'
      ? 'loading'
      : activeModelStatus === 'error'
        ? 'error'
        : 'ready';

  let metricsContent: ReactNode;
  if (activeModelStatus === 'loading') {
    metricsContent = (
      <StatePanel
        state="loading"
        title="Loading active-model snapshot"
        description={`Loading ${activeModel?.name ?? headerModel?.name ?? 'the active public model'} team xG values.`}
      />
    );
  } else if (activeModelStatus === 'error') {
    metricsContent = (
      <StatePanel
        state="error"
        title="Active model snapshot unavailable"
        description={
          activeModelError ?? 'The active public model snapshot could not be loaded.'
        }
        action={
          <div className="overview-snapshot-actions">
            <Button size="sm" onClick={retry}>
              Retry snapshot
            </Button>
            <ButtonLink href="#/models" variant="ghost" size="sm">
              Open Model Hub
            </ButtonLink>
          </div>
        }
      />
    );
  } else if (!overview) {
    const reason =
      activeModel && !activeModel.supportsTeamXg
        ? `${activeModel.name} does not publish team xG data (team capability unavailable). Values are not filled from another model.`
        : activeModel
          ? `${activeModel.name} team xG values are unavailable for this snapshot.`
          : 'No active team-capable public model is selected.';
    metricsContent = (
      <OverviewUnavailable
        reason={reason}
        activeModel={activeModel}
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else {
    metricsContent = <KpiCards overview={overview} />;
  }

  return (
    <section className="overview-snapshot" aria-label="Team overview">
      <div className="container">
        <header className="overview-team-header">
          <div className="overview-team-header__main">
            <TeamLogo
              abbr={selectedTeam.team.abbrev}
              name={selectedTeam.team.name}
              src={selectedTeam.team.logos.light}
              size="lg"
              className="overview-team-header__logo"
            />
            <div className="overview-team-header__copy">
              <Eyebrow className="overview-team-header__eyebrow">Team overview</Eyebrow>
              <h1 id="overview-team-title" className="overview-team-header__name">
                {selectedTeam.team.name}
              </h1>
              <dl className="overview-team-facts">
                <div className="overview-team-fact">
                  <dt>Record</dt>
                  <dd>{formatTeamRecord(selectedTeam.standings)}</dd>
                </div>
                <div className="overview-team-fact">
                  <dt>Points</dt>
                  <dd>{formatTeamPoints(selectedTeam.standings)}</dd>
                </div>
                <div className="overview-team-fact">
                  <dt>League rank</dt>
                  <dd>
                    {formatLeagueRank(
                      selectedTeam.standings.leagueSequence,
                      league.teams.length,
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
          <div className="overview-team-header__side">
            <Chip dot>League snapshot · {directory?.snapshotDate ?? league.snapshotDate}</Chip>
            {headerModel ? (
              <ActiveModelCredit
                className="overview-team-header__model"
                name={headerModel.name}
                attribution={headerModel.attribution}
                modelVersion={headerModel.modelVersion}
                syncedAt={headerModel.syncedAt}
                status={headerStatus}
              />
            ) : (
              <p className="dd-active-model overview-team-header__model">
                No active public model selected.
              </p>
            )}
          </div>
        </header>
        {metricsContent}
      </div>
    </section>
  );
}
