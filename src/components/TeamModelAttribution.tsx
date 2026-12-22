import type { ActiveModelStatus } from '../context/TeamContext';
import type { TeamModelSummary } from '../lib/teamDirectory';
import { ModelCredit } from './ui';
import { cx } from './ui/cx';

interface TeamModelAttributionProps {
  activeModel: TeamModelSummary | null;
  activeModelStatus: ActiveModelStatus;
  activeModelError?: string | null;
  className?: string;
}

export default function TeamModelAttribution({
  activeModel,
  activeModelStatus,
  activeModelError,
  className,
}: TeamModelAttributionProps) {
  let content;

  if (activeModel?.valuesAvailable) {
    content = (
      <>
        xG share derived from{' '}
        <ModelCredit
          attribution={activeModel.attribution}
          modelVersion={activeModel.modelVersion}
          syncedAt={activeModel.syncedAt}
        />
      </>
    );
  } else if (activeModel?.supportsTeamXg && activeModelStatus === 'loading') {
    content = <>Loading xG share from {activeModel.name}…</>;
  } else if (activeModel?.supportsTeamXg && activeModelStatus === 'error') {
    content = (
      <>
        xG share — · could not load {activeModel.name}
        {activeModelError ? ` (${activeModelError})` : ''}
      </>
    );
  } else {
    content = <>xG share — · no active team-capable model</>;
  }

  return <p className={cx('team-model-attribution', className)}>{content}</p>;
}
