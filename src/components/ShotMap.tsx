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
import type { ShotLabViewMode } from '../lib/shotLabFilters';
import type { ShotPoint } from '../lib/shotGeometry';
import {
  SHOT_HEAT_BIN_RADIUS,
  SHOT_HEAT_RAMP,
  buildShotHeatData,
  findShotHeatBinAtPoint,
  formatShotHeatBinDetails,
  shotHeatFill,
  shotHeatFillOpacity,
  type ShotHeatBin,
  type ShotHeatBinDetails,
  type ShotHeatData,
} from '../lib/shotHeat';
import {
  SHOT_MAP_DEFAULT_ZOOM,
  SHOT_MAP_MAX_ZOOM,
  SHOT_MAP_MIN_ZOOM,
  SHOT_MAP_TOOLTIP_FALLBACK_HEIGHT,
  SHOT_MAP_TOOLTIP_WIDTH,
  SHOT_MAP_ZOOM_STEP,
  SHOT_OUTCOME_LABELS,
  SHOT_OUTCOMES,
  buildShotMapData,
  clampShotMapZoom,
  findShotMarkerAtPoint,
  formatShotMapZoom,
  formatShotXg,
  isShotMapPointVisible,
  placeShotMapTooltip,
  rinkPointFromClientPoint,
  shotMapViewBoxForZoom,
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
  viewMode: ShotLabViewMode;
  datesError?: string | null;
  onRetryDates?: () => void;
}

type ActiveSelection =
  | { kind: 'marker'; id: string }
  | { kind: 'bin'; id: string }
  | null;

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

const ShotHeatBinsLayer = memo(function ShotHeatBinsLayer({
  bins,
  hexPath,
  viewMode,
}: {
  bins: readonly ShotHeatBin[];
  hexPath: string;
  viewMode: 'xgHeat' | 'both';
}) {
  return (
    <>
      {bins.map((bin) => (
        <path
          key={bin.id}
          className="shot-map__heat-bin"
          data-bin-id={bin.id}
          d={hexPath}
          transform={`translate(${bin.x} ${bin.y})`}
          fillOpacity={shotHeatFillOpacity(bin, viewMode)}
          style={{ fill: shotHeatFill(bin.intensity) }}
        />
      ))}
    </>
  );
});

function ShotMapLegend() {
  return (
    <div className="shot-map__legend" role="group" aria-label="Shot map legend">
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

function ShotHeatLegend({ colorCeiling }: { colorCeiling: number }) {
  return (
    <div
      className="shot-map__legend shot-map__heat-legend"
      role="group"
      aria-label="xG heat legend"
    >
      <span className="shot-map__legend-item">Low</span>
      <span
        className="shot-map__legend-ramp"
        style={{ background: SHOT_HEAT_RAMP }}
        aria-hidden="true"
      />
      <span className="shot-map__legend-item">High</span>
      <span className="shot-map__legend-scale">
        0–{formatShotXg(colorCeiling)} summed xG per bin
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

function binTooltipItems(details: ShotHeatBinDetails): ChartTooltipItem[] {
  return [
    { key: 'attempts', label: 'Attempts', value: details.attempts },
    { key: 'xg', label: 'Summed xG', value: details.xg },
    { key: 'leading', label: 'Leading shooter', value: details.leadingShooter },
    { key: 'provider', label: 'Provider', value: details.provider },
  ];
}

function formatSourceCredit(text: string): string {
  const trimmed = text.trim();
  return /^source:/i.test(trimmed) ? trimmed : `Source: ${trimmed}`;
}

function buildHeatNote(heat: ShotHeatData): string {
  if (heat.bins.length === 0) {
    return `No offensive-zone heat bins: none of the ${formatAttemptCount(heat.totalAttempts)} filtered attempts have active-model xG and offensive-zone coordinates.`;
  }
  const coverage = heat.thinningApplied
    ? ` One-off bins were thinned for readability: showing ${formatAttemptCount(heat.bins.length)} of ${formatAttemptCount(heat.rawBinCount)} bins (${formatAttemptCount(heat.binnedAttempts)} of ${formatAttemptCount(heat.eligibleAttempts)} eligible attempts).`
    : ` All ${formatAttemptCount(heat.bins.length)} bins are shown.`;
  return `Heat bins use ${formatAttemptCount(heat.eligibleAttempts)} of ${formatAttemptCount(heat.totalAttempts)} filtered attempts with active-model xG in the offensive zone.${coverage} Bin color uses a square-root transform of summed xG capped at the 90th-percentile bin xG (${formatShotXg(heat.colorCeiling)} xG), with opacity scaling with summed xG. Attempts without active-model xG or outside the offensive zone are excluded from heat bins.`;
}

function ShotMapContent({
  data,
  heat,
  viewMode,
  teamName,
  perspectiveLabel,
}: {
  data: ShotMapData;
  heat: ShotHeatData;
  viewMode: ShotLabViewMode;
  teamName: string;
  perspectiveLabel: string;
}) {
  const clipId = useId().replace(/:/g, '');
  const heatClipId = useId().replace(/:/g, '');
  const instructionsId = useId();
  const showMarkers = viewMode !== 'xgHeat';
  const showHeat = viewMode !== 'shots' && heat.bins.length > 0;
  const [activeSelection, setActiveSelection] = useState<ActiveSelection>(null);
  const activeSelectionRef = useRef<ActiveSelection>(null);
  const pointerDownFocusRef = useRef(false);
  const activeMarker =
    activeSelection?.kind === 'marker' && showMarkers
      ? data.markers.find((marker) => marker.id === activeSelection.id) ?? null
      : null;
  const activeBin =
    activeSelection?.kind === 'bin' && showHeat
      ? heat.bins.find((bin) => bin.id === activeSelection.id) ?? null
      : null;
  const activeDetails = activeMarker
    ? shotMarkerDetails(activeMarker, data.metadata)
    : null;
  const activeBinDetails = activeBin
    ? formatShotHeatBinDetails(activeBin, data.metadata)
    : null;
  const [zoom, setZoom] = useState(SHOT_MAP_DEFAULT_ZOOM);
  const viewBox = useMemo(() => shotMapViewBoxForZoom(zoom), [zoom]);
  const visibleMarkers = useMemo(
    () =>
      data.markers.filter((marker) =>
        isShotMapPointVisible(marker, viewBox, marker.radius),
      ),
    [data.markers, viewBox],
  );
  const visibleBins = useMemo(
    () =>
      heat.bins.filter((bin) =>
        isShotMapPointVisible(bin, viewBox, SHOT_HEAT_BIN_RADIUS),
      ),
    [heat.bins, viewBox],
  );
  const [setFrameNode, frameSize] =
    useMeasuredElement<HTMLDivElement>(FRAME_FALLBACK_SIZE);
  const [setTooltipNode, tooltipSize] = useMeasuredElement<HTMLDivElement>(
    TOOLTIP_FALLBACK_SIZE,
  );

  useEffect(() => {
    activeSelectionRef.current = null;
    setActiveSelection(null);
  }, [data.markers, heat.bins, viewMode, zoom]);

  const selectTarget = (next: ActiveSelection) => {
    const current = activeSelectionRef.current;
    if (current === next) {
      return;
    }
    if (
      current !== null &&
      next !== null &&
      current.kind === next.kind &&
      current.id === next.id
    ) {
      return;
    }
    activeSelectionRef.current = next;
    setActiveSelection(next);
  };

  const selectionAtPoint = (point: ShotPoint): ActiveSelection => {
    if (showMarkers) {
      const marker = findShotMarkerAtPoint(visibleMarkers, point);
      if (marker) {
        return { kind: 'marker', id: marker.id };
      }
    }
    if (showHeat) {
      const bin = findShotHeatBinAtPoint(visibleBins, point);
      if (bin) {
        return { kind: 'bin', id: bin.id };
      }
    }
    return null;
  };

  const handlePointer = (event: PointerEvent<HTMLDivElement>) => {
    const point = rinkPointFromClientPoint(
      event.clientX,
      event.clientY,
      event.currentTarget.getBoundingClientRect(),
      viewBox,
    );
    if (!point) {
      return;
    }
    selectTarget(selectionAtPoint(point));
  };

  const applyZoom = (nextZoom: number) => {
    const clamped = clampShotMapZoom(nextZoom);
    if (clamped === zoom) {
      return;
    }
    selectTarget(null);
    setZoom(clamped);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      selectTarget(null);
      return;
    }
    const canToggleLayers =
      viewMode === 'both' &&
      showMarkers &&
      showHeat &&
      visibleMarkers.length > 0 &&
      visibleBins.length > 0;
    if (
      canToggleLayers &&
      (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar')
    ) {
      event.preventDefault();
      if (activeBin !== null) {
        selectTarget({
          kind: 'marker',
          id: visibleMarkers[visibleMarkers.length - 1].id,
        });
      } else {
        selectTarget({
          kind: 'bin',
          id: visibleBins[visibleBins.length - 1].id,
        });
      }
      return;
    }
    const preferBins =
      activeBin !== null || viewMode === 'xgHeat' || !showMarkers;
    const collection = preferBins && showHeat && visibleBins.length > 0
      ? {
          kind: 'bin' as const,
          items: visibleBins,
          activeIndex: activeBin ? visibleBins.indexOf(activeBin) : -1,
        }
      : showMarkers && visibleMarkers.length > 0
        ? {
            kind: 'marker' as const,
            items: visibleMarkers,
            activeIndex: activeMarker
              ? visibleMarkers.indexOf(activeMarker)
              : -1,
          }
        : showHeat && visibleBins.length > 0
          ? {
              kind: 'bin' as const,
              items: visibleBins,
              activeIndex: activeBin ? visibleBins.indexOf(activeBin) : -1,
            }
          : null;
    if (!collection) {
      return;
    }
    const lastIndex = collection.items.length - 1;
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
      if (collection.activeIndex < 0) {
        nextIndex = lastIndex;
      } else {
        nextIndex = Math.min(
          lastIndex,
          Math.max(0, collection.activeIndex + (forward ? 1 : -1)),
        );
      }
    }
    event.preventDefault();
    selectTarget({
      kind: collection.kind,
      id: collection.items[nextIndex].id,
    });
  };

  const initialSelection = (): ActiveSelection => {
    if (viewMode === 'xgHeat' && visibleBins.length > 0) {
      return { kind: 'bin', id: visibleBins[visibleBins.length - 1].id };
    }
    if (showMarkers && visibleMarkers.length > 0) {
      return {
        kind: 'marker',
        id: visibleMarkers[visibleMarkers.length - 1].id,
      };
    }
    if (showHeat && visibleBins.length > 0) {
      return { kind: 'bin', id: visibleBins[visibleBins.length - 1].id };
    }
    return null;
  };

  const activePosition = activeMarker ?? activeBin;
  const placement =
    activePosition === null
      ? null
      : placeShotMapTooltip({
          marker: activePosition,
          frame: { width: frameSize.width, height: frameSize.height },
          tooltip: {
            width: tooltipSize.width,
            height: tooltipSize.height,
          },
          viewBox,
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
  const markerNote = showMarkers
    ? `${coordinateNote} Marker size uses a square-root scale of active-model xG (0.000–${formatShotXg(data.maxXg)} xG). Attempts missing active-model xG use a fixed-size marker and never invent xG.${unmappedNote} The attack-direction cue points toward the net.`
    : '';
  const heatNote = viewMode !== 'shots' ? buildHeatNote(heat) : '';
  const note = [markerNote, heatNote].filter(Boolean).join(' ');
  const instructions =
    viewMode === 'xgHeat'
      ? 'Hover, tap, or focus the rink and use Left and Right arrows, Home, and End to inspect xG heat bins. Use the zoom controls to zoom in or out.'
      : viewMode === 'shots'
        ? 'Hover, tap, or focus the rink and use Left and Right arrows, Home, and End to inspect shot attempts. Use the zoom controls to zoom in or out.'
        : 'Hover, tap, or focus the rink and use Left and Right arrows, Home, and End to inspect shot markers and xG heat bins. Press Enter or Space to switch between markers and bins. Use the zoom controls to zoom in or out.';
  const selectionText =
    activeMarker && activeDetails
      ? shotMarkerSummary(activeMarker, data.metadata)
      : activeBin && activeBinDetails
        ? activeBinDetails.summary
        : viewMode === 'xgHeat'
          ? 'No heat bin selected. Hover, tap, or focus the rink and use the arrow keys to inspect a bin.'
          : 'No shot selected. Hover, tap, or focus the rink and use the arrow keys to inspect an attempt.';

  return (
    <figure className="shot-map-panel" data-view-mode={viewMode} data-zoom={zoom}>
      <div className="shot-map__plot-frame">
        <svg
          className="shot-map__rink"
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
          role="img"
          aria-label={`Offensive-zone shot map rink for ${teamName} · ${perspectiveLabel}`}
        >
          <ShotRinkBase
            clipId={clipId}
            offensiveZoneClipId={heatClipId}
            showHashes
            showAttackCue
          />
          {showHeat && (
            <g
              clipPath={`url(#${heatClipId})`}
              className="shot-map__heat-bins"
              aria-hidden="true"
            >
              <ShotHeatBinsLayer
                bins={heat.bins}
                hexPath={heat.hexPath}
                viewMode={viewMode === 'both' ? 'both' : 'xgHeat'}
              />
              {activeBin && (
                <path
                  className="shot-map__heat-bin-active"
                  data-active-bin-id={activeBin.id}
                  d={heat.hexPath}
                  transform={`translate(${activeBin.x} ${activeBin.y})`}
                />
              )}
            </g>
          )}
          {showMarkers && (
            <g
              clipPath={`url(#${clipId})`}
              className="shot-map__markers"
              aria-hidden="true"
            >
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
          )}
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
              selectTarget(null);
            }
          }}
          onFocus={() => {
            if (pointerDownFocusRef.current) {
              pointerDownFocusRef.current = false;
              return;
            }
            if (activeSelectionRef.current === null) {
              selectTarget(initialSelection());
            }
          }}
          onBlur={() => {
            pointerDownFocusRef.current = false;
            selectTarget(null);
          }}
          onKeyDown={handleKeyDown}
        >
          {placement && (activeMarker || activeBin) && (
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
              {activeMarker && activeDetails ? (
                <ChartTooltip
                  title={`${activeDetails.player} · ${activeDetails.team}`}
                  items={tooltipItems(activeDetails)}
                />
              ) : activeBin && activeBinDetails ? (
                <ChartTooltip
                  title={activeBinDetails.title}
                  items={binTooltipItems(activeBinDetails)}
                />
              ) : null}
            </div>
          )}
        </div>
      </div>
      <figcaption className="shot-map__caption">
        <div
          className="shot-map__toolbar"
          role="group"
          aria-label="Shot map zoom controls"
        >
          <span className="shot-map__zoom-label">Zoom</span>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Zoom out"
            disabled={zoom <= SHOT_MAP_MIN_ZOOM}
            onClick={() => applyZoom(zoom - SHOT_MAP_ZOOM_STEP)}
          >
            −
          </Button>
          <output
            className="shot-map__zoom-level"
            aria-label="Shot map zoom level"
            aria-live="polite"
            aria-atomic="true"
          >
            {formatShotMapZoom(zoom)}
          </output>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Zoom in"
            disabled={zoom >= SHOT_MAP_MAX_ZOOM}
            onClick={() => applyZoom(zoom + SHOT_MAP_ZOOM_STEP)}
          >
            +
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={zoom === SHOT_MAP_DEFAULT_ZOOM}
            onClick={() => applyZoom(SHOT_MAP_DEFAULT_ZOOM)}
          >
            Reset zoom
          </Button>
        </div>
        <div className="shot-map__legends">
          {showMarkers && <ShotMapLegend />}
          {showHeat && <ShotHeatLegend colorCeiling={heat.colorCeiling} />}
        </div>
        <p className="shot-map__instructions" id={instructionsId}>
          {instructions}
        </p>
        <p
          className="shot-map__selection"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {selectionText}
        </p>
        <p className="shot-map__note">{note}</p>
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
  viewMode,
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
  const heat = useMemo(
    () =>
      shots.length > 0 && datesStatus === 'ready'
        ? buildShotHeatData(shots, metadata, { players })
        : null,
    [datesStatus, metadata, players, shots],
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
  } else if (viewMode === 'xgHeat' && (!heat || heat.bins.length === 0)) {
    const totalAttempts = heat?.totalAttempts ?? shots.length;
    content = (
      <StatePanel
        className="shot-map-panel__state"
        state="empty"
        title="No heat bins for these filters"
        description={`None of the ${formatAttemptCount(totalAttempts)} filtered attempts have active-model xG and offensive-zone coordinates.`}
      />
    );
  } else if (!data || !heat || data.markers.length === 0) {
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
        heat={heat}
        viewMode={viewMode}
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
        description={`${teamName} · ${perspectiveLabel}: filtered active-model shot attempts on an offensive-zone rink, with xG hexbin heat and xG-sized outcome markers.`}
      />
      <div className="shot-map-panel__body">{content}</div>
    </Card>
  );
}
