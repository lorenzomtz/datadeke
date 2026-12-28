import { useMemo } from 'react';
import type { PlayerRef, ProviderValueMetadata, Shot } from '../types/data';
import { formatSyncedDate } from '../lib/teamDirectory';
import {
  buildShotLog,
  formatShotLogEmptyNetNote,
  type ShotLogResult,
  type ShotLogRow,
} from '../lib/shotLog';
import {
  Badge,
  Card,
  Chip,
  DataTable,
  ProvenanceBadge,
  SectionHeader,
  StatePanel,
  type BadgeTone,
  type DataTableColumn,
} from './ui';

export interface ShotLogPanelProps {
  shots: readonly Shot[];
  players: readonly PlayerRef[] | null;
  metadata: ProviderValueMetadata;
}

const RESULT_TONES: Record<ShotLogResult, BadgeTone> = {
  goal: 'success',
  'shot-on-goal': 'info',
  miss: 'neutral',
  blocked: 'unavailable',
};

export default function ShotLogPanel({
  shots,
  players,
  metadata,
}: ShotLogPanelProps) {
  const data = useMemo(() => buildShotLog(shots, { players }), [players, shots]);
  const emptyNetNote = formatShotLogEmptyNetNote(data.excludedEmptyNetCount);
  const columns: DataTableColumn<ShotLogRow>[] = [
    {
      key: 'shooter',
      header: 'Shooter',
      render: (row) => (
        <span className="shot-log__shooter">
          <span className="shot-log__shooter-name">{row.shooterName}</span>
          <span className="shot-log__shooter-meta">
            {`${row.teamAbbrev} · ${row.positionCode ?? '—'}`}
          </span>
        </span>
      ),
    },
    { key: 'period', header: 'Period', render: (row) => row.periodLabel },
    {
      key: 'situation',
      header: 'Situation',
      render: (row) => row.situationLabel,
      priority: 'secondary',
    },
    {
      key: 'shotType',
      header: 'Shot type',
      render: (row) => row.shotTypeLabel,
      priority: 'secondary',
    },
    {
      key: 'distance',
      header: 'Distance (ft)',
      render: (row) => row.distanceLabel,
      align: 'right',
      priority: 'secondary',
    },
    {
      key: 'xg',
      header: 'xG',
      render: (row) => <span className="shot-log__xg">{row.xgLabel}</span>,
      align: 'right',
    },
    {
      key: 'result',
      header: 'Result',
      render: (row) => (
        <Badge tone={RESULT_TONES[row.result]} className="shot-log__result">
          {row.resultLabel}
        </Badge>
      ),
    },
  ];

  return (
    <Card
      as="section"
      tone="subtle"
      className="shot-lab__shot-log-panel"
      aria-labelledby="shot-lab-shot-log-title"
    >
      <SectionHeader
        className="shot-lab__panel-head"
        title="Shot log"
        titleId="shot-lab-shot-log-title"
        description="Most dangerous attempts in the current selection, ranked by active-model xG."
        actions={
          <Chip dot tone="accent">
            {`Top ${data.shownCount} of ${data.eligibleCount}`}
          </Chip>
        }
      />
      <div className="shot-log__body">
        {data.rows.length === 0 ? (
          <StatePanel
            className="shot-log__state"
            state="empty"
            title="No shot attempts to rank"
            description="Adjust perspective, situation, period, or shooter to rank shot attempts."
          />
        ) : (
          <>
            <DataTable
              className="shot-log__table"
              caption="Shot log of the most dangerous filtered attempts"
              columns={columns}
              rows={data.rows}
              getRowKey={(row) => row.id}
            />
            {emptyNetNote !== null && (
              <p className="shot-log__exclusion">{emptyNetNote}</p>
            )}
          </>
        )}
        <p className="dd-provenance-note shot-log__source">
          <ProvenanceBadge provenance="derived" variant="text" />
          <span>
            Ranked by active-model xG · {metadata.attribution.text} · model{' '}
            {metadata.modelVersion} · synced {formatSyncedDate(metadata.syncedAt)}.
          </span>
        </p>
      </div>
    </Card>
  );
}
