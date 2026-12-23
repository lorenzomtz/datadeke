import { useEffect, useRef } from 'react';
import { dot, line, plot } from '@observablehq/plot';
import type { ComparisonMetricDefinition } from '../lib/modelComparison';
import type { ComparisonChartData } from '../lib/modelComparison';
import { formatModelSyncDate } from '../lib/modelSelection';
import { StatePanel } from './ui';

const SERIES_SYMBOLS = ['circle', 'square', 'triangle', 'diamond'] as const;

function symbolForSeries(seriesIndex: number): (typeof SERIES_SYMBOLS)[number] {
  return SERIES_SYMBOLS[(seriesIndex - 1) % SERIES_SYMBOLS.length];
}

function colorForSeries(seriesIndex: number): string {
  const token = ((seriesIndex - 1) % 6) + 1;
  return `var(--dd-chart-${token})`;
}

function SeriesMarker({ seriesIndex }: { seriesIndex: number }) {
  const color = colorForSeries(seriesIndex);
  const symbol = symbolForSeries(seriesIndex);
  return (
    <svg
      className="comparison-legend__marker"
      width="14"
      height="14"
      viewBox="0 0 12 12"
      aria-hidden="true"
    >
      {symbol === 'circle' && <circle cx="6" cy="6" r="4" fill={color} />}
      {symbol === 'square' && <rect x="2" y="2" width="8" height="8" fill={color} />}
      {symbol === 'triangle' && <path d="M6 1.5 11 10.5H1Z" fill={color} />}
      {symbol === 'diamond' && <path d="M6 1 11 6 6 11 1 6Z" fill={color} />}
    </svg>
  );
}

export interface ComparisonChartProps {
  chart: ComparisonChartData;
  metric: ComparisonMetricDefinition;
}

export default function ComparisonChart({ chart, metric }: ComparisonChartProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const { baseline, series, points, domain } = chart;

  useEffect(() => {
    const container = canvasRef.current;
    if (!container || !baseline || points.length === 0) {
      container?.replaceChildren();
      return;
    }

    const element = plot({
      figure: false,
      width: 680,
      height: 420,
      marginLeft: 62,
      marginRight: 24,
      marginTop: 20,
      marginBottom: 54,
      className: 'comparison-chart__svg',
      ariaLabel: `Provider comparison scatter for ${metric.label}: ${baseline.name} versus ${series
        .map(({ option }) => option.name)
        .join(' and ')}`,
      ariaDescription: `Each point is one entity where both providers publish ${metric.label}. The dashed line marks equal values; points away from the line show descriptive model differences, not correctness.`,
      style: {
        background: 'transparent',
        color: 'var(--dd-ink)',
        fontFamily: 'var(--dd-font-sans)',
      },
      x: {
        domain,
        label: `${baseline.name} ${metric.label}`,
        grid: true,
      },
      y: {
        domain,
        label: `Compared ${metric.label}`,
        grid: true,
      },
      marks: [
        line(
          [
            { x: domain[0], y: domain[0] },
            { x: domain[1], y: domain[1] },
          ],
          {
            x: 'x',
            y: 'y',
            stroke: 'var(--dd-muted)',
            strokeDasharray: '4 4',
            strokeWidth: 1.5,
          },
        ),
        dot(points, {
          x: 'baselineValue',
          y: 'value',
          fill: (point: (typeof points)[number]) => colorForSeries(point.seriesIndex),
          symbol: (point: (typeof points)[number]) => symbolForSeries(point.seriesIndex),
          r: 4.5,
          stroke: 'var(--dd-surface)',
          strokeWidth: 1,
          title: (point: (typeof points)[number]) =>
            [
              `${point.entityLabel} (${point.teamAbbrev})`,
              `${baseline.name}: ${metric.format(point.baselineValue)}`,
              `${point.providerName}: ${metric.format(point.value)}`,
              `Difference: ${metric.formatDifference(point.difference)}`,
            ].join('\n'),
        }),
      ],
    });
    container.replaceChildren(element);
    return () => container.replaceChildren();
  }, [baseline, domain, metric, points, series]);

  if (!baseline || series.length === 0) {
    return (
      <StatePanel
        state="unavailable"
        title="Comparison chart unavailable"
        description="At least two capable public models are required before plotting provider differences."
      />
    );
  }

  return (
    <figure className="comparison-chart">
      {points.length === 0 ? (
        <StatePanel
          state="empty"
          title="No overlapping values"
          description={`No entity has ${metric.label} values from both ${baseline.name} and another compared provider. Missing values stay N/A and are never interpolated.`}
        />
      ) : (
        <div
          ref={canvasRef}
          className="comparison-chart__canvas"
          aria-label={`${metric.label} provider comparison scatter`}
        />
      )}
      <figcaption className="comparison-chart__caption">
        <p>
          Points show entities where both providers publish {metric.label}. The dashed line is
          equality (y = x): points above or below it show descriptive differences from different
          model features, training data, and strength-state handling — never &ldquo;correct vs.
          wrong&rdquo;.
        </p>
        <p className="comparison-chart__baseline">
          Baseline: {baseline.name} · model {baseline.modelVersion} · synced{' '}
          {formatModelSyncDate(baseline.syncedAt)} ·{' '}
          <a href={baseline.attribution.url} target="_blank" rel="noreferrer">
            {baseline.attribution.text} <span aria-hidden="true">↗</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
        <ul className="comparison-legend" aria-label="Chart series">
          {series.map(({ option, seriesIndex }) => (
            <li key={option.providerId}>
              <SeriesMarker seriesIndex={seriesIndex} />
              <span className="comparison-legend__name">{option.name}</span>
              <span className="comparison-legend__meta">
                model {option.modelVersion} · synced {formatModelSyncDate(option.syncedAt)}
              </span>
              <a href={option.attribution.url} target="_blank" rel="noreferrer">
                {option.attribution.text} <span aria-hidden="true">↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
