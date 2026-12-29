import { useMemo } from 'react';
import {
  formatGoalDifferential,
  formatLast10,
  formatStreak,
  goalDifferentialBar,
  maxAbsGoalDifferential,
  streakResult,
  type ConferenceStandings,
  type ConferenceStandingTeam,
  type StandingsSeed,
  type StandingsTable,
} from '../lib/standings';
import {
  Badge,
  Card,
  Chip,
  DataTable,
  SectionHeader,
  StatePanel,
  TeamLogo,
  type BadgeTone,
  type DataTableColumn,
} from './ui';

function SeedBadge({ seed }: { seed: StandingsSeed | null }) {
  if (!seed) {
    return null;
  }
  return (
    <Badge
      tone={seed.type === 'division' ? 'neutral' : 'info'}
      className={`standings-seed standings-seed--${seed.type}`}
      aria-label={`${seed.type === 'division' ? 'Division seed' : 'Wild card'} ${seed.label}`}
    >
      {seed.label}
    </Badge>
  );
}

function StreakBadge({ team }: { team: ConferenceStandingTeam }) {
  const result = streakResult(team.row);
  const tone: BadgeTone =
    result === 'W'
      ? 'success'
      : result === 'L'
        ? 'danger'
        : result === 'OT'
          ? 'warning'
          : 'unavailable';
  return (
    <Badge tone={tone} className="standings-streak">
      {formatStreak(team.row)}
    </Badge>
  );
}

function GoalDifferentialBar({
  value,
  maxAbsDiff,
}: {
  value: number;
  maxAbsDiff: number;
}) {
  const bar = goalDifferentialBar(value, maxAbsDiff);
  return (
    <span className="standings-goal-diff">
      <span className="standings-goal-diff__value">
        {formatGoalDifferential(value)}
      </span>
      <span className="standings-goal-diff__track" aria-hidden="true">
        <span className="standings-goal-diff__zero" />
        <span
          className="standings-goal-diff__fill"
          data-sign={bar.sign}
          style={{
            left: `${bar.leftPercent}%`,
            width: `${bar.widthPercent}%`,
          }}
        />
      </span>
    </span>
  );
}

function buildColumns(maxAbsDiff: number): DataTableColumn<ConferenceStandingTeam>[] {
  return [
    {
      key: 'rank',
      header: '#',
      align: 'center',
      render: (team) => team.rank,
    },
    {
      key: 'team',
      header: 'Team',
      render: (team) => (
        <span className="standings-team" title={team.team.name}>
          <TeamLogo
            abbr={team.teamAbbrev}
            name={team.team.name}
            src={team.team.logos.light}
            size="sm"
          />
          <span className="standings-team__abbr">{team.teamAbbrev}</span>
          <SeedBadge seed={team.seed} />
        </span>
      ),
    },
    {
      key: 'gp',
      header: 'GP',
      align: 'right',
      render: (team) => team.row.gamesPlayed,
    },
    {
      key: 'w',
      header: 'W',
      align: 'right',
      priority: 'secondary',
      render: (team) => team.row.wins,
    },
    {
      key: 'l',
      header: 'L',
      align: 'right',
      priority: 'secondary',
      render: (team) => team.row.losses,
    },
    {
      key: 'otl',
      header: 'OTL',
      align: 'right',
      priority: 'secondary',
      render: (team) => team.row.otLosses,
    },
    {
      key: 'pts',
      header: 'PTS',
      align: 'right',
      render: (team) => <strong className="standings-points">{team.row.points}</strong>,
    },
    {
      key: 'diff',
      header: 'Goal diff',
      align: 'right',
      render: (team) => (
        <GoalDifferentialBar
          value={team.row.goalDifferential}
          maxAbsDiff={maxAbsDiff}
        />
      ),
    },
    {
      key: 'l10',
      header: 'L10',
      align: 'center',
      priority: 'secondary',
      render: (team) => formatLast10(team.row),
    },
    {
      key: 'strk',
      header: 'Strk',
      align: 'center',
      render: (team) => <StreakBadge team={team} />,
    },
  ];
}

function ConferenceTable({
  conference,
  maxAbsDiff,
}: {
  conference: ConferenceStandings;
  maxAbsDiff: number;
}) {
  const columns = useMemo(() => buildColumns(maxAbsDiff), [maxAbsDiff]);
  const qualifiedCount = conference.rows.filter((team) => team.qualified).length;
  const headingId = `${conference.conferenceAbbrev}-standings-title`;
  return (
    <Card
      as="section"
      tone="subtle"
      className="standings-panel conference-standings-panel"
      aria-labelledby={headingId}
    >
      <SectionHeader
        className="standings-panel__head"
        eyebrow="Conference standings"
        title={`${conference.conferenceName} Conference`}
        titleId={headingId}
        description={`${conference.rows.length} teams sorted by points, wins, goal differential, and goals for. Top three in each division plus two wild cards qualify.`}
        actions={
          <Chip dot tone="accent">
            {`${qualifiedCount} qualified`}
          </Chip>
        }
      />
      <DataTable
        className="standings-table"
        caption={`${conference.conferenceName} Conference standings`}
        hideCaption
        columns={columns}
        rows={conference.rows}
        getRowKey={(team) => team.teamAbbrev}
        rowClassName={(team) =>
          team.qualified
            ? 'standings-row--qualified'
            : 'standings-row--outside'
        }
        emptyState={
          <StatePanel
            state="empty"
            title={`No ${conference.conferenceName} Conference standings`}
            description="The league snapshot does not contain standings rows for this conference."
          />
        }
      />
    </Card>
  );
}

export interface ConferenceStandingsTablesProps {
  standings: StandingsTable;
}

export default function ConferenceStandingsTables({
  standings,
}: ConferenceStandingsTablesProps) {
  const maxAbsDiff = useMemo(
    () => maxAbsGoalDifferential(standings.teams),
    [standings.teams],
  );

  if (standings.conferences.length === 0) {
    return (
      <StatePanel
        state="empty"
        title="No conference standings"
        description="The league snapshot does not contain conference standings rows."
      />
    );
  }

  return (
    <div className="standings-tables">
      {standings.conferences.map((conference) => (
        <ConferenceTable
          key={conference.conferenceAbbrev}
          conference={conference}
          maxAbsDiff={maxAbsDiff}
        />
      ))}
    </div>
  );
}
