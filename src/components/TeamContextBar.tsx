import { useTeamContext } from '../context/TeamContext';
import { formatTeamPoints, formatTeamRecord } from '../lib/teamDirectory';
import TeamModelAttribution from './TeamModelAttribution';
import TeamXgBadge from './TeamXgBadge';
import { TeamLogo } from './ui';

export default function TeamContextBar() {
  const {
    leagueStatus,
    selectedTeam,
    directory,
    activeModel,
    activeModelStatus,
    activeModelError,
  } = useTeamContext();

  if (leagueStatus !== 'ready' || !selectedTeam) {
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
        <TeamModelAttribution
          activeModel={activeModel}
          activeModelStatus={activeModelStatus}
          activeModelError={activeModelError}
          className="team-context-bar__model"
        />
      </div>
    </section>
  );
}
