import { useMemo } from 'react';
import type { LeagueIndex } from '../types/data';
import { buildPaceMap } from '../lib/paceMap';
import PaceMapChart from './PaceMapChart';
import { Card, Chip, SectionHeader, StatePanel } from './ui';

export interface PaceMapPanelProps {
  league: LeagueIndex;
}

export default function PaceMapPanel({ league }: PaceMapPanelProps) {
  const data = useMemo(() => buildPaceMap(league), [league]);

  return (
    <Card
      as="section"
      tone="subtle"
      className="standings-panel pace-map-panel"
      aria-labelledby="pace-map-title"
    >
      <SectionHeader
        className="standings-panel__head"
        title="League pace map"
        titleId="pace-map-title"
        description="Goals for per game vs goals against per game for all 32 teams. Right is better offense; up is better defense."
        actions={
          data ? (
            <Chip dot tone="accent">
              {`${data.teams.length} teams`}
            </Chip>
          ) : undefined
        }
      />
      {data ? (
        <PaceMapChart data={data} />
      ) : (
        <StatePanel
          state="empty"
          title="No pace map data"
          description="The league snapshot does not contain complete standings rows with games played."
        />
      )}
    </Card>
  );
}
