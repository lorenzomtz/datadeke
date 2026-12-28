import { useMemo } from 'react';
import type { PlayerRef, ProviderValueMetadata, Shot } from '../types/data';
import type { ShotLabPerspective } from '../lib/shotLabFilters';
import { formatInteger } from '../lib/numberFormat';
import { formatSyncedDate } from '../lib/teamDirectory';
import {
  buildTopShooters,
  formatTopShooterXg,
  type TopShooterRow,
} from '../lib/topShooters';
import {
  Avatar,
  Card,
  Chip,
  ProvenanceBadge,
  SectionHeader,
  StatePanel,
} from './ui';

export interface TopShootersPanelProps {
  shots: readonly Shot[];
  players: readonly PlayerRef[] | null;
  perspective: ShotLabPerspective;
  perspectiveLabel: string;
  selectedTeamName: string;
  selectedTeamAbbrev: string;
  metadata: ProviderValueMetadata;
}

function formatAttemptCount(count: number): string {
  return `${formatInteger(count)} ${count === 1 ? 'attempt' : 'attempts'}`;
}

function formatGoalCount(count: number): string {
  return `${formatInteger(count)} ${count === 1 ? 'goal' : 'goals'}`;
}

function ShooterRow({ row, perspective }: { row: TopShooterRow; perspective: ShotLabPerspective }) {
  return (
    <li className="top-shooter" data-player-key={row.key}>
      <span className="top-shooter__rank" aria-hidden="true">
        {row.rank}
      </span>
      <Avatar
        name={row.name}
        src={row.headshotUrl ?? undefined}
        size="sm"
        className="top-shooter__avatar"
      />
      <span className="top-shooter__identity">
        <span className="top-shooter__name">{row.name}</span>
        <span className="top-shooter__meta">
          {`${row.teamAbbrev} · ${row.positionCode ?? '—'} · ${formatAttemptCount(
            row.attempts,
          )} · ${formatGoalCount(row.goals)}`}
        </span>
      </span>
      <span className="top-shooter__value">{`${formatTopShooterXg(row.xg)} xG`}</span>
      <span className="top-shooter__bar" aria-hidden="true">
        <span
          className={`top-shooter__bar-fill top-shooter__bar-fill--${perspective}`}
          style={{ width: `${row.barPct}%` }}
        />
      </span>
    </li>
  );
}

export default function TopShootersPanel({
  shots,
  players,
  perspective,
  perspectiveLabel,
  selectedTeamName,
  selectedTeamAbbrev,
  metadata,
}: TopShootersPanelProps) {
  const data = useMemo(
    () =>
      buildTopShooters(shots, {
        players,
        perspective,
        selectedTeamAbbrev,
      }),
    [perspective, players, selectedTeamAbbrev, shots],
  );
  const chipLabel =
    perspective === 'for'
      ? `${perspectiveLabel} · ${selectedTeamAbbrev}`
      : `${perspectiveLabel} · OPP`;

  return (
    <Card
      as="section"
      tone="subtle"
      className="shot-lab__top-shooters-panel"
      aria-labelledby="shot-lab-top-shooters-title"
    >
      <SectionHeader
        className="shot-lab__panel-head"
        title="Top shooters"
        titleId="shot-lab-top-shooters-title"
        description={`Top five shooters by summed active-model xG · ${
          perspective === 'for' ? selectedTeamName : `${selectedTeamName} opponents`
        }`}
        actions={
          <Chip dot tone="accent">
            {chipLabel}
          </Chip>
        }
      />
      <div className="top-shooters__body">
        {data.rows.length === 0 ? (
          <StatePanel
            className="top-shooters__state"
            state="empty"
            title="No shooters match these filters"
            description="Adjust perspective, situation, period, or shooter to rank shot generators."
          />
        ) : (
          <ol
            className="top-shooters__list"
            aria-label="Top shooters by expected goals"
          >
            {data.rows.map((row) => (
              <ShooterRow key={row.key} row={row} perspective={perspective} />
            ))}
          </ol>
        )}
        <p className="dd-provenance-note top-shooters__source">
          <ProvenanceBadge provenance="derived" variant="text" />
          <span>
            Shooter xG totals are derived by DataDeke from active-model shot records ·{' '}
            {metadata.attribution.text} · model {metadata.modelVersion} · synced{' '}
            {formatSyncedDate(metadata.syncedAt)}.
          </span>
        </p>
      </div>
    </Card>
  );
}
