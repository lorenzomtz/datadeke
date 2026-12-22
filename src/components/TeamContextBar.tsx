import { useTeamContext } from '../context/TeamContext';
import {
  formatTeamPoints,
  formatTeamRecord,
  formatXgShare,
} from '../lib/teamDirectory';
import TeamXgBadge from './TeamXgBadge';
import { TeamLogo } from './ui';

function formatSyncedDate(value: string): string {
  return value ? value.slice(0, 10) : 'unknown';
}

export default function TeamContextBar() {
  const { status, selectedTeam, directory, activeModel } = useTeamContext();

  if (status !== 'ready' || !selectedTeam) {
    return null;
  }

  return (
    <section className="team-context-bar" aria-label="Selected team context">
      <div className="container team-context-bar__inner">
        <span className="team-context-bar__label">Selected team</span>
        <TeamLogo
          abbr={selectedTeam.team.abbrev}
          name={selectedTeam.team.name}
          src={selectedTeam.team.logos.light}
          size="sm"
          className="team-context-bar__logo"
        />
        <strong className="team-context-bar__name">{selectedTeam.team.name}</strong>
        <span className="team-context-bar__meta">
          {formatTeamRecord(selectedTeam.standings)} · {formatTeamPoints(selectedTeam.standings)}
        </span>
        <TeamXgBadge
          teamName={selectedTeam.team.name}
          xgShare={selectedTeam.xgShare}
          activeModel={activeModel}
          className="team-context-bar__xg"
        />
        <span className="team-context-bar__snapshot">
          League snapshot {directory?.snapshotDate ?? 'unknown'}
        </span>
        {activeModel?.valuesAvailable ? (
          <span className="team-context-bar__model">
            xG share by{' '}
            <a href={activeModel.attribution.url} target="_blank" rel="noreferrer">
              {activeModel.attribution.text}
            </a>{' '}
            · model {activeModel.modelVersion} · synced{' '}
            {formatSyncedDate(activeModel.syncedAt)}
          </span>
        ) : (
          <span className="team-context-bar__model">
            xG share {formatXgShare(null)} · no active team-capable model
          </span>
        )}
      </div>
    </section>
  );
}
