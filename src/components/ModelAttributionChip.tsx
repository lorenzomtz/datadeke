import { useMemo } from 'react';
import { useTeamContext } from '../context/TeamContext';
import { formatModelSyncDate, formatTableContext } from '../lib/modelSelection';
import { Chip, ModelCredit } from './ui';

export default function ModelAttributionChip() {
  const { leagueStatus, activeModel, activeModelOption, activeModelStatus } = useTeamContext();

  const name = activeModel?.name ?? activeModelOption?.name ?? null;
  const attribution = activeModel?.attribution ?? activeModelOption?.attribution ?? null;
  const modelVersion = activeModel?.modelVersion ?? activeModelOption?.modelVersion ?? null;
  const syncedAt = activeModel?.syncedAt || activeModelOption?.syncedAt || null;
  const tableContextText = formatTableContext(
    activeModel?.tableContext ?? activeModelOption?.tableContext ?? null,
  );

  const title = useMemo(() => {
    if (!name) {
      return 'No active public model is selected.';
    }
    const credit = attribution ? `${attribution.text} · ` : '';
    const sync =
      activeModelStatus === 'loading'
        ? 'loading'
        : activeModelStatus === 'error'
          ? 'sync failed'
          : `synced ${formatModelSyncDate(syncedAt)}`;
    const table = tableContextText ? ` · table ${tableContextText}` : '';
    return `Active model: ${name} · ${credit}model ${modelVersion ?? 'unknown'} · ${sync}${table}`;
  }, [activeModelStatus, attribution, modelVersion, name, syncedAt, tableContextText]);

  return (
    <Chip className="model-attribution-chip" data-slot="model-attribution" title={title}>
      {name && attribution && modelVersion ? (
        <>
          <span>Model: {name}</span>
          <span aria-hidden="true">·</span>
          <ModelCredit
            attribution={attribution}
            modelVersion={modelVersion}
            syncedAt={syncedAt ?? ''}
            status={
              activeModelStatus === 'loading'
                ? 'loading'
                : activeModelStatus === 'error'
                  ? 'error'
                  : 'ready'
            }
            formatSyncedAt={formatModelSyncDate}
          />
          {tableContextText ? (
            <>
              <span aria-hidden="true">·</span>
              <span
                className="model-attribution-chip__context"
                data-slot="model-table-context"
                title={`Selected table context: ${tableContextText}`}
              >
                Table: {tableContextText}
              </span>
            </>
          ) : null}
        </>
      ) : (
        <span>
          Model: {leagueStatus === 'loading' ? 'Loading models…' : 'Not selected'}
        </span>
      )}
      <span aria-hidden="true">·</span>
      <a href="#/models">Model Hub</a>
    </Chip>
  );
}
