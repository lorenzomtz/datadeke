import {
  useEffect,
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { dot, plot, ruleY, text } from '@observablehq/plot';
import type { ProviderValueMetadata } from '../types/data';
import {
  createScatterGeometry,
  findNearestScatterPoint,
  scatterPointPosition,
  type FinishingScatterData,
  type FinishingScatterPoint,
  type ScatterDomains,
} from '../lib/finishingScatter';
import { useChartWidth } from '../hooks/useChartWidth';
import {
  formatDecimal,
  formatInteger,
  formatSignedNumber,
} from '../lib/numberFormat';
import { formatSyncedDate } from '../lib/teamDirectory';
import { stripNestedPlotAriaLabels } from '../lib/plotAccessibility';
import { ChartTooltip, ProvenanceBadge, type ChartTooltipItem } from './ui';

const TOOLTIP_WIDTH = 228;
const TOOLTIP_ESTIMATED_HEIGHT = 218;
const TOOLTIP_GAP = 12;
const TOOLTIP_EDGE = 8;
const HOVER_HIT_PADDING = 6;

export interface FinishingScatterChartProps {
  data: FinishingScatterData;
  domains: ScatterDomains;
  metadata: ProviderValueMetadata;
  scopeLabel: string;
  selectedPlayerId: number | null;
  onSelectPlayer: (playerId: number) => void;
}

function positionLabel(point: FinishingScatterPoint): string {
  const group = point.positionGroup === 'defense' ? 'Defense' : 'Forward';
  return point.positionCode ? `${group} · ${point.positionCode}` : group;
}

function countLabel(value: number | null): string {
  return value === null ? '—' : formatInteger(value);
}

function tooltipItems(point: FinishingScatterPoint): ChartTooltipItem[] {
  return [
    { key: 'position', label: 'Position', value: positionLabel(point) },
    { key: 'team', label: 'Team', value: point.teamAbbrev },
    { key: 'gp', label: 'GP', value: countLabel(point.gamesPlayed) },
    { key: 'points', label: 'Points', value: countLabel(point.points) },
    { key: 'xg60', label: 'xG / 60', value: formatDecimal(point.x, 2) },
    {
      key: 'finishing60',
      label: 'Finishing / 60',
      value: formatSignedNumber(point.y, 2),
    },
    {
      key: 'gMinusXg',
      label: 'Total G − xG',
      value:
        point.goalsMinusXg === null
          ? '—'
          : formatSignedNumber(point.goalsMinusXg, 2),
    },
    { key: 'totalXg', label: 'Total xG', value: formatDecimal(point.totalXg, 2) },
  ];
}

function describePoint(point: FinishingScatterPoint): string {
  return `${point.name} · ${point.teamAbbrev} · ${positionLabel(point)}. ${countLabel(
    point.gamesPlayed,
  )} GP, ${countLabel(point.points)} points. xG/60 ${formatDecimal(
    point.x,
    2,
  )}, finishing/60 ${formatSignedNumber(
    point.y,
    2,
  )}, total G−xG ${
    point.goalsMinusXg === null
      ? '—'
      : formatSignedNumber(point.goalsMinusXg, 2)
  }, total xG ${formatDecimal(point.totalXg, 2)}.`;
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
    position.y - 56,
    TOOLTIP_EDGE,
    frame.height - TOOLTIP_ESTIMATED_HEIGHT - TOOLTIP_EDGE,
  );
  return { left, top };
}

export default function FinishingScatterChart({
  data,
  domains,
  metadata,
  scopeLabel,
  selectedPlayerId,
  onSelectPlayer,
}: FinishingScatterChartProps) {
  const { containerRef, setContainerRef, width } = useChartWidth();
  const geometry = useMemo(
    () => createScatterGeometry(domains, width),
    [domains, width],
  );
  const [hoveredPlayerId, setHoveredPlayerId] = useState<number | null>(null);
  const instructionsId = useId();

  useEffect(() => {
    setHoveredPlayerId((current) =>
      current !== null && data.points.some((point) => point.playerId === current)
        ? current
        : null,
    );
  }, [data]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const selectedId = selectedPlayerId;
    const labelOrder = new Map(
      data.labelPlayerIds.map((playerId, index) => [playerId, index] as const),
    );
    const labelPoints = data.points
      .filter((point) => labelOrder.has(point.playerId))
      .sort(
        (left, right) =>
          (labelOrder.get(left.playerId) ?? 0) -
          (labelOrder.get(right.playerId) ?? 0),
      );
    const element = plot({
      figure: false,
      width: geometry.width,
      height: geometry.height,
      marginTop: geometry.margin.top,
      marginRight: geometry.margin.right,
      marginBottom: geometry.margin.bottom,
      marginLeft: geometry.margin.left,
      className: 'finishing-scatter__svg',
      ariaLabel: `Finishing scatter for ${scopeLabel}`,
      ariaDescription: `Derived by DataDeke from active-model skater xG and official games, goals, and time on ice · ${metadata.attribution.text} · model ${metadata.modelVersion} · synced ${metadata.syncedAt}. ${data.points.length} skaters shown; ${data.positionCounts.forward} forwards, ${data.positionCounts.defense} defense.`,
      style: {
        background: 'transparent',
        color: 'var(--dd-ink)',
        fontFamily: 'var(--dd-font-sans)',
        fontSize: '11px',
      },
      x: {
        domain: domains.x,
        label: 'xG / 60',
        grid: true,
        nice: false,
      },
      y: {
        domain: domains.y,
        label: 'Finishing / 60 (G − xG)',
        grid: true,
        nice: false,
        tickFormat: (value) => formatSignedNumber(Number(value), 1),
      },
      r: {
        domain: [0, domains.maxXg],
        range: geometry.radiusRange,
      },
      marks: [
        ruleY([0], {
          stroke: 'var(--dd-ink)',
          strokeDasharray: '4 4',
          strokeWidth: 1.5,
          className: 'finishing-scatter__baseline',
        }),
        text([{ x: domains.x[1], y: 0 }], {
          x: 'x',
          y: 'y',
          text: () => 'EXPECTED FINISHING',
          dx: -6,
          dy: -6,
          textAnchor: 'end',
          fill: 'var(--dd-muted)',
          fontFamily: 'var(--dd-font-mono)',
          fontSize: 10,
          className: 'finishing-scatter__baseline-label',
        }),
        dot(data.points, {
          x: 'x',
          y: 'y',
          r: 'totalXg',
          symbol: (point: FinishingScatterPoint) =>
            point.positionGroup === 'defense' ? 'square' : 'circle',
          fill: (point) =>
            point.positionGroup === 'defense'
              ? 'var(--dd-position-defense)'
              : 'var(--dd-position-forward)',
          fillOpacity: 0.78,
          stroke: (point) =>
            point.playerId === selectedId ? 'var(--dd-ink)' : 'var(--dd-surface)',
          strokeWidth: (point) => (point.playerId === selectedId ? 3 : 1),
          className: 'finishing-scatter__dot',
        }),
        text(labelPoints, {
          x: 'x',
          y: 'y',
          text: 'name',
          dy: -14,
          textAnchor: 'middle',
          fill: 'var(--dd-ink)',
          stroke: 'var(--dd-surface)',
          strokeWidth: 3,
          paintOrder: 'stroke',
          fontFamily: 'var(--dd-font-mono)',
          fontSize: geometry.width <= 520 ? 9 : 10,
          className: 'finishing-scatter__label',
        }),
      ],
    }) as SVGSVGElement;
    stripNestedPlotAriaLabels(element);
    element.setAttribute('role', 'img');
    element.classList.add('finishing-scatter__svg');
    container.replaceChildren(element);
    return () => container.replaceChildren();
  }, [
    containerRef,
    data,
    domains,
    geometry,
    metadata,
    scopeLabel,
    selectedPlayerId,
  ]);

  const activePoint =
    hoveredPlayerId === null
      ? null
      : data.points.find((point) => point.playerId === hoveredPlayerId) ?? null;
  const selectedPoint =
    selectedPlayerId === null
      ? null
      : data.points.find((point) => point.playerId === selectedPlayerId) ?? null;

  const surfacePoint = (
    event: PointerEvent<HTMLDivElement> | MouseEvent<HTMLDivElement>,
  ) => {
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

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const point = surfacePoint(event);
    if (!point) {
      return;
    }
    const hit = findNearestScatterPoint(
      data.points,
      point,
      geometry,
      HOVER_HIT_PADDING,
    );
    setHoveredPlayerId(hit?.playerId ?? null);
  };

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const point = surfacePoint(event);
    if (!point) {
      return;
    }
    const hit = findNearestScatterPoint(
      data.points,
      point,
      geometry,
      HOVER_HIT_PADDING,
    );
    if (hit) {
      onSelectPlayer(hit.playerId);
    }
  };

  const keyboardPoints = useMemo(
    () =>
      [...data.points].sort(
        (left, right) => left.x - right.x || left.playerId - right.playerId,
      ),
    [data.points],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (keyboardPoints.length === 0) {
      return;
    }
    const activeId = hoveredPlayerId ?? selectedPlayerId;
    const activeIndex = keyboardPoints.findIndex(
      (point) => point.playerId === activeId,
    );
    if (event.key === 'Escape') {
      setHoveredPlayerId(null);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
      const index = activeIndex >= 0 ? activeIndex : 0;
      const nextPoint = keyboardPoints[index];
      if (nextPoint) {
        event.preventDefault();
        setHoveredPlayerId(nextPoint.playerId);
        onSelectPlayer(nextPoint.playerId);
      }
      return;
    }
    const lastIndex = keyboardPoints.length - 1;
    let nextIndex: number;
    if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = lastIndex;
    } else if (
      event.key === 'ArrowRight' ||
      event.key === 'ArrowDown' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowUp'
    ) {
      const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
      if (activeIndex < 0) {
        nextIndex = forward ? 0 : lastIndex;
      } else {
        nextIndex = (activeIndex + (forward ? 1 : -1) + keyboardPoints.length) %
          keyboardPoints.length;
      }
    } else {
      return;
    }
    event.preventDefault();
    setHoveredPlayerId(keyboardPoints[nextIndex].playerId);
  };

  const activePosition = activePoint
    ? scatterPointPosition(activePoint, geometry)
    : null;
  const selectedPosition = selectedPoint
    ? scatterPointPosition(selectedPoint, geometry)
    : null;
  const placement =
    activePosition !== null
      ? tooltipPosition(activePosition, {
          width: geometry.width,
          height: geometry.height,
        })
      : null;

  return (
    <figure className="finishing-scatter">
      <div className="finishing-scatter__plot-frame">
        <div ref={setContainerRef} className="finishing-scatter__plot" />
        <div
          className="finishing-scatter__interactive"
          role="group"
          tabIndex={0}
          aria-label="Inspect finishing scatter"
          aria-describedby={instructionsId}
          onPointerMove={handlePointerMove}
          onClick={handleClick}
          onPointerLeave={(event) => {
            if (
              event.pointerType === 'mouse' &&
              document.activeElement !== event.currentTarget
            ) {
              setHoveredPlayerId(null);
            }
          }}
          onFocus={() => {
            if (hoveredPlayerId === null) {
              const selectedInPoints =
                selectedPlayerId !== null &&
                data.points.some((point) => point.playerId === selectedPlayerId)
                  ? selectedPlayerId
                  : null;
              setHoveredPlayerId(
                selectedInPoints ??
                  data.labelPlayerIds[0] ??
                  data.points[0]?.playerId ??
                  null,
              );
            }
          }}
          onBlur={() => setHoveredPlayerId(null)}
          onKeyDown={handleKeyDown}
        >
          {(selectedPosition || activePosition) && (
            <svg
              className="finishing-scatter__overlay"
              viewBox={`0 0 ${geometry.width} ${geometry.height}`}
              aria-hidden="true"
            >
              {selectedPosition && (
                <circle
                  className="finishing-scatter__selection-ring"
                  cx={selectedPosition.x}
                  cy={selectedPosition.y}
                  r={selectedPosition.radius + 5}
                />
              )}
              {activePosition && (
                <circle
                  className="finishing-scatter__hover-ring"
                  cx={activePosition.x}
                  cy={activePosition.y}
                  r={activePosition.radius + 3}
                />
              )}
            </svg>
          )}
          {activePoint && placement && (
            <div
              className="finishing-scatter__tooltip"
              style={{ left: placement.left, top: placement.top }}
            >
              <ChartTooltip
                title={`${activePoint.name} · ${activePoint.teamAbbrev}`}
                items={tooltipItems(activePoint)}
              />
              <p className="finishing-scatter__hint">
                Click a bubble to select player
              </p>
            </div>
          )}
          <p
            className="sr-only"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {activePoint
              ? describePoint(activePoint)
              : selectedPoint
                ? describePoint(selectedPoint)
                : ''}
          </p>
        </div>
      </div>
      <figcaption className="finishing-scatter__caption">
        <div
          className="finishing-scatter__legend"
          role="group"
          aria-label="Finishing scatter legend"
        >
          <span className="finishing-scatter__legend-item">
            <span
              className="finishing-scatter__legend-dot finishing-scatter__legend-dot--forward"
              aria-hidden="true"
            />
            Forwards (circle)
          </span>
          <span className="finishing-scatter__legend-item">
            <span
              className="finishing-scatter__legend-dot finishing-scatter__legend-dot--defense"
              aria-hidden="true"
            />
            Defense (square)
          </span>
          <span className="finishing-scatter__legend-item">
            <span className="finishing-scatter__legend-bubbles" aria-hidden="true">
              <span className="finishing-scatter__legend-bubble finishing-scatter__legend-bubble--sm" />
              <span className="finishing-scatter__legend-bubble finishing-scatter__legend-bubble--lg" />
            </span>
            Bubble size = total xG
          </span>
        </div>
        <p className="finishing-scatter__instructions" id={instructionsId}>
          Hover or focus a bubble to inspect; click or press Enter to select.
          Arrow keys cycle skaters.
        </p>
        <p className="dd-provenance-note finishing-scatter__source">
          <ProvenanceBadge provenance="derived" variant="text" />
          <span>
            Derived by DataDeke from active-model skater xG and official games,
            goals, and time on ice · model {metadata.modelVersion} · synced{' '}
            {formatSyncedDate(metadata.syncedAt)}.
          </span>
        </p>
      </figcaption>
    </figure>
  );
}
