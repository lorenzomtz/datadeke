import {
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTeamContext } from '../context/TeamContext';
import { usePlayerIndex } from '../hooks/usePlayerIndex';
import {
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

function formatDistance(value: number): string {
  return `${value.toFixed(1)} ft`;
}

function formatPercent(value: number): string {
  return formatXgShare(value);
}

function binTitle(bin: ShotMapBin): string {
  const shooter = bin.leadingShooter
    ? `${bin.leadingShooter.name} (${bin.leadingShooter.attempts} attempts, ${formatXgValue(bin.leadingShooter.xg)} xG)`
    : 'Unattributed';
  return `Shot bin: ${bin.attempts} attempts, ${formatXgValue(bin.xg)} xG · Leading shooter: ${shooter}`;
}

function RinkBase({ clipId }: { clipId: string }) {
  const boardsPath =
    'M 0 -42.5 H 78 A 22 22 0 0 1 100 -20.5 V 20.5 A 22 22 0 0 1 78 42.5 H 0 Z';
  return (
    <>
      <defs>
        <clipPath id={clipId}>
          <path d={boardsPath} />
        </clipPath>
      </defs>
      <path className="shot-map__boards" d={boardsPath} />
      <line className="shot-map__center-line" x1="0" y1="-42.5" x2="0" y2="42.5" />
      <line className="shot-map__blue-line" x1="25" y1="-42.5" x2="25" y2="42.5" />
      <line className="shot-map__goal-line" x1="89" y1="-42.5" x2="89" y2="42.5" />
      <path className="shot-map__center-circle" d="M 0 -15 A 15 15 0 0 1 0 15" />
      <circle className="shot-map__faceoff-circle" cx="69" cy="-22" r="15" />
      <circle className="shot-map__faceoff-circle" cx="69" cy="22" r="15" />
      <circle className="shot-map__faceoff-dot" cx="69" cy="-22" r="1" />
      <circle className="shot-map__faceoff-dot" cx="69" cy="22" r="1" />
      <path className="shot-map__crease" d="M 89 -6 A 6 6 0 0 0 89 6 Z" />
      <rect className="shot-map__net" x="89" y="-3" width="4" height="6" rx="1" />
      <line className="shot-map__trapezoid" x1="89" y1="-11" x2="100" y2="-7" />
      <line className="shot-map__trapezoid" x1="89" y1="11" x2="100" y2="7" />
    </>
  );
}

function ShotMapContent({ data, teamName }: { data: ShotMapPreviewData; teamName: string }) {
  const clipId = useId().replace(/:/g, '');
  const [activeBinId, setActiveBinId] = useState<string | null>(null);
  const activeBin = data.bins.find((bin) => bin.id === activeBinId) ?? null;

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
      label: 'High-danger xG share (≤20 ft)',
      result: data.stats.highDangerXgShare,
      format: formatPercent,
    },
  ];

  return (
    <>
      <div className="shot-map__layout">
        <figure className="shot-map__figure">
          <div className="shot-map__plot-frame">
            <svg
              className="shot-map__rink"
              viewBox="0 -42.5 100 85"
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
                    fill="var(--dd-chart-1)"
                    fillOpacity={Number((0.08 + bin.intensity * 0.84).toFixed(3))}
                    onPointerEnter={() => setActiveBinId(bin.id)}
                    onPointerDown={() => setActiveBinId(bin.id)}
                    onPointerLeave={(event) => {
                      if (event.pointerType === 'mouse') {
                        setActiveBinId(null);
                      }
                    }}
                  >
                    <title>{binTitle(bin)}</title>
                  </path>
                ))}
              </g>
            </svg>
            {activeBin && (
              <div className="shot-map__tooltip">
                <ChartTooltip
                  title={`Shot bin · ${activeBin.attempts} attempts`}
                  items={[
                    { label: 'Goals', value: String(activeBin.goals) },
                    { label: 'xG sum', value: formatXgValue(activeBin.xg) },
                    {
                      label: 'Leading shooter',
                      value: activeBin.leadingShooter
                        ? `${activeBin.leadingShooter.name} (${activeBin.leadingShooter.attempts})`
                        : 'Unattributed',
                    },
                  ]}
                />
              </div>
            )}
          </div>
          <figcaption className="shot-map__caption">
            <div className="shot-map__legend" aria-label="xG heat legend">
              <span>Low xG</span>
              <span className="shot-map__legend-ramp" aria-hidden="true" />
              <span>High xG</span>
            </div>
            <p className="shot-map__note">
              Mapped {data.mappedAttempts} of {data.totalAttempts} shot attempts in the offensive
              zone. Bin color caps at the 90th-percentile bin xG ({formatXgValue(data.colorCeiling)}
              ) so the slot stays readable; low-count bins are thinned for large samples.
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
    activeModelOption?.capabilities?.shotLevel === true && activeModelStatus === 'ready';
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
