import type { TeamModelSummary } from '../lib/teamDirectory';
import { formatXgShare } from '../lib/teamDirectory';
import { Badge } from './ui';
import { cx } from './ui/cx';

function formatSyncedDate(value: string): string {
  return value ? value.slice(0, 10) : 'unknown';
}

interface TeamXgBadgeProps {
  teamName: string;
  xgShare: number | null;
  activeModel: TeamModelSummary | null;
  className?: string;
}

export default function TeamXgBadge({
  teamName,
  xgShare,
  activeModel,
  className,
}: TeamXgBadgeProps) {
  const text = formatXgShare(xgShare);
  const title =
    xgShare !== null && activeModel?.valuesAvailable
      ? `xG share ${text} · ${activeModel.attribution.text} · model ${activeModel.modelVersion} · synced ${formatSyncedDate(activeModel.syncedAt)}`
      : `xG share unavailable for ${teamName}`;

  return (
    <Badge
      tone="neutral"
      className={cx('team-xg-badge', className, xgShare === null && 'is-unavailable')}
      title={title}
    >
      xG {text}
    </Badge>
  );
}
