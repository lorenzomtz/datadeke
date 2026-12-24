import {
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useTeamContext } from '../context/TeamContext';
import { usePlayerIndex } from '../hooks/usePlayerIndex';
import {
  HIGH_DANGER_DISTANCE_FEET,
  HIGH_DANGER_HALF_ANGLE_DEGREES,
} from '../lib/derivedAnalytics';
import {
  OFFENSIVE_ZONE_RINK,
  SHOT_MAP_RINK_VIEWBOX,
} from '../lib/rinkGeometry';
import {
  SHOT_MAP_HEX_RADIUS,
  buildShotMapPreview,
  type ShotMapBin,
  type ShotMapPreviewData,
} from '../lib/shotMapPreview';
import { formatXgValue } from '../lib/teamOverview';
import { formatXgShare } from '../lib/teamDirectory';
import ActiveModelCredit from './ActiveModelCredit';
import CapabilityGate from './CapabilityGate';
import {
  ButtonLink,
  Card,
  ChartTooltip,
  MetricValue,
  SectionHeader,
  StatePanel,
} from './ui';

function formatInteger(value: number): string {
  return String(Math.round(value));
}

const HEAT_STOPS = [
  { token: '--dd-heat-low', at: 0 },
  { token: '--dd-heat-mid', at: 0.5 },
  { token: '--dd-heat-high', at: 1 },
] as const;

const HEAT_RAMP = `linear-gradient(90deg, ${HEAT_STOPS.map(
  (stop) => `var(${stop.token})`,
).join(', ')})`;

function heatFill(intensity: number): string {
  const clamped = Math.max(0, Math.min(1, intensity));
  const upperIndex = clamped <= 0.5 ? 1 : 2;
  const lower = HEAT_STOPS[upperIndex - 1];
  const upper = HEAT_STOPS[upperIndex];
  if (clamped <= lower.at) {
    return `var(${lower.token})`;
  }
  if (clamped >= upper.at) {
    return `var(${upper.token})`;
  }
  const pct = Math.round(
    ((clamped - lower.at) / (upper.at - lower.at)) * 100,
  );
  return `color-mix(in srgb, var(${upper.token}) ${pct}%, var(${lower.token}))`;
}

function formatDistance(value: number): string {
  return `${value.toFixed(1)} ft`;
}

function binTitle(bin: ShotMapBin): string {
  return `Shot bin: ${bin.attempts} attempts, ${formatXgValue(bin.xg)} xG · Leading shooter: ${bin.leadingShooter.name} (${bin.leadingShooter.attempts} attempts, ${formatXgValue(bin.leadingShooter.xg)} xG)`;
}

function RinkBase({ clipId }: { clipId: string }) {
  const rink = OFFENSIVE_ZONE_RINK;
  return (
    <>
      <defs>
        <clipPath id={clipId}>
          <path d={rink.boards} />
        </clipPath>
      </defs>
      <path className="shot-map__boards" d={rink.boards} />
      <path className="shot-map__center-line" d={rink.centerLine} />
      <path className="shot-map__blue-line" d={rink.blueLine} />
      <path className="shot-map__goal-line" d={rink.goalLine} />
      <path className="shot-map__center-circle" d={rink.centerCircle} />
      <path className="shot-map__faceoff-circle" d={rink.faceoffCircles[0]} />
      <path className="shot-map__faceoff-circle" d={rink.faceoffCircles[1]} />
      <path className="shot-map__faceoff-dot" d={rink.faceoffDots[0]} />
      <path className="shot-map__faceoff-dot" d={rink.faceoffDots[1]} />
      <path className="shot-map__crease" d={rink.crease} />
      <path className="shot-map__net" d={rink.net} />
      <path className="shot-map__trapezoid" d={rink.trapezoid[0]} />
      <path className="shot-map__trapezoid" d={rink.trapezoid[1]} />
    </>
  );
}

function ShotMapContent({ data, teamName }: { data: ShotMapPreviewData; teamName: string }) {
  const clipId = useId().replace(/:/g, '');
  const instructionsId = useId();
  const [activeBinId, setActiveBinId] = useState<string | null>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const activeBin = data.bins.find((bin) => bin.id === activeBinId) ?? null;
  const activeIndex = activeBinId
    ? data.bins.findIndex((bin) => bin.id === activeBinId)
    : -1;

  const selectBinIndex = (index: number) => {
    if (data.bins.length === 0) {
      return;
    }
    const nextIndex = Math.max(0, Math.min(data.bins.length - 1, index));
    setActiveBinId(data.bins[nextIndex].id);
  };

  const handlePointer = (event: PointerEvent<HTMLDivElement>) => {
    const surface = surfaceRef.current;
    if (!surface) {
      return;
    }
    const rect = surface.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 85 - 42.5;
    let nearest: ShotMapBin | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const bin of data.bins) {
      const distance = Math.hypot(bin.x - x, bin.y - y);
      if (distance < nearestDistance) {
        nearest = bin;
        nearestDistance = distance;
      }
    }
    if (nearest && nearestDistance <= SHOT_MAP_HEX_RADIUS * 1.5) {
      setActiveBinId((current) => (current === nearest.id ? current : nearest.id));
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (data.bins.length === 0) {
      return;
    }
    const lastIndex = data.bins.length - 1;
    let next = activeIndex >= 0 ? activeIndex : lastIndex;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = Math.max(0, next - 1);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = Math.min(lastIndex, next + 1);
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = lastIndex;
    } else if (event.key === 'Escape') {
      setActiveBinId(null);
      return;
    } else {
      return;
    }
    event.preventDefault();
    selectBinIndex(next);
  };

  const stats = [
    { key: 'attempts', label: 'Attempts', result: data.stats.attempts, format: formatInteger },
    { key: 'goals', label: 'Mapped goals', result: data.stats.mappedGoals, format: formatInteger },
    { key: 'xg', label: 'Expected goals', result: data.stats.expectedGoals, format: formatXgValue },
    {
      key: 'distance',
      label: 'Avg shot distance',
      result: data.stats.averageShotDistanceFeet,
      format: formatDistance,
    },
    {
      key: 'high-danger',
      label: `High-danger xG share (<${HIGH_DANGER_DISTANCE_FEET} ft, ±${HIGH_DANGER_HALF_ANGLE_DEGREES}°)`,
      result: data.stats.highDangerXgShare,
      format: formatXgShare,
    },
  ];

  return (
    <>
      <div className="shot-map__layout">
        <figure className="shot-map__figure">
          <div className="shot-map__plot-frame">
            <svg
              className="shot-map__rink"
              viewBox={`${SHOT_MAP_RINK_VIEWBOX.x} ${SHOT_MAP_RINK_VIEWBOX.y} ${SHOT_MAP_RINK_VIEWBOX.width} ${SHOT_MAP_RINK_VIEWBOX.height}`}
              role="img"
              aria-label={`Offensive-zone shot xG density rink for ${teamName}`}
            >
              <RinkBase clipId={clipId} />
              <g clipPath={`url(#${clipId})`} className="shot-map__bins">
                {data.bins.map((bin) => (
                  <path
                    key={bin.id}
                    className={`shot-map__bin${bin.id === activeBinId ? ' is-active' : ''}`}
                    d={data.hexPath}
                    transform={`translate(${bin.x} ${bin.y})`}
                    fillOpacity={bin.opacity}
                    style={{ fill: heatFill(bin.intensity) }}
                  />
                ))}
              </g>
            </svg>
            <div
              ref={surfaceRef}
              className="shot-map__interactive"
              role="group"
              tabIndex={0}
              aria-label={`Inspect shot-map xG bins for ${teamName}`}
              aria-describedby={instructionsId}
              onPointerMove={handlePointer}
              onPointerDown={handlePointer}
              onPointerLeave={(event) => {
                if (
                  event.pointerType === 'mouse' &&
                  document.activeElement !== surfaceRef.current
                ) {
                  setActiveBinId(null);
                }
              }}
              onKeyDown={handleKeyDown}
              onFocus={() => {
                if (activeIndex < 0 && data.bins.length > 0) {
                  selectBinIndex(data.bins.length - 1);
                }
              }}
            >
              {activeBin && (
                <div className="shot-map__tooltip">
                  <ChartTooltip
                    title={`Shot bin · ${activeBin.attempts} attempts`}
                    items={[
                      { label: 'Goals', value: String(activeBin.goals) },
                      { label: 'xG sum', value: formatXgValue(activeBin.xg) },
                      {
                        label: 'Leading shooter',
                        value: `${activeBin.leadingShooter.name} (${activeBin.leadingShooter.attempts})`,
                      },
                    ]}
                  />
                </div>
              )}
              <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                {activeBin ? binTitle(activeBin) : ''}
              </p>
            </div>
          </div>
          <figcaption className="shot-map__caption">
            <div
              className="shot-map__legend"
              aria-label={`xG heat legend from 0 to ${formatXgValue(data.colorCeiling)} xG per bin`}
            >
              <span>Low xG</span>
              <span
                className="shot-map__legend-ramp"
                style={{ background: HEAT_RAMP }}
                aria-hidden="true"
              />
              <span>High xG</span>
              <span className="shot-map__legend-scale">
                0–{formatXgValue(data.colorCeiling)} xG per bin
              </span>
            </div>
            <p className="shot-map__instructions" id={instructionsId}>
              Hover, tap, or focus the rink and use Left/Right arrows, Home, and End to inspect
              bins.
            </p>
            <p className="shot-map__note">
              Mapped {data.mappedAttempts} of {data.totalAttempts} shot attempts in the offensive
              zone. Bin color and opacity scale with bin xG and cap at the 90th-percentile bin xG (
              {formatXgValue(data.colorCeiling)}) so the slot stays readable; low-count bins are
              thinned for large samples. Summary metrics are derived from active-model shot
              records; high danger uses DataDeke’s under {HIGH_DANGER_DISTANCE_FEET} ft and ±
              {HIGH_DANGER_HALF_ANGLE_DEGREES}° center-angle rule.
            </p>
          </figcaption>
        </figure>

        <dl className="shot-map__stats" aria-label="Shot-map summary statistics">
          {stats.map((stat) => (
            <div className="shot-map__stat" key={stat.key}>
              <dt>{stat.label}</dt>
              <dd>
                <MetricValue result={stat.result} format={stat.format} showMetadata={false} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}

export default function ShotMapPreview() {
  const {
    leagueStatus,
    selectedTeam,
    activeModel,
    activeModelOption,
    activeModelStatus,
    activeProviderSnapshot,
  } = useTeamContext();
  const { players, status: playerIndexStatus } = usePlayerIndex();

  const previewResult = useMemo(() => {
    if (
      leagueStatus !== 'ready' ||
      !selectedTeam ||
      activeModelStatus !== 'ready' ||
      !activeProviderSnapshot ||
      playerIndexStatus !== 'ready'
    ) {
      return null;
    }
    return buildShotMapPreview(activeProviderSnapshot, selectedTeam.team.abbrev, { players });
  }, [
    activeModelStatus,
    activeProviderSnapshot,
    leagueStatus,
    playerIndexStatus,
    players,
    selectedTeam,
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
  const canOpenShotLab =
    previewResult?.value != null &&
    activeModelOption?.capabilities?.shotLevel === true &&
    activeModelStatus === 'ready';
  let content: ReactNode;

  if (playerIndexStatus !== 'ready') {
    content = (
      <StatePanel
        state="loading"
        title="Loading shot map"
        description="Reading shot attempts, coordinates, and player identities for the selected team."
      />
    );
  } else if (previewResult && previewResult.value === null) {
    content = (
      <StatePanel
        state="unavailable"
        title="Shot-map preview unavailable"
        description={
          previewResult.reason ?? 'Shot-level xG shot attempts are unavailable for this model.'
        }
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else if (previewResult?.value) {
    content = <ShotMapContent data={previewResult.value} teamName={selectedTeam.team.name} />;
  } else {
    content = (
      <StatePanel
        state="loading"
        title="Preparing shot map"
        description="Waiting for active-model shot records."
      />
    );
  }

  return (
    <section className="section shot-map-preview" aria-labelledby="shot-map-preview-title">
      <div className="container">
        <Card className="shot-map-preview__card">
          <SectionHeader
            className="shot-map-preview__section-head"
            eyebrow="Shot quality"
            title="Shot-map xG density preview"
            titleId="shot-map-preview-title"
            description="Where the selected team generates shot quality across the offensive zone, using active-model shot xG."
            actions={
              canOpenShotLab ? (
                <ButtonLink href="#/shot-lab" variant="ghost" size="sm">
                  Open Shot Lab
                </ButtonLink>
              ) : undefined
            }
          />
          <CapabilityGate capability="team" title="Shot-map preview unavailable">
            <CapabilityGate capability="shotLevel" title="Shot-map preview unavailable">
              {content}
            </CapabilityGate>
          </CapabilityGate>
          {modelCredit && (
            <ActiveModelCredit
              className="shot-map-preview__credit"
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
