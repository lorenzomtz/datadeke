import { useMemo } from 'react';
import {
  buildLeagueInsights,
  type ConferenceCutLine,
} from '../lib/leagueInsights';
import { formatInteger } from '../lib/numberFormat';
import {
  formatGoalsPerGame,
  formatPointsPercentage,
  type StandingsTable,
  type StandingsTeam,
} from '../lib/standings';
import { Card, Eyebrow, SectionHeader, StatePanel, TeamLogo } from './ui';

function InsightIdentity({
  team,
  value,
  unit,
  detail,
}: {
  team: StandingsTeam;
  value: string;
  unit: string;
  detail: string;
}) {
  return (
    <>
      <div className="standings-insight__team">
        <TeamLogo
          abbr={team.teamAbbrev}
          name={team.team.name}
          src={team.team.logos.light}
          size="sm"
        />
        <div className="standings-insight__identity">
          <p className="standings-insight__name">
            <span className="standings-insight__abbr">{team.teamAbbrev}</span>{' '}
            <span>{team.team.name}</span>
          </p>
          <p className="standings-insight__value">
            {value} <span>{unit}</span>
          </p>
        </div>
      </div>
      <p className="standings-insight__detail">{detail}</p>
    </>
  );
}

function CutLineItem({ line }: { line: ConferenceCutLine }) {
  return (
    <li className="standings-cutline" data-branch={line.branch}>
      <p className="standings-cutline__conference">
        {line.conferenceName} Conference
      </p>
      <p className="standings-cutline__copy">{line.text}</p>
    </li>
  );
}

export interface LeagueInsightsRailProps {
  standings: StandingsTable;
}

export default function LeagueInsightsRail({
  standings,
}: LeagueInsightsRailProps) {
  const insights = useMemo(
    () => buildLeagueInsights(standings),
    [standings],
  );
  const hasInsights = Boolean(
    insights.bestOffense ||
      insights.stingiestDefense ||
      insights.topRecord ||
      insights.cutLines.length > 0,
  );

  return (
    <Card
      as="section"
      tone="subtle"
      className="standings-insights"
      aria-labelledby="league-insights-title"
    >
      <SectionHeader
        className="standings-panel__head"
        title="League insights"
        titleId="league-insights-title"
        description="Plain-language league leaders and playoff cut lines, computed from the NHL standings snapshot."
      />
      {hasInsights ? (
        <ul className="standings-insights__list">
          {insights.bestOffense && (
            <Card as="li" className="standings-insight">
              <Eyebrow as="h3" dot={false} className="standings-insight__label">
                Best offense
              </Eyebrow>
              <InsightIdentity
                team={insights.bestOffense.team}
                value={formatGoalsPerGame(insights.bestOffense.value)}
                unit="GF/GP"
                detail={`${formatInteger(insights.bestOffense.team.row.goalsFor)} goals in ${formatInteger(insights.bestOffense.team.gamesPlayed)} games.`}
              />
            </Card>
          )}
          {insights.stingiestDefense && (
            <Card as="li" className="standings-insight">
              <Eyebrow as="h3" dot={false} className="standings-insight__label">
                Stingiest defense
              </Eyebrow>
              <InsightIdentity
                team={insights.stingiestDefense.team}
                value={formatGoalsPerGame(insights.stingiestDefense.value)}
                unit="GA/GP"
                detail={`${formatInteger(insights.stingiestDefense.team.row.goalsAgainst)} goals allowed in ${formatInteger(insights.stingiestDefense.team.gamesPlayed)} games.`}
              />
            </Card>
          )}
          {insights.topRecord && (
            <Card as="li" className="standings-insight">
              <Eyebrow as="h3" dot={false} className="standings-insight__label">
                Top record
              </Eyebrow>
              <InsightIdentity
                team={insights.topRecord.team}
                value={formatInteger(insights.topRecord.points)}
                unit="PTS"
                detail={formatPointsPercentage(insights.topRecord.pointPctg)}
              />
            </Card>
          )}
          {insights.cutLines.length > 0 && (
            <Card as="li" className="standings-insight standings-insight--cutline">
              <Eyebrow as="h3" dot={false} className="standings-insight__label">
                Playoff cut line
              </Eyebrow>
              <ul className="standings-cutline-list">
                {insights.cutLines.map((line) => (
                  <CutLineItem key={line.conferenceAbbrev} line={line} />
                ))}
              </ul>
            </Card>
          )}
        </ul>
      ) : (
        <StatePanel
          state="empty"
          title="No league insights"
          description="The league snapshot does not contain complete standings rows for insights."
        />
      )}
      <p className="dd-provenance-note standings-insights__footnote">
        <span>
          Playoff format: top three teams in each division plus two wild cards per
          conference qualify, ordered by points with simplified tiebreakers
          (wins, goal differential, goals for). Official NHL standings snapshot ·{' '}
          {standings.snapshotDate}.
        </span>
      </p>
    </Card>
  );
}
