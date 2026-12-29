import {
  useEffect,
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { dot, plot, ruleX, ruleY, text } from '@observablehq/plot';
import { useChartWidth } from '../hooks/useChartWidth';
import { stripNestedPlotAriaLabels } from '../lib/plotAccessibility';
import {
  formatDecimal,
  formatInteger,
} from '../lib/numberFormat';
import {
  PACE_MAP_POINTS_DOMAIN,
  createPaceMapGeometry,
  findNearestPaceMapTeam,
  layoutPaceMapLabels,
  paceMapPointPosition,
  type PaceMapData,
  type PaceMapTeam,
} from '../lib/paceMap';
import {
  formatDifferentialPerGame,
  formatGoalDifferential,
  formatGoalsPerGame,
} from '../lib/standings';
import {
  ChartTooltip,
  DataTable,
  Disclosure,
  TeamLogo,
  type DataTableColumn,
  type ChartTooltipItem,
} from './ui';

const TOOLTIP_WIDTH = 260;
const TOOLTIP_ESTIMATED_HEIGHT = 300;
const TOOLTIP_GAP = 12;
const TOOLTIP_EDGE = 8;
const HOVER_HIT_PADDING = 6;

function conferenceColor(conferenceAbbrev: string): string {
  return conferenceAbbrev.toUpperCase() === 'W'
    ? 'var(--dd-conference-west)'
    : 'var(--dd-conference-east)';
}

function seedLabel(team: PaceMapTeam): string {
  if (!team.seed) {
    return 'Outside playoffs';
  }
  return team.seed.type === 'division'
    ? `${team.seed.label} · Division seed`
    : `${team.seed.label} · Wild card`;
}

function tooltipItems(team: PaceMapTeam): ChartTooltipItem[] {
  return [
    {
      key: 'conference',
      label: 'Conference / division',
      value: `${team.conferenceName} · ${team.divisionName}`,
    },
    { key: 'record', label: 'Record', value: team.record },
    { key: 'points', label: 'Points', value: formatInteger(team.points) },
    { key: 'seed', label: 'Seed', value: seedLabel(team) },
    {
      key: 'gf',
      label: 'GF / GP',
      value: formatGoalsPerGame(team.goalsForPerGame),
    },
    {
      key: 'ga',
      label: 'GA / GP',
      value: formatGoalsPerGame(team.goalsAgainstPerGame),
    },
    {
      key: 'diffPerGame',
      label: 'Goal diff / GP',
      value: formatDifferentialPerGame(team.goalDifferentialPerGame),
    },
    {
      key: 'seasonDiff',
      label: 'Season diff',
      value: formatGoalDifferential(team.goalDifferential),
    },
  ];
}

function describeTeam(team: PaceMapTeam): string {
  return `${team.team.name} (${team.teamAbbrev}), ${team.conferenceName} ${team.divisionName}. Record ${team.record}, ${team.points} points, ${seedLabel(team)}. ${formatGoalsPerGame(team.goalsForPerGame)} goals for per game, ${formatGoalsPerGame(team.goalsAgainstPerGame)} goals against per game, ${formatDifferentialPerGame(team.goalDifferentialPerGame)} goal differential per game, ${formatGoalDifferential(team.goalDifferential)} season differential.`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function tooltipPosition(
  position: { x: number; y: number },
  frame: { width: number; height: number },
): { left: number; top: number } {
  const width = Math.min(TOOLTIP_WIDTH, Math.max(0, frame.width - TOOLTIP_EDGE * 2));
  const rightLeft = position.x + TOOLTIP_GAP;
  const leftLeft = position.x - TOOLTIP_GAP - width;
  let left = position.x - width / 2;
  if (rightLeft + width <= frame.width - TOOLTIP_EDGE) {
    left = rightLeft;
  } else if (leftLeft >= TOOLTIP_EDGE) {
    left = leftLeft;
  }
  left = clamp(left, TOOLTIP_EDGE, frame.width - width - TOOLTIP_EDGE);
  const top = clamp(
    position.y - 72,
    TOOLTIP_EDGE,
    frame.height - TOOLTIP_ESTIMATED_HEIGHT - TOOLTIP_EDGE,
  );
  return { left, top };
}

export interface PaceMapChartProps {
  data: PaceMapData;
}

export default function PaceMapChart({ data }: PaceMapChartProps) {
  const { containerRef, setContainerRef, width } = useChartWidth();
  const geometry = useMemo(() => createPaceMapGeometry(data, width), [data, width]);
  const labelPlacements = useMemo(
    () => layoutPaceMapLabels(data.teams, geometry),
    [data.teams, geometry],
  );
  const [activeAbbrev, setActiveAbbrev] = useState<string | null>(null);
  const instructionsId = useId();

  useEffect(() => {
    setActiveAbbrev((current) =>
      current !== null && data.teams.some((team) => team.teamAbbrev === current)
        ? current
        : null,
    );
  }, [data.teams]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const labelMarks = labelPlacements.map((label) =>
      text([label.team], {
        x: 'goalsForPerGame',
        y: 'goalsAgainstPerGame',
        text: () => label.team.teamAbbrev,
        dx: label.dx,
        dy: label.dy,
        textAnchor: label.anchor,
        fill: 'var(--dd-ink)',
        stroke: 'var(--dd-surface)',
        strokeWidth: 3,
        paintOrder: 'stroke',
        fontFamily: 'var(--dd-font-mono)',
        fontSize: geometry.compact ? 9 : 10,
        fontWeight: 600,
        className: 'pace-map__label',
      }),
    );
    const top = data.domains.y[0];
    const bottom = data.domains.y[1];
    const left = data.domains.x[0];
    const right = data.domains.x[1];
    const captionSize = geometry.compact ? 8 : 10;
    const quadrantCaption = (
      label: string,
      x: number,
      y: number,
      dx: number,
      dy: number,
      textAnchor: 'start' | 'end',
    ) =>
      text([{ x, y }], {
        x: 'x',
        y: 'y',
        text: () => label,
        dx,
        dy,
        textAnchor,
        fill: 'var(--dd-muted)',
        stroke: 'var(--dd-surface)',
        strokeWidth: 3,
        paintOrder: 'stroke',
        fontFamily: 'var(--dd-font-mono)',
        fontSize: captionSize,
        className: 'pace-map__quadrant',
      });
    const element = plot({
      figure: false,
      width: geometry.width,
      height: geometry.height,
      marginTop: geometry.margin.top,
      marginRight: geometry.margin.right,
      marginBottom: geometry.margin.bottom,
      marginLeft: geometry.margin.left,
      className: 'pace-map__svg',
      ariaLabel: `League pace map for ${data.teams.length} teams: goals for per game versus goals against per game`,
      ariaDescription: `All ${data.teams.length} NHL teams from the ${data.snapshotDate} standings snapshot. Right is more goals for per game; up is fewer goals against per game. Bubble size is points; orange is Eastern, blue is Western; solid bubbles are seeded playoff teams. Dashed rules mark league averages of ${formatGoalsPerGame(data.average.gfPerGame)} goals for and ${formatGoalsPerGame(data.average.gaPerGame)} goals against per game. Hover, tap, or use arrow keys to inspect a team.`,
      style: {
        background: 'transparent',
        color: 'var(--dd-ink)',
        fontFamily: 'var(--dd-font-sans)',
        fontSize: '11px',
      },
      x: {
        domain: data.domains.x,
        label: 'GOALS FOR PER GAME →',
        grid: true,
        nice: false,
        tickFormat: (value) => formatDecimal(Number(value), 1),
      },
      y: {
        domain: [bottom, top],
        label: 'GOALS AGAINST PER GAME · LOWER IS BETTER ↑',
        grid: true,
        nice: false,
        tickFormat: (value) => formatDecimal(Number(value), 1),
      },
      r: {
        type: 'sqrt',
        domain: PACE_MAP_POINTS_DOMAIN,
        range: geometry.radiusRange,
        clamp: true,
      },
      marks: [
        ruleX([data.average.gfPerGame], {
          stroke: 'var(--dd-muted)',
          strokeDasharray: '4 4',
          strokeWidth: 1.25,
          className: 'pace-map__average-rule',
        }),
        ruleY([data.average.gaPerGame], {
          stroke: 'var(--dd-muted)',
          strokeDasharray: '4 4',
          strokeWidth: 1.25,
          className: 'pace-map__average-rule',
        }),
        quadrantCaption('CONTENDERS', right, top, -5, 15, 'end'),
        quadrantCaption('DEFENSE FIRST', left, top, 5, 15, 'start'),
        quadrantCaption('RUN & GUN', right, bottom, -5, -9, 'end'),
        quadrantCaption('STRUGGLING', left, bottom, 5, -9, 'start'),
        dot(data.teams, {
          x: 'goalsForPerGame',
          y: 'goalsAgainstPerGame',
          r: 'points',
          symbol: (team: PaceMapTeam) =>
            team.conferenceAbbrev.toUpperCase() === 'W' ? 'diamond' : 'circle',
          fill: (team: PaceMapTeam) => conferenceColor(team.conferenceAbbrev),
          fillOpacity: (team: PaceMapTeam) => (team.qualified ? 0.9 : 0.36),
          stroke: 'var(--dd-surface)',
          strokeWidth: 1.25,
          className: 'pace-map__dot',
        }),
        ...labelMarks,
      ],
    }) as SVGSVGElement;
    stripNestedPlotAriaLabels(element);
    element.setAttribute('role', 'img');
    element.classList.add('pace-map__svg');
    container.replaceChildren(element);
    return () => container.replaceChildren();
  }, [containerRef, data, geometry, labelPlacements]);

  const activeTeam =
    activeAbbrev === null
      ? null
      : data.teams.find((team) => team.teamAbbrev === activeAbbrev) ?? null;
  const activePosition = activeTeam
    ? paceMapPointPosition(activeTeam, geometry)
    : null;
  const placement =
    activePosition !== null
      ? tooltipPosition(activePosition, {
          width: geometry.width,
          height: geometry.height,
        })
      : null;

  const surfacePoint = (event: PointerEvent<HTMLDivElement>) => {
    const surface = event.currentTarget;
    if (!surface) {
      return null;
    }
    const rect = surface.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    return {
      x: ((event.clientX - rect.left) / rect.width) * geometry.width,
      y: ((event.clientY - rect.top) / rect.height) * geometry.height,
    };
  };

  const handlePointer = (event: PointerEvent<HTMLDivElement>) => {
    const point = surfacePoint(event);
    if (!point) {
      return;
    }
    const hit = findNearestPaceMapTeam(
      data.teams,
      point,
      geometry,
      HOVER_HIT_PADDING,
    );
    setActiveAbbrev(hit?.teamAbbrev ?? null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (data.teams.length === 0) {
      return;
    }
    const activeIndex =
      activeAbbrev === null
        ? -1
        : data.teams.findIndex((team) => team.teamAbbrev === activeAbbrev);
    let nextIndex: number | null = null;
    if (event.key === 'Escape') {
      setActiveAbbrev(null);
      return;
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = activeIndex < 0 ? 0 : (activeIndex + 1) % data.teams.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex =
        activeIndex < 0
          ? data.teams.length - 1
          : (activeIndex - 1 + data.teams.length) % data.teams.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = data.teams.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const team = data.teams[nextIndex];
    if (team) {
      setActiveAbbrev(team.teamAbbrev);
    }
  };

  const columns: DataTableColumn<PaceMapTeam>[] = [
    {
      key: 'team',
      header: 'Team',
      render: (team) => (
        <span className="pace-map__table-team">
          <TeamLogo
            abbr={team.teamAbbrev}
            name={team.team.name}
            src={team.logo}
            size="sm"
          />
          {team.teamAbbrev}
        </span>
      ),
    },
    {
      key: 'conference',
      header: 'Conf',
      render: (team) => team.conferenceAbbrev,
      priority: 'secondary',
    },
    {
      key: 'gp',
      header: 'GP',
      render: (team) => team.gamesPlayed,
      align: 'right',
      priority: 'secondary',
    },
    {
      key: 'gf',
      header: 'GF/GP',
      render: (team) => formatGoalsPerGame(team.goalsForPerGame),
      align: 'right',
    },
    {
      key: 'ga',
      header: 'GA/GP',
      render: (team) => formatGoalsPerGame(team.goalsAgainstPerGame),
      align: 'right',
    },
    {
      key: 'diff',
      header: 'Diff/GP',
      render: (team) => formatDifferentialPerGame(team.goalDifferentialPerGame),
      align: 'right',
      priority: 'secondary',
    },
    {
      key: 'points',
      header: 'PTS',
      render: (team) => formatInteger(team.points),
      align: 'right',
    },
    {
      key: 'seed',
      header: 'Seed',
      render: (team) => team.seed?.label ?? '—',
      align: 'center',
      priority: 'secondary',
    },
  ];

  return (
    <figure className="pace-map">
      <div className="pace-map__plot-frame">
        <div ref={setContainerRef} className="pace-map__plot" />
        <div
          className="pace-map__interactive"
          role="group"
          tabIndex={0}
          aria-label="Inspect league pace map"
          aria-describedby={instructionsId}
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={(event) => {
            if (
              event.pointerType === 'mouse' &&
              document.activeElement !== event.currentTarget
            ) {
              setActiveAbbrev(null);
            }
          }}
          onFocus={() => {
            if (activeAbbrev === null && data.teams[0]) {
              setActiveAbbrev(data.teams[0].teamAbbrev);
            }
          }}
          onBlur={() => setActiveAbbrev(null)}
          onKeyDown={handleKeyDown}
        >
          {activeTeam && activePosition && (
            <svg
              className="pace-map__overlay"
              viewBox={`0 0 ${geometry.width} ${geometry.height}`}
              aria-hidden="true"
            >
              <circle
                className="pace-map__hover-ring"
                cx={activePosition.x}
                cy={activePosition.y}
                r={activePosition.radius + 3}
              />
            </svg>
          )}
          {activeTeam && placement && (
            <div
              className="pace-map__tooltip"
              style={{ left: placement.left, top: placement.top }}
            >
              <ChartTooltip
                title={
                  <span className="pace-map__tooltip-title">
                    <TeamLogo
                      abbr={activeTeam.teamAbbrev}
                      name={activeTeam.team.name}
                      src={activeTeam.logo}
                      size="sm"
                    />
                    <span>{activeTeam.team.name}</span>
                  </span>
                }
                items={tooltipItems(activeTeam)}
              />
            </div>
          )}
          <p
            className="sr-only"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {activeTeam ? describeTeam(activeTeam) : ''}
          </p>
        </div>
      </div>
      <figcaption className="pace-map__caption">
        <div
          className="pace-map__legend"
          role="group"
          aria-label="Pace map legend"
        >
          <span className="pace-map__legend-item">
            <span
              className="pace-map__legend-dot pace-map__legend-dot--east"
              aria-hidden="true"
            />
            East (orange circles)
          </span>
          <span className="pace-map__legend-item">
            <span
              className="pace-map__legend-dot pace-map__legend-dot--west"
              aria-hidden="true"
            />
            West (blue diamonds)
          </span>
          <span className="pace-map__legend-item">
            <span
              className="pace-map__legend-dot pace-map__legend-dot--non-seeded"
              aria-hidden="true"
            />
            Solid = seeded playoff team · faded = outside
          </span>
          <span className="pace-map__legend-item">
            <span className="pace-map__legend-bubbles" aria-hidden="true">
              <span className="pace-map__legend-bubble pace-map__legend-bubble--sm" />
              <span className="pace-map__legend-bubble pace-map__legend-bubble--lg" />
            </span>
            Bubble size = points
          </span>
          <span className="pace-map__legend-item">
            <span className="pace-map__legend-rule" aria-hidden="true" />
            Dashed rules = league averages
          </span>
        </div>
        <p className="pace-map__instructions" id={instructionsId}>
          Hover, tap, or use Arrow keys to inspect a team; Home and End jump to
          the top and bottom of the standings.
        </p>
        <p className="dd-provenance-note pace-map__source">
          <span>
            Official NHL standings snapshot · {data.snapshotDate}. Goals are
            official NHL goals; this card is independent of the active xG model.
          </span>
        </p>
      </figcaption>
      <Disclosure
        variant="plain"
        className="pace-map__data"
        summary="View pace map data"
      >
        <DataTable
          caption="League pace map data"
          columns={columns}
          rows={data.teams}
          getRowKey={(team) => team.teamAbbrev}
        />
      </Disclosure>
    </figure>
  );
}
