import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { areaY, dot, lineY, plot, text } from '@observablehq/plot';
import { useTeamContext } from '../context/TeamContext';
import {
  TREND_MODES,
  buildTeamTrends,
  buildTrendChartGeometry,
  formatTrendDate,
  formatTrendMode,
  formatTrendResult,
  nearestTrendPointIndex,
  trendPointValue,
  trendPointX,
  trendPointY,
  type TeamTrendPoint,
  type TeamTrends,
  type TrendChartGeometry,
  type TrendMode,
} from '../lib/teamTrends';
import { formatPerGame } from '../lib/teamOverview';
import { formatXgShare as formatShare } from '../lib/teamDirectory';
import type { TeamPayload } from '../types/data';
import ActiveModelCredit from './ActiveModelCredit';
import CapabilityGate from './CapabilityGate';
import {
  Button,
  ButtonLink,
  Card,
  ChartTooltip,
  DataTable,
  MetricValue,
  SectionHeader,
  SegmentedControl,
  StatePanel,
  type DataTableColumn,
} from './ui';

const TREND_TOOLTIP_WIDTH = 230;
const TREND_TOOLTIP_HALF_HEIGHT = 80;
const TREND_TOOLTIP_GAP = 12;
const TREND_TOOLTIP_EDGE = 8;
const TREND_TOOLTIP_STYLE = {
  '--trend-tooltip-width': `${TREND_TOOLTIP_WIDTH}px`,
  '--trend-tooltip-edge': `${TREND_TOOLTIP_EDGE}px`,
} as CSSProperties;

interface TeamPayloadState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  payload: TeamPayload | null;
  error: string | null;
}

function useChartWidth() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }
    const measure = () => {
      const next = element.clientWidth;
      if (next > 0) {
        setWidth(next);
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  return { containerRef, width };
}

function describeTrendPoint(point: TeamTrends['points'][number], mode: TrendMode): string {
  const modeLabel = formatTrendMode(mode);
  const matchup = `${point.isHome ? 'vs' : 'at'} ${point.opponentName}`;
  return `${formatTrendDate(point.date)} ${matchup}. Result ${formatTrendResult(point)}. ${modeLabel} xGF ${formatPerGame(
    trendPointValue(point, mode, 'xgFor'),
  )}, xGA ${formatPerGame(trendPointValue(point, mode, 'xgAgainst'))}.`;
}

function tooltipPosition(
  point: TeamTrends['points'][number],
  mode: TrendMode,
  geometry: TrendChartGeometry,
): { left: string; top: string; placement: 'right' | 'left' | 'inside' } {
  const x = trendPointX(point.date, geometry);
  const y = Math.min(
    trendPointY(trendPointValue(point, mode, 'xgFor'), geometry),
    trendPointY(trendPointValue(point, mode, 'xgAgainst'), geometry),
  );
  const tooltipWidth = Math.min(
    TREND_TOOLTIP_WIDTH,
    geometry.width - TREND_TOOLTIP_EDGE * 2,
  );
  const maxTop = Math.max(
    TREND_TOOLTIP_EDGE,
    geometry.height - TREND_TOOLTIP_HALF_HEIGHT * 2 - TREND_TOOLTIP_EDGE,
  );
  const topEdge = Math.min(
    Math.max(y - TREND_TOOLTIP_HALF_HEIGHT, TREND_TOOLTIP_EDGE),
    maxTop,
  );
  const rightLeft = x + TREND_TOOLTIP_GAP;
  const leftLeft = x - TREND_TOOLTIP_GAP - tooltipWidth;

  let left = x - tooltipWidth / 2;
  let placement: 'right' | 'left' | 'inside' = 'inside';
  if (rightLeft + tooltipWidth <= geometry.width - TREND_TOOLTIP_EDGE) {
    left = rightLeft;
    placement = 'right';
  } else if (leftLeft >= TREND_TOOLTIP_EDGE) {
    left = leftLeft;
    placement = 'left';
  } else {
    left = Math.min(
      Math.max(left, TREND_TOOLTIP_EDGE),
      Math.max(TREND_TOOLTIP_EDGE, geometry.width - tooltipWidth - TREND_TOOLTIP_EDGE),
    );
  }

  return {
    left: `${(left / geometry.width) * 100}%`,
    top: `${(topEdge / geometry.height) * 100}%`,
    placement,
  };
}

function TrendChartBody({
  trends,
  teamName,
  mode,
}: {
  trends: TeamTrends;
  teamName: string;
  mode: TrendMode;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const instructionsId = useId();
  const { containerRef: plotContainerRef, width: plotWidth } = useChartWidth();
  const surfaceRef = useRef<HTMLDivElement>(null);
  const points = trends.points;
  const geometry = useMemo(
    () => buildTrendChartGeometry(points, mode, plotWidth),
    [mode, plotWidth, points],
  );

  useEffect(() => {
    setActiveIndex(null);
  }, [points]);

  useEffect(() => {
    if (activeIndex !== null && activeIndex >= points.length) {
      setActiveIndex(null);
    }
  }, [activeIndex, points.length]);

  useEffect(() => {
    const container = plotContainerRef.current;
    if (!container) {
      return;
    }
    const chartRows = points.map((point) => ({
      ...point,
      dateValue: new Date(`${point.date}T00:00:00Z`),
      xgFor: trendPointValue(point, mode, 'xgFor'),
      xgAgainst: trendPointValue(point, mode, 'xgAgainst'),
    }));
    const lastRow = chartRows[chartRows.length - 1];
    const element = plot({
      figure: false,
      width: geometry.width,
      height: geometry.height,
      marginLeft: geometry.margin.left,
      marginRight: geometry.margin.right,
      marginTop: geometry.margin.top,
      marginBottom: geometry.margin.bottom,
      className: 'trend-chart__svg',
      ariaLabel: `Expected-goals trend for ${teamName}: ${formatTrendMode(mode)} xGF and xGA per game`,
      ariaDescription: `Derived from ${trends.metadata.attribution.text}, model ${trends.metadata.modelVersion}, synced ${trends.metadata.syncedAt}. Hover or focus the chart to inspect a game; use Left and Right arrows to step through games.`,
      style: {
        background: 'transparent',
        color: 'var(--dd-ink)',
        fontFamily: 'var(--dd-font-sans)',
      },
      x: {
        domain: geometry.xScale.domain(),
        label: 'Game date',
        grid: true,
      },
      y: {
        domain: geometry.yScale.domain(),
        label: 'xG per game',
        grid: true,
      },
      marks: [
        areaY(chartRows, {
          x: 'dateValue',
          y: 'xgFor',
          fill: 'var(--dd-chart-1)',
          fillOpacity: 0.14,
          curve: 'monotone-x',
        }),
        areaY(chartRows, {
          x: 'dateValue',
          y: 'xgAgainst',
          fill: 'var(--dd-chart-2)',
          fillOpacity: 0.12,
          curve: 'monotone-x',
        }),
        lineY(chartRows, {
          x: 'dateValue',
          y: 'xgFor',
          stroke: 'var(--dd-chart-1)',
          strokeWidth: 2.5,
          curve: 'monotone-x',
        }),
        lineY(chartRows, {
          x: 'dateValue',
          y: 'xgAgainst',
          stroke: 'var(--dd-chart-2)',
          strokeWidth: 2.5,
          strokeDasharray: '6 4',
          curve: 'monotone-x',
        }),
        dot([lastRow], {
          x: 'dateValue',
          y: 'xgFor',
          fill: 'var(--dd-chart-1)',
          stroke: 'var(--dd-surface)',
          strokeWidth: 2,
          r: 5,
        }),
        dot([lastRow], {
          x: 'dateValue',
          y: 'xgAgainst',
          fill: 'var(--dd-chart-2)',
          stroke: 'var(--dd-surface)',
          strokeWidth: 2,
          r: 5,
          symbol: 'square',
        }),
        text([lastRow], {
          x: 'dateValue',
          y: 'xgFor',
          text: () => 'xGF',
          dx: -8,
          dy: -8,
          textAnchor: 'end',
          fill: 'var(--dd-chart-1)',
          fontFamily: 'var(--dd-font-mono)',
          fontSize: 10,
        }),
        text([lastRow], {
          x: 'dateValue',
          y: 'xgAgainst',
          text: () => 'xGA',
          dx: -8,
          dy: 14,
          textAnchor: 'end',
          fill: 'var(--dd-chart-2)',
          fontFamily: 'var(--dd-font-mono)',
          fontSize: 10,
        }),
      ],
    }) as SVGSVGElement;
    element.setAttribute('role', 'img');
    element.classList.add('trend-chart__svg');
    container.replaceChildren(element);
    return () => container.replaceChildren();
  }, [geometry, mode, plotContainerRef, points, teamName, trends.metadata]);

  const activePoint = activeIndex !== null ? points[activeIndex] ?? null : null;
  const activeValues = activePoint
    ? {
        xgFor: trendPointValue(activePoint, mode, 'xgFor'),
        xgAgainst: trendPointValue(activePoint, mode, 'xgAgainst'),
      }
    : null;
  const activePosition =
    activePoint && activeValues
      ? {
          x: trendPointX(activePoint.date, geometry),
          yFor: trendPointY(activeValues.xgFor, geometry),
          yAgainst: trendPointY(activeValues.xgAgainst, geometry),
        }
      : null;
  const placement = activePoint ? tooltipPosition(activePoint, mode, geometry) : null;

  const handlePointer = (event: PointerEvent<HTMLDivElement>) => {
    const surface = surfaceRef.current;
    if (!surface) {
      return;
    }
    const rect = surface.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const pointerX = ((event.clientX - rect.left) / rect.width) * geometry.width;
    setActiveIndex(nearestTrendPointIndex(points, pointerX, geometry));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (points.length === 0) {
      return;
    }
    const lastIndex = points.length - 1;
    let next = activeIndex ?? lastIndex;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = Math.max(0, next - 1);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = Math.min(lastIndex, next + 1);
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = lastIndex;
    } else if (event.key === 'Escape') {
      setActiveIndex(null);
      return;
    } else {
      return;
    }
    event.preventDefault();
    setActiveIndex(next);
  };

  const columns: DataTableColumn<TeamTrendPoint>[] = [
    { key: 'date', header: 'Date', render: (point) => formatTrendDate(point.date) },
    {
      key: 'opponent',
      header: 'Opponent',
      render: (point) => `${point.isHome ? 'vs' : 'at'} ${point.opponentName}`,
      priority: 'secondary',
    },
    { key: 'result', header: 'Result', render: (point) => formatTrendResult(point) },
    {
      key: 'xgFor',
      header: `xGF (${formatTrendMode(mode)})`,
      render: (point) => formatPerGame(trendPointValue(point, mode, 'xgFor')),
    },
    {
      key: 'xgAgainst',
      header: `xGA (${formatTrendMode(mode)})`,
      render: (point) => formatPerGame(trendPointValue(point, mode, 'xgAgainst')),
    },
  ];

  const summaryItems = [
    {
      key: 'last-five-xgf',
      label: 'Last 5 xGF',
      result: trends.summary.lastFiveXgFor,
      format: formatPerGame,
    },
    {
      key: 'last-five-xga',
      label: 'Last 5 xGA',
      result: trends.summary.lastFiveXgAgainst,
      format: formatPerGame,
    },
    {
      key: 'last-ten-share',
      label: 'Last 10 xG share',
      result: trends.summary.lastTenXgShare,
      format: formatShare,
    },
    {
      key: 'attempts-per-game',
      label: 'Attempts / game',
      result: trends.summary.attemptsPerGame,
      format: formatPerGame,
    },
  ];

  return (
    <>
      <figure className="trend-chart" style={TREND_TOOLTIP_STYLE}>
        <div className="trend-chart__plot-frame">
          <div ref={plotContainerRef} className="trend-chart__plot" />
          <div
            ref={surfaceRef}
            className="trend-chart__interactive"
            role="group"
            tabIndex={0}
            aria-label={`Inspect expected-goals trend for ${teamName}`}
            aria-describedby={instructionsId}
            onPointerMove={handlePointer}
            onPointerDown={handlePointer}
            onPointerLeave={(event) => {
              if (
                event.pointerType === 'mouse' &&
                document.activeElement !== surfaceRef.current
              ) {
                setActiveIndex(null);
              }
            }}
            onFocus={() => {
              if (activeIndex === null && points.length > 0) {
                setActiveIndex(points.length - 1);
              }
            }}
            onKeyDown={handleKeyDown}
          >
            {activePoint && activePosition && (
              <svg
                className="trend-chart__overlay"
                viewBox={`0 0 ${geometry.width} ${geometry.height}`}
                aria-hidden="true"
              >
                <line
                  className="trend-chart__crosshair"
                  x1={activePosition.x}
                  x2={activePosition.x}
                  y1={geometry.plotTop}
                  y2={geometry.plotBottom}
                />
                <circle
                  className="trend-chart__focus-dot trend-chart__focus-dot--for"
                  cx={activePosition.x}
                  cy={activePosition.yFor}
                  r="5"
                />
                <rect
                  className="trend-chart__focus-dot trend-chart__focus-dot--against"
                  x={activePosition.x - 4.5}
                  y={activePosition.yAgainst - 4.5}
                  width="9"
                  height="9"
                />
              </svg>
            )}
            {activePoint && activeValues && placement && (
              <div
                className="trend-chart__tooltip"
                data-placement={placement.placement}
                style={{ left: placement.left, top: placement.top }}
              >
                <ChartTooltip
                  className="trend-chart__tooltip-content"
                  title={`${formatTrendDate(activePoint.date)} · ${
                    activePoint.isHome ? 'vs' : 'at'
                  } ${activePoint.opponentName}`}
                  items={[
                    {
                      label: 'Result',
                      value: activePoint.result ?? '—',
                    },
                    {
                      label: 'Score',
                      value:
                        activePoint.teamScore !== null && activePoint.opponentScore !== null
                          ? `${activePoint.teamScore}–${activePoint.opponentScore}`
                          : '—',
                    },
                    {
                      label: `${formatTrendMode(mode)} xGF (derived)`,
                      value: formatPerGame(activeValues.xgFor),
                      color: 'var(--dd-chart-1)',
                    },
                    {
                      label: `${formatTrendMode(mode)} xGA (derived)`,
                      value: formatPerGame(activeValues.xgAgainst),
                      color: 'var(--dd-chart-2)',
                    },
                  ]}
                />
              </div>
            )}
            <p
              className="sr-only"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {activePoint ? describeTrendPoint(activePoint, mode) : ''}
            </p>
          </div>
        </div>
        <figcaption className="trend-chart__caption">
          <div className="trend-chart__legend" aria-label="Chart series">
            <span className="trend-chart__legend-item">
              <span
                className="trend-chart__legend-line trend-chart__legend-line--for"
                aria-hidden="true"
              />
              xGF
            </span>
            <span className="trend-chart__legend-item">
              <span
                className="trend-chart__legend-line trend-chart__legend-line--against"
                aria-hidden="true"
              />
              xGA
            </span>
          </div>
          <p className="trend-chart__instructions" id={instructionsId}>
            Hover or drag to inspect a game. Focus the chart and use Left and Right arrows, Home,
            and End to step through games.
          </p>
        </figcaption>
      </figure>

      <dl className="trend-summary" aria-label="Trend summary">
        {summaryItems.map((item) => (
          <div className="trend-summary__item" key={item.key}>
            <dt>{item.label}</dt>
            <dd>
              <MetricValue
                result={item.result}
                format={item.format}
                showMetadata={false}
              />
            </dd>
          </div>
        ))}
      </dl>

      <details className="trend-chart__data">
        <summary>View game-by-game data</summary>
        <DataTable
          caption={`Game-by-game expected goals for ${teamName}`}
          columns={columns}
          rows={points}
          getRowKey={(point) => point.gameId}
        />
      </details>
    </>
  );
}

export default function TeamTrendChart() {
  const {
    leagueStatus,
    selectedTeam,
    activeModel,
    activeModelOption,
    activeModelStatus,
    activeModelError,
    activeProviderSnapshot,
    loadTeamPayload,
    retry,
  } = useTeamContext();
  const [teamState, setTeamState] = useState<TeamPayloadState>({
    status: 'idle',
    payload: null,
    error: null,
  });
  const [teamReload, setTeamReload] = useState(0);
  const [mode, setMode] = useState<TrendMode>('rolling');
  const teamAbbrev = selectedTeam?.team.abbrev ?? null;

  useEffect(() => {
    if (!teamAbbrev || leagueStatus !== 'ready' || activeModelStatus !== 'ready') {
      setTeamState({ status: 'idle', payload: null, error: null });
      return;
    }
    const controller = new AbortController();
    setTeamState({ status: 'loading', payload: null, error: null });
    loadTeamPayload(teamAbbrev, controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) {
          return;
        }
        setTeamState({ status: 'ready', payload, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setTeamState({
          status: 'error',
          payload: null,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    return () => controller.abort();
  }, [activeModelStatus, leagueStatus, loadTeamPayload, teamAbbrev, teamReload]);

  const trendResult = useMemo(() => {
    if (
      leagueStatus !== 'ready' ||
      !selectedTeam ||
      activeModelStatus !== 'ready' ||
      !activeProviderSnapshot ||
      teamState.status !== 'ready'
    ) {
      return null;
    }
    return buildTeamTrends(activeProviderSnapshot, selectedTeam.team.abbrev, teamState.payload);
  }, [
    activeModelStatus,
    activeProviderSnapshot,
    leagueStatus,
    selectedTeam,
    teamState,
  ]);

  if (leagueStatus !== 'ready' || !selectedTeam) {
    return null;
  }

  const modelCredit = activeModel ?? activeModelOption;
  const modelCreditStatus =
    activeModelStatus === 'loading'
      ? 'loading'
      : activeModelStatus === 'error'
        ? 'error'
        : 'ready';
  const trends = trendResult?.value ?? null;
  let content: ReactNode;

  if (activeModelStatus === 'loading') {
    content = (
      <StatePanel
        state="loading"
        title="Loading expected-goals trend"
        description="Reading the active public model’s game log and the team’s official game results."
      />
    );
  } else if (activeModelStatus === 'error') {
    content = (
      <StatePanel
        state="error"
        title="Expected-goals trend unavailable"
        description={activeModelError ?? 'The active model snapshot could not be loaded.'}
        action={
          <Button size="sm" onClick={retry}>
            Retry model data
          </Button>
        }
      />
    );
  } else if (teamState.status === 'idle' || teamState.status === 'loading') {
    content = (
      <StatePanel
        state="loading"
        title="Loading game results"
        description="Reading official game dates, opponents, results, and scores for the selected team."
      />
    );
  } else if (teamState.status === 'error') {
    content = (
      <StatePanel
        state="error"
        title="Game results unavailable"
        description={teamState.error ?? 'The team game results could not be loaded.'}
        action={
          <Button size="sm" onClick={() => setTeamReload((version) => version + 1)}>
            Retry game results
          </Button>
        }
      />
    );
  } else if (trendResult && trendResult.value === null) {
    content = (
      <StatePanel
        state="unavailable"
        title="Expected-goals trend unavailable"
        description={trendResult.reason ?? 'Game-log expected goals are unavailable for this view.'}
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else if (trends) {
    content = <TrendChartBody trends={trends} teamName={selectedTeam.team.name} mode={mode} />;
  } else {
    content = (
      <StatePanel
        state="loading"
        title="Preparing expected-goals trend"
        description="Waiting for the active model game log and team results."
      />
    );
  }

  return (
    <section className="section team-trends" aria-labelledby="team-trends-title">
      <div className="container">
        <Card className="team-trends__card">
          <SectionHeader
            className="trend-chart__section-head"
            eyebrow="Expected goals"
            title="Expected-goals trend"
            titleId="team-trends-title"
            description={`${selectedTeam.team.name} xGF and xGA per game from the active public model’s game log, with official game dates, opponents, and results.`}
            actions={
              <SegmentedControl
                label="Trend mode"
                name="trend-mode"
                value={mode}
                onChange={(next) => setMode(next as TrendMode)}
                options={TREND_MODES.map((entry) => ({
                  value: entry,
                  label: formatTrendMode(entry),
                }))}
              />
            }
          />
          <CapabilityGate
            capability="team"
            title="Expected-goals trend unavailable"
            description={`${activeModelOption?.name ?? 'The active model'} does not publish team xG data (team capability unavailable). The expected-goals trend is never filled from another model.`}
          >
            <CapabilityGate
              capability="gameLog"
              title="Expected-goals trend unavailable"
              description={`${activeModelOption?.name ?? 'The active model'} does not publish the gameLog Capability (Game log). The expected-goals trend is never filled from another model.`}
            >
              {content}
            </CapabilityGate>
          </CapabilityGate>
          {modelCredit && (
            <ActiveModelCredit
              className="team-trends__credit"
              name={modelCredit.name}
              attribution={modelCredit.attribution}
              modelVersion={modelCredit.modelVersion}
              syncedAt={modelCredit.syncedAt}
              status={modelCreditStatus}
            />
          )}
        </Card>
      </div>
    </section>
  );
}
