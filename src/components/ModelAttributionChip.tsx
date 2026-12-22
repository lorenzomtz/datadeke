import { useMemo } from 'react';
import { useTeamContext } from '../context/TeamContext';
import { formatModelSyncDate } from '../lib/modelSelection';
import { Chip } from './ui';

export default function ModelAttributionChip() {
  const { leagueStatus, activeModel, activeModelOption, activeModelStatus } = useTeamContext();

  const name = activeModel?.name ?? activeModelOption?.name ?? null;
  const attribution = activeModel?.attribution ?? activeModelOption?.attribution ?? null;
  const modelVersion = activeModel?.modelVersion ?? activeModelOption?.modelVersion ?? null;
  const syncedAt = activeModel?.syncedAt || activeModelOption?.syncedAt || null;

  const title = useMemo(() => {
    if (!name) {
      return 'No active public model is selected.';
    }
    const credit = attribution ? `${attribution.text} · ` : '';
    const sync = activeModelStatus === 'loading' ? 'loading' : activeModelStatus === 'error' ? 'sync failed' : `synced ${formatModelSyncDate(syncedAt)}`;
    return `Active model: ${name} · ${credit}model ${modelVersion ?? 'unknown'} · ${sync}`;
  }, [activeModelStatus, attribution, modelVersion, name, syncedAt]);

  return (
    <Chip className="model-attribution-chip" data-slot="model-attribution" title={title}>
      {name ? (
        <>
          <span>Model: {name}</span>
          {modelVersion && (
            <>
              <span aria-hidden="true">·</span>
              <span>{modelVersion}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>
            {activeModelStatus === 'loading'
              ? 'loading…'
              : activeModelStatus === 'error'
                ? `sync failed · synced ${formatModelSyncDate(syncedAt)}`
                : `synced ${formatModelSyncDate(syncedAt)}`}
          </span>
          {attribution && (
            <>
              <span aria-hidden="true">·</span>
              <a href={attribution.url} target="_blank" rel="noreferrer">
                {attribution.text}
              </a>
            </>
          )}
        </>
      ) : (
        <span>
          Model: {leagueStatus === 'loading' ? 'Loading models…' : 'Not selected'}
        </span>
      )}
      <a href="#/models" className="model-attribution-chip__hub">
        Model Hub
      </a>
    </Chip>
  );
}
