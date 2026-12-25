import {
  memo,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type {
  PlayerRef,
  ProviderValueMetadata,
  Shot,
} from '../types/data';
import { SHOT_MAP_RINK_VIEWBOX } from '../lib/rinkGeometry';
import {
  SHOT_MAP_TOOLTIP_FALLBACK_HEIGHT,
  SHOT_MAP_TOOLTIP_WIDTH,
  SHOT_OUTCOME_LABELS,
  SHOT_OUTCOMES,
  buildShotMapData,
  findShotMarkerAtPoint,
  formatShotXg,
  placeShotMapTooltip,
  rinkPointFromClientPoint,
  shotMarkerDetails,
  shotMarkerSummary,
  type ShotMapData,
  type ShotMapMarker,
  type ShotMarkerDetails,
  type ShotOutcome,
} from '../lib/shotMap';
import { formatSyncedDate } from '../lib/teamDirectory';
import {
  Button,
  Card,
  ChartTooltip,
  SectionHeader,
  StatePanel,
  type ChartTooltipItem,
} from './ui';
import ShotRinkBase from './ShotRinkBase';
import { cx } from './ui/cx';

export type ShotMapDatesStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ShotMapPanelProps {
  shots: readonly Shot[];
  teamName: string;
  perspectiveLabel: string;
  metadata: ProviderValueMetadata;
  players: readonly PlayerRef[] | null;
  gameDates: ReadonlyMap<number, string> | null;
  datesStatus: ShotMapDatesStatus;
  datesError?: string | null;
  onRetryDates?: () => void;
}

interface MeasuredElementBox {
  width: number;
  height: number;
  top: number;
  left: number;
}

const FRAME_FALLBACK_SIZE: MeasuredElementBox = {
  width: 720,
  height: 612,
  top: 0,
  left: 0,
};
const TOOLTIP_FALLBACK_SIZE: MeasuredElementBox = {
  width: SHOT_MAP_TOOLTIP_WIDTH,
  height: SHOT_MAP_TOOLTIP_FALLBACK_HEIGHT,
  top: 0,
  left: 0,
};

function useMeasuredElement<T extends HTMLElement>(fallback: MeasuredElementBox) {
  const [node, setNode] = useState<T | null>(null);
  const [box, setBox] = useState(fallback);

  useEffect(() => {
    if (!node) {
      setBox(fallback);
      return;
    }
    const measure = () => {
      const rect = node.getBoundingClientRect();
      const width = rect.width || node.clientWidth;
      const height = rect.height || node.clientHeight;
      if (width <= 0 || height <= 0) {
        return;
      }
      setBox((current) =>
        Math.abs(current.width - width) < 0.5 &&
        Math.abs(current.height - height) < 0.5 &&
        Math.abs(current.top - rect.top) < 0.5 &&
        Math.abs(current.left - rect.left) < 0.5
          ? current
          : { width, height, top: rect.top, left: rect.left },
      );
    };
    measure();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(node);
    }
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [fallback, node]);

  return [setNode, box] as const;
}

const INTEGER_FORMAT = new Intl.NumberFormat('en-US');

function formatAttemptCount(count: number): string {
  return INTEGER_FORMAT.format(count);
}

function formatAttemptPhrase(count: number): string {
  return `${formatAttemptCount(count)} filtered ${
    count === 1 ? 'attempt' : 'attempts'
  }`;
}

function markerShapeClass(outcome: ShotOutcome): string {
  return `shot-map__marker--${outcome}`;
}

function MarkerShape({
  x,
  y,
  radius,
  outcome,
}: {
  x: number;
  y: number;
  radius: number;
  outcome: ShotOutcome;
}) {
  if (outcome === 'blocked') {
    const d = [
      `M${x},${y - radius}`,
      `L${x + radius},${y}`,
      `L${x},${y + radius}`,
      `L${x - radius},${y}`,
      'Z',
    ].join('');
    return (
      <path
        className="shot-map__marker-shape"
        d={d}
        data-radius={radius}
      />
    );
  }
  return (
    <>
      <circle
        className="shot-map__marker-shape"
        cx={x}
        cy={y}
        r={radius}
        data-radius={radius}
      />
      {outcome === 'goal' && (
        <circle
          className="shot-map__marker-core"
          cx={x}
          cy={y}
          r={Math.max(0.2, Number((radius * 0.38).toFixed(3)))}
        />
      )}
    </>
  );
}

const ShotMarkersLayer = memo(function ShotMarkersLayer({
  markers,
}: {
  markers: readonly ShotMapMarker[];
}) {
  return (
    <>
      {markers.map((marker) => (
        <g
          key={marker.id}
          className={cx('shot-map__marker', markerShapeClass(marker.outcome))}
          data-shot-id={marker.shotId === null ? undefined : String(marker.shotId)}
          data-outcome={marker.outcome}
          data-xg={marker.xg === null ? 'unavailable' : String(marker.xg)}
        >
          <MarkerShape
            x={marker.x}
            y={marker.y}
            radius={marker.radius}
            outcome={marker.outcome}
          />
        </g>
      ))}
    </>
  );
});

function ShotMapLegend() {
  return (
    <div className="shot-map__legend" aria-label="Shot map legend">
      {SHOT_OUTCOMES.map((outcome) => (
        <span className="shot-map__legend-item" key={outcome}>
          <svg
            className="shot-map__legend-swatch"
            viewBox="-2.8 -2.8 5.6 5.6"
            aria-hidden="true"
            focusable="false"
          >
            <g className={markerShapeClass(outcome)}>
              <MarkerShape x={0} y={0} radius={1.7} outcome={outcome} />
            </g>
          </svg>
          {SHOT_OUTCOME_LABELS[outcome]}
        </span>
      ))}
      <span className="shot-map__legend-item shot-map__legend-size">
        <svg
          className="shot-map__legend-swatch"
          viewBox="-3 -3 6 6"
          aria-hidden="true"
          focusable="false"
        >
          <circle className="shot-map__legend-size-dot" cx={-1.6} cy={0} r={0.75} />
          <circle className="shot-map__legend-size-dot" cx={1.5} cy={0} r={1.9} />
        </svg>
        Size = xG
      </span>
    </div>
  );
}

function tooltipItems(details: ShotMarkerDetails): ChartTooltipItem[] {
  return [
    { key: 'period', label: 'Period / time', value: details.periodTime },
    { key: 'situation', label: 'Situation', value: details.situation },
    { key: 'shotType', label: 'Shot type', value: details.shotType },
    { key: 'distance', label: 'Distance', value: details.distance },
    { key: 'xg', label: 'xG', value: details.xg },
    { key: 'outcome', label: 'Outcome', value: details.outcome },
    { key: 'date', label: 'Date', value: details.date },
    { key: 'provider', label: 'Provider', value: details.provider },
  ];
}

function formatSourceCredit(text: string): string {
  const trimmed = text.trim();
  return /^source:/i.test(trimmed) ? trimmed : `Source: ${trimmed}`;
}

function ShotMapContent({
  data,
  teamName,
  perspectiveLabel,
}: {
  data: ShotMapData;
  teamName: string;
  perspectiveLabel: string;
}) {
  const clipId = useId().replace(/:/g, '');
  const instructionsId = useId();
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const pointerDownFocusRef = useRef(false);
  const activeMarker = useMemo(
    () =>
      activeId === null
        ? null
        : data.markers.find((marker) => marker.id === activeId) ?? null,
    [activeId, data.markers],
  );
  const activeDetails = activeMarker
    ? shotMarkerDetails(activeMarker, data.metadata)
    : null;
  const activeIndex = activeMarker ? data.markers.indexOf(activeMarker) : -1;
  const [setFrameNode, frameSize] =
    useMeasuredElement<HTMLDivElement>(FRAME_FALLBACK_SIZE);
  const [setTooltipNode, tooltipSize] = useMeasuredElement<HTMLDivElement>(
    TOOLTIP_FALLBACK_SIZE,
  );

  useEffect(() => {
    activeIdRef.current = null;
    setActiveId(null);
  }, [data.markers]);

  const selectMarker = (id: string | null) => {
    activeIdRef.current = id;
    setActiveId(id);
  };

  const handlePointer = (event: PointerEvent<HTMLDivElement>) => {
    const point = rinkPointFromClientPoint(
      event.clientX,
      event.clientY,
      event.currentTarget.getBoundingClientRect(),
    );
    if (!point) {
      return;
    }
    const nearest = findShotMarkerAtPoint(data.markers, point);
    selectMarker(nearest?.id ?? null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (data.markers.length === 0) {
      return;
    }
    const lastIndex = data.markers.length - 1;
    if (event.key === 'Escape') {
      selectMarker(null);
      return;
    }
    let nextIndex: number;
    if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = lastIndex;
    } else {
      const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
      const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
      if (!forward && !backward) {
        return;
      }
      if (activeIndex < 0) {
        nextIndex = lastIndex;
      } else {
        nextIndex = Math.min(
          lastIndex,
          Math.max(0, activeIndex + (forward ? 1 : -1)),
        );
      }
    }
    event.preventDefault();
    selectMarker(data.markers[nextIndex].id);
  };

  const placement =
    activeMarker === null
      ? null
      : placeShotMapTooltip({
          marker: activeMarker,
          frame: { width: frameSize.width, height: frameSize.height },
          tooltip: {
            width: tooltipSize.width,
            height: tooltipSize.height,
          },
          viewport:
            typeof window === 'undefined'
              ? undefined
              : {
                  width: window.innerWidth,
                  height: window.innerHeight,
                  frameLeft: frameSize.left,
                  frameTop: frameSize.top,
                },
        });
  const totalAttempts = data.totalAttempts;
  const coordinateNote =
    totalAttempts === 1
      ? `${formatAttemptCount(data.mappedAttempts)} of ${formatAttemptCount(totalAttempts)} filtered attempt has valid rink coordinates.`
      : `${formatAttemptCount(data.mappedAttempts)} of ${formatAttemptCount(totalAttempts)} filtered attempts have valid rink coordinates.`;
  const unmappedNote =
    data.unmappedAttempts > 0
      ? ` ${formatAttemptPhrase(data.unmappedAttempts)} lacked valid rink coordinates and cannot be plotted.`
      : '';

  return (
    <figure className="shot-map-panel">
      <div className="shot-map__plot-frame">
        <svg
          className="shot-map__rink"
          viewBox={`${SHOT_MAP_RINK_VIEWBOX.x} ${SHOT_MAP_RINK_VIEWBOX.y} ${SHOT_MAP_RINK_VIEWBOX.width} ${SHOT_MAP_RINK_VIEWBOX.height}`}
          role="img"
          aria-label={`Offensive-zone shot map rink for ${teamName} · ${perspectiveLabel}`}
        >
          <ShotRinkBase clipId={clipId} showHashes showAttackCue />
          <g clipPath={`url(#${clipId})`} className="shot-map__markers" aria-hidden="true">
            <ShotMarkersLayer markers={data.markers} />
            {activeMarker && (
              <g className="shot-map__active-marker">
                <circle
                  className="shot-map__marker-focus"
                  cx={activeMarker.x}
                  cy={activeMarker.y}
                  r={activeMarker.radius + 0.55}
                />
              </g>
            )}
          </g>
        </svg>
        <div
          ref={setFrameNode}
          className="shot-map__interactive"
          role="group"
          tabIndex={0}
          aria-label={`Inspect shot map for ${teamName}`}
          aria-describedby={instructionsId}
          onPointerMove={handlePointer}
          onPointerDown={(event) => {
            pointerDownFocusRef.current = true;
            handlePointer(event);
          }}
          onPointerCancel={() => {
            pointerDownFocusRef.current = false;
          }}
          onClick={() => {
            pointerDownFocusRef.current = false;
          }}
          onPointerLeave={(event) => {
            if (
              event.pointerType === 'mouse' &&
              document.activeElement !== event.currentTarget
            ) {
              selectMarker(null);
            }
          }}
          onFocus={() => {
            if (pointerDownFocusRef.current) {
              pointerDownFocusRef.current = false;
              return;
            }
            if (activeIdRef.current === null && data.markers.length > 0) {
              selectMarker(data.markers[data.markers.length - 1].id);
            }
          }}
          onBlur={() => {
            pointerDownFocusRef.current = false;
            selectMarker(null);
          }}
          onKeyDown={handleKeyDown}
        >
          {activeMarker && activeDetails && placement && (
            <div
              ref={setTooltipNode}
              className="shot-map__tooltip"
              data-placement={placement.placement}
              data-vertical={placement.vertical}
              style={{
                left: placement.left,
                top: placement.top,
                width: placement.width,
              }}
            >
              <ChartTooltip
                title={`${activeDetails.player} · ${activeDetails.team}`}
                items={tooltipItems(activeDetails)}
              />
            </div>
          )}
        </div>
      </div>
      <figcaption className="shot-map__caption">
        <ShotMapLegend />
        <p className="shot-map__instructions" id={instructionsId}>
          Hover, tap, or focus the rink and use Left and Right arrows, Home, and End to
          inspect shot attempts.
        </p>
        <p
          className="shot-map__selection"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {activeMarker
            ? shotMarkerSummary(activeMarker, data.metadata)
            : 'No shot selected. Hover, tap, or focus the rink and use the arrow keys to inspect an attempt.'}
        </p>
        <p className="shot-map__note">
          {coordinateNote} Marker size uses a square-root scale of active-model xG (0.000–
          {formatShotXg(data.maxXg)} xG). Attempts missing active-model xG use a
          fixed-size marker and never invent xG.{unmappedNote} The attack-direction cue
          points toward the net.
        </p>
        <p className="shot-map__source">
          {formatSourceCredit(data.metadata.attribution.text)} · model{' '}
          {data.metadata.modelVersion} · synced{' '}
          {formatSyncedDate(data.metadata.syncedAt)}.
        </p>
      </figcaption>
    </figure>
  );
}

export default function ShotMapPanel({
  shots,
  teamName,
  perspectiveLabel,
  metadata,
  players,
  gameDates,
  datesStatus,
  datesError,
  onRetryDates,
}: ShotMapPanelProps) {
  const data = useMemo(
    () =>
      shots.length > 0 && datesStatus === 'ready'
        ? buildShotMapData(shots, metadata, { players, gameDates })
        : null,
    [datesStatus, gameDates, metadata, players, shots],
  );

  let content: ReactNode;
  if (shots.length === 0) {
    content = (
      <StatePanel
        className="shot-map-panel__state"
        state="empty"
        title="No shots match these filters"
        description="Adjust perspective, situation, period, or shooter to see attempts."
      />
    );
  } else if (datesStatus === 'idle' || datesStatus === 'loading') {
    content = (
      <StatePanel
        className="shot-map-panel__state"
        state="loading"
        title="Loading shot map"
        description="Reading official game dates and active-model shot locations for the selected team."
      />
    );
  } else if (datesStatus === 'error') {
    content = (
      <StatePanel
        className="shot-map-panel__state"
        state="error"
        title="Shot map unavailable"
        description={
          datesError ?? 'Official game dates could not be loaded for the selected team.'
        }
        action={
          onRetryDates ? (
            <Button size="sm" onClick={onRetryDates}>
              Retry shot map
            </Button>
          ) : undefined
        }
      />
    );
  } else if (!data || data.markers.length === 0) {
    const totalAttempts = data?.totalAttempts ?? shots.length;
    content = (
      <StatePanel
        className="shot-map-panel__state"
        state="unavailable"
        title="Shot map unavailable"
        description={`None of the ${formatAttemptCount(totalAttempts)} filtered ${
          totalAttempts === 1 ? 'attempt has' : 'attempts have'
        } valid rink coordinates.`}
      />
    );
  } else {
    content = (
      <ShotMapContent
        data={data}
        teamName={teamName}
        perspectiveLabel={perspectiveLabel}
      />
    );
  }

  return (
    <Card
      as="section"
      tone="subtle"
      className="shot-lab__shot-map-panel"
      aria-labelledby="shot-lab-shot-map-title"
    >
      <SectionHeader
        className="shot-lab__panel-head"
        eyebrow="Shot map"
        title="Interactive shot map"
        titleId="shot-lab-shot-map-title"
        description={`${teamName} · ${perspectiveLabel}: filtered active-model shot attempts plotted on an offensive-zone rink, sized by xG, and styled by outcome.`}
      />
      <div className="shot-map-panel__body">{content}</div>
    </Card>
  );
}
