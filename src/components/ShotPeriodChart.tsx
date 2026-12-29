import { useEffect, useMemo } from 'react';
import { barY, dot, plot, ruleY, text } from '@observablehq/plot';
import type { ProviderValueMetadata, Shot } from '../types/data';
import type { ShotLabPeriod, ShotLabPerspective } from '../lib/shotLabFilters';
import {
  buildShotPeriodData,
  formatShotPeriodValue,
  type ShotPeriodRow,
} from '../lib/shotPeriods';
import { formatSyncedDate } from '../lib/teamDirectory';
import { useChartWidth } from '../hooks/useChartWidth';
import { stripNestedPlotAriaLabels } from '../lib/plotAccessibility';
import {
  Card,
  Chip,
  ProvenanceBadge,
  SectionHeader,
  StatePanel,
} from './ui';

const PERIOD_CHART_HEIGHT = 220;
const PERIOD_CHART_MARGIN_TOP = 56;
const PERIOD_CHART_MARGIN_RIGHT = 16;
const PERIOD_CHART_MARGIN_BOTTOM = 30;
const PERIOD_CHART_MARGIN_LEFT = 16;
const PERIOD_CHART_HEADROOM = 1.45;
const GOAL_PIP_BASE_OFFSET = 24;
const GOAL_PIP_GAP = 9;
export const SHOT_PERIOD_MAX_GOAL_PIPS = 5;

export interface ShotPeriodChartProps {
  shots: readonly Shot[];
  perspective: ShotLabPerspective;
  perspectiveLabel: string;
  teamName: string;
  periodFilter: ShotLabPeriod;
  metadata: ProviderValueMetadata;
}

function perspectiveAccent(perspective: ShotLabPerspective): string {
  return perspective === 'for'
    ? 'var(--dd-perspective-for)'
    : 'var(--dd-perspective-against)';
}

function describePeriodValues(rows: readonly ShotPeriodRow[]): string {
  return rows
    .map(
      (row) =>
        `${row.label}: ${
          row.xg === null ? 'unavailable' : `${formatShotPeriodValue(row)} xG`
        }, ${row.goals} ${row.goals === 1 ? 'goal' : 'goals'}, ${row.attempts} ${
          row.attempts === 1 ? 'attempt' : 'attempts'
        }`,
    )
    .join(' · ');
}

export default function ShotPeriodChart({
  shots,
  perspective,
  perspectiveLabel,
  teamName,
  periodFilter,
  metadata,
}: ShotPeriodChartProps) {
  const data = useMemo(
    () => buildShotPeriodData(shots, { periodFilter }),
    [periodFilter, shots],
  );
  const { containerRef, setContainerRef, width } = useChartWidth();
  const accent = perspectiveAccent(perspective);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    if (data.totalAttempts === 0) {
      container.replaceChildren();
      return;
    }
    const chartRows = data.rows.map((row) => ({
      ...row,
      barXg: row.xg ?? 0,
      valueLabel: formatShotPeriodValue(row),
      goalOverflowLabel:
        row.goals > SHOT_PERIOD_MAX_GOAL_PIPS
          ? `+${row.goals - SHOT_PERIOD_MAX_GOAL_PIPS}`
          : '',
    }));
    const yMax = data.maxXg > 0 ? data.maxXg * PERIOD_CHART_HEADROOM : 1;
    const maxPips = Math.min(
      Math.max(...data.rows.map((row) => row.goals), 0),
      SHOT_PERIOD_MAX_GOAL_PIPS,
    );
    const pipMarks = Array.from({ length: maxPips }, (_, pipIndex) => {
      const pipRows = chartRows.filter((row) => row.goals > pipIndex);
      return dot(pipRows, {
        x: 'label',
        y: 'barXg',
        r: 3.5,
        fill: accent,
        stroke: 'var(--dd-surface)',
        strokeWidth: 1,
        dy: -(GOAL_PIP_BASE_OFFSET + pipIndex * GOAL_PIP_GAP),
        className: 'period-chart__goal-pip',
      });
    });
    const overflowRows = chartRows.filter((row) => row.goalOverflowLabel);
    const overflowMarks =
      overflowRows.length > 0
        ? [
            text(overflowRows, {
              x: 'label',
              y: 'barXg',
              text: 'goalOverflowLabel',
              dy: -(
                GOAL_PIP_BASE_OFFSET +
                SHOT_PERIOD_MAX_GOAL_PIPS * GOAL_PIP_GAP +
                2
              ),
              fill: accent,
              fontFamily: 'var(--dd-font-mono)',
              fontSize: 10,
              fontWeight: 600,
              className: 'period-chart__goal-overflow',
            }),
          ]
        : [];
    const midLine = yMax / 2;
    const element = plot({
      figure: false,
      width: Math.max(220, width),
      height: PERIOD_CHART_HEIGHT,
      marginTop: PERIOD_CHART_MARGIN_TOP,
      marginRight: PERIOD_CHART_MARGIN_RIGHT,
      marginBottom: PERIOD_CHART_MARGIN_BOTTOM,
      marginLeft: PERIOD_CHART_MARGIN_LEFT,
      className: 'period-chart__svg',
      ariaLabel: `Expected goals by period for ${teamName} · ${perspectiveLabel}`,
      ariaDescription: `Derived from ${metadata.attribution.text} · model ${metadata.modelVersion} · synced ${metadata.syncedAt}. ${describePeriodValues(
        data.rows,
      )}.`,
      style: {
        background: 'transparent',
        color: 'var(--dd-ink)',
        fontFamily: 'var(--dd-font-sans)',
        fontSize: '11px',
      },
      x: {
        label: null,
        tickSize: 0,
        tickPadding: 8,
        grid: false,
      },
      y: {
        domain: [0, yMax],
        axis: null,
        grid: false,
      },
      marks: [
        ruleY([0], {
          stroke: 'var(--dd-line)',
          strokeWidth: 1,
          className: 'period-chart__baseline',
        }),
        ruleY([midLine], {
          stroke: 'var(--dd-chart-grid)',
          strokeDasharray: '4 4',
          strokeWidth: 1,
          className: 'period-chart__midline',
        }),
        barY(chartRows, {
          x: 'label',
          y: 'barXg',
          fill: accent,
          rx: 8,
          className: 'period-chart__bar',
        }),
        text(chartRows, {
          x: 'label',
          y: 'barXg',
          text: 'valueLabel',
          dy: -9,
          fill: 'var(--dd-ink)',
          fontFamily: 'var(--dd-font-mono)',
          fontSize: 11,
          fontWeight: 600,
          fontVariant: 'tabular-nums',
          className: 'period-chart__value',
        }),
        ...pipMarks,
        ...overflowMarks,
      ],
    }) as SVGSVGElement;
    stripNestedPlotAriaLabels(element);
    element.setAttribute('role', 'img');
    element.classList.add('period-chart__svg');
    container.replaceChildren(element);
    return () => container.replaceChildren();
  }, [
    accent,
    containerRef,
    data.maxXg,
    data.rows,
    data.totalAttempts,
    metadata,
    perspectiveLabel,
    teamName,
    width,
  ]);

  return (
    <Card
      as="section"
      tone="subtle"
      className="shot-lab__period-panel"
      aria-labelledby="shot-lab-period-title"
    >
      <SectionHeader
        className="shot-lab__panel-head"
        title="Expected goals by period"
        titleId="shot-lab-period-title"
        actions={
          data.totalAttempts > 0 ? (
            <Chip dot tone="accent">
              {`${perspectiveLabel} · ${data.includesOvertime ? '1st–OT' : '1st–3rd'}`}
            </Chip>
          ) : undefined
        }
      />
      <div className="shot-period__body">
        {data.totalAttempts === 0 ? (
          <StatePanel
            className="shot-period__state"
            state="empty"
            title="No period xG for these filters"
            description="Adjust perspective, situation, period, or shooter to see expected goals by period."
          />
        ) : (
          <figure className="period-chart" data-perspective={perspective}>
            <div ref={setContainerRef} className="period-chart__plot" />
            <figcaption className="period-chart__caption">
              <div
                className="period-chart__legend"
                role="group"
                aria-label="Expected goals by period legend"
              >
                <span className="period-chart__legend-item">
                  <span
                    className="period-chart__legend-swatch period-chart__legend-swatch--bar"
                    style={{ backgroundColor: accent }}
                    aria-hidden="true"
                  />
                  xG
                </span>
                <span className="period-chart__legend-item">
                  <span
                    className="period-chart__legend-swatch period-chart__legend-swatch--goal"
                    style={{ backgroundColor: accent }}
                    aria-hidden="true"
                  />
                  goals
                </span>
              </div>
              <p className="period-chart__note">
                Bars sum active-model xG by period; dots mark goals.
              </p>
              <p className="dd-provenance-note period-chart__source">
                <ProvenanceBadge provenance="derived" variant="text" />
                <span>
                  Period xG is derived by DataDeke from active-model shot records ·{' '}
                  {metadata.attribution.text} · model {metadata.modelVersion} · synced{' '}
                  {formatSyncedDate(metadata.syncedAt)}.
                </span>
              </p>
              <ul className="sr-only" aria-label="Expected goals by period values">
                {data.rows.map((row) => (
                  <li key={row.period}>
                    {`${row.label}: ${formatShotPeriodValue(row)} xG, ${row.goals} ${
                      row.goals === 1 ? 'goal' : 'goals'
                    }, ${row.attempts} ${row.attempts === 1 ? 'attempt' : 'attempts'}`}
                  </li>
                ))}
              </ul>
            </figcaption>
          </figure>
        )}
      </div>
    </Card>
  );
}
