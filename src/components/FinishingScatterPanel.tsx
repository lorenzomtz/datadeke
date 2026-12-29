import { useMemo } from 'react';
import { usePlayersData } from '../context/PlayersDataContext';
import { useTeamContext, useTeamScopedState } from '../context/TeamContext';
import {
  buildFinishingScatter,
  buildScatterDomains,
  type ScatterPositionFilter,
} from '../lib/finishingScatter';
import { normalizeSkaterTeamAbbrev } from '../lib/skaterDataset';
import { formatInteger } from '../lib/numberFormat';
import { useSkaterDataset } from '../hooks/useSkaterDataset';
import FinishingScatterChart from './FinishingScatterChart';
import {
  Button,
  ButtonLink,
  Card,
  Chip,
  SectionHeader,
  SegmentedControl,
  StatePanel,
} from './ui';

export default function FinishingScatterPanel() {
  const {
    selectedTeam,
    selectedTeamAbbrev,
    selectedPlayerId,
    setSelectedPlayerId,
  } = useTeamContext();
  const { scope, setScope } = usePlayersData();
  const [position, setPosition] =
    useTeamScopedState<ScatterPositionFilter>('all');
  const { status, result, data, error, retry } = useSkaterDataset({ scope });
  const scatter = useMemo(
    () =>
      data
        ? buildFinishingScatter(data, {
            position,
            selectedPlayerId,
          })
        : null,
    [data, position, selectedPlayerId],
  );
  const domains = useMemo(
    () => (scatter ? buildScatterDomains(scatter.points) : null),
    [scatter],
  );
  const teamAbbrev =
    normalizeSkaterTeamAbbrev(selectedTeamAbbrev) ||
    normalizeSkaterTeamAbbrev(selectedTeam?.team.abbrev) ||
    '—';
  const scopeLabel =
    scope === 'all'
      ? 'All 32 teams'
      : `${selectedTeam?.team.name ?? 'Selected team'} · Selected team`;

  const controls = (
    <div className="finishing-scatter__controls">
      <SegmentedControl
        label="Scope"
        name="finishing-scatter-scope"
        value={scope}
        options={[
          {
            value: 'selected',
            label: `Selected team (${teamAbbrev})`,
            disabled: !selectedTeamAbbrev && !selectedTeam,
          },
          { value: 'all', label: 'All 32 teams' },
        ]}
        onChange={(value) => setScope(value as 'selected' | 'all')}
      />
      <SegmentedControl
        label="Position"
        name="finishing-scatter-position"
        value={position}
        options={[
          { value: 'all', label: 'All' },
          { value: 'forward', label: 'Fwd' },
          { value: 'defense', label: 'Def' },
        ]}
        onChange={(value) => setPosition(value as ScatterPositionFilter)}
      />
    </div>
  );

  let content;
  if (status === 'loading') {
    content = (
      <StatePanel
        className="finishing-scatter__state"
        state="loading"
        title="Loading finishing scatter"
        description="Reading active-model skater xG, official games, goals, and time on ice."
      />
    );
  } else if (status === 'error') {
    content = (
      <StatePanel
        className="finishing-scatter__state"
        state="error"
        title="Finishing scatter unavailable"
        description={error ?? 'Active-model skater data could not be loaded.'}
        action={
          <Button size="sm" onClick={retry}>
            Retry skater data
          </Button>
        }
      />
    );
  } else if (status === 'unavailable') {
    content = (
      <StatePanel
        className="finishing-scatter__state"
        state="unavailable"
        title="Finishing scatter unavailable"
        description="The active model data needed for this view is unavailable."
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else if (result && result.value === null) {
    content = (
      <StatePanel
        className="finishing-scatter__state"
        state="unavailable"
        title="Finishing scatter unavailable"
        description={
          result.reason ??
          'The active model does not publish skater xG or TOI for this view.'
        }
        action={
          <ButtonLink href="#/models" size="sm">
            View supported models
          </ButtonLink>
        }
      />
    );
  } else if (!data || !scatter || !domains) {
    content = (
      <StatePanel
        className="finishing-scatter__state"
        state="loading"
        title="Loading finishing scatter"
        description="Preparing skater finishing scatter data."
      />
    );
  } else if (data.rows.length === 0) {
    content = (
      <StatePanel
        className="finishing-scatter__state"
        state="empty"
        title="No skaters match these filters"
        description={
          scope === 'all' && data.minimumGamesPlayed !== null
            ? `No skaters in the current scope meet the ${data.minimumGamesPlayed} GP minimum.`
            : 'Adjust the scope or position filter to see skaters.'
        }
      />
    );
  } else if (scatter.totalEligible === 0) {
    content = (
      <StatePanel
        className="finishing-scatter__state"
        state="unavailable"
        title="Finishing scatter unavailable"
        description="Skater xG or TOI is unavailable for the current selection. Missing values are never zero-filled."
      />
    );
  } else if (scatter.points.length === 0) {
    content = (
      <StatePanel
        className="finishing-scatter__state"
        state="empty"
        title="No skaters match these filters"
        description={`No ${position === 'forward' ? 'forwards' : 'defensemen'} match the current position filter.`}
      />
    );
  } else {
    const pointCount = scatter.points.length;
    const excludedDataCount =
      data.excludedMissingXgCount + data.excludedMissingToiCount;
    const countText = `${pointCount} ${pointCount === 1 ? 'skater' : 'skaters'} shown · ${
      scatter.positionCounts.forward
    } Fwd · ${scatter.positionCounts.defense} Def${
      data.minimumGamesPlayed !== null
        ? ` · minimum ${data.minimumGamesPlayed} GP`
        : ''
    }${
      excludedDataCount > 0
        ? ` · ${excludedDataCount} excluded for missing xG or TOI`
        : ''
    }`;
    content = (
      <>
        <p
          className="finishing-scatter__count"
          role="status"
          aria-label="Scatter counts"
          aria-live="polite"
          aria-atomic="true"
        >
          {countText}
        </p>
        {excludedDataCount > 0 && (
          <p className="finishing-scatter__excluded">
            {`Excluded from scatter: ${formatInteger(
              data.excludedMissingXgCount,
            )} without active-model xG and ${formatInteger(
              data.excludedMissingToiCount,
            )} without positive TOI.`}
          </p>
        )}
        <FinishingScatterChart
          data={scatter}
          domains={domains}
          metadata={data.metadata}
          scopeLabel={scopeLabel}
          selectedPlayerId={selectedPlayerId}
          onSelectPlayer={(playerId) => setSelectedPlayerId(playerId)}
        />
      </>
    );
  }

  return (
    <Card
      as="section"
      tone="subtle"
      className="players-panel finishing-scatter-panel"
      aria-labelledby="finishing-scatter-title"
    >
      <SectionHeader
        className="players-panel__head"
        title="Finishing scatter"
        titleId="finishing-scatter-title"
        description="Shot creation (xG per 60) vs finishing (G − xG per 60) using active-model skater xG and official TOI."
        actions={
          data && scatter && scatter.points.length > 0 ? (
            <Chip dot tone="accent">
              {`${scatter.points.length} ${
                scatter.points.length === 1 ? 'skater' : 'skaters'
              }`}
            </Chip>
          ) : undefined
        }
      />
      <div className="finishing-scatter__body">
        {controls}
        {content}
      </div>
    </Card>
  );
}
