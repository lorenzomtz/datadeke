import type { ProviderCapabilities, ProviderId, ProviderStatus } from '../lib/modelRegistry';

export { PROVIDER_IDS } from '../lib/modelRegistry';
export type { ProviderCapabilities, ProviderId };

/** Attribution stamped onto delivered provider records. Registry metadata uses label/url/termsUrl. */
export interface ProviderAttribution {
  text: string;
  url: string;
}

/** Metadata stamped onto every provider xG value. */
export interface ProviderValueMetadata {
  providerId: ProviderId;
  modelVersion: string;
  syncedAt: string;
  attribution: ProviderAttribution;
  /** Selected provider table context (for example Natural Stat Trick view settings). */
  tableType?: string;
  strengthState?: string;
  scoreState?: string;
  venue?: string;
}

/** Provider table/view context stored on snapshots and provider metadata. */
export interface ProviderTableContext {
  tableType: string;
  strengthState?: string;
  scoreState?: string;
  venue?: string;
  tableId?: string;
  path?: string;
  note?: string;
  settings?: Record<string, unknown>;
  tables?: Record<string, ProviderTableContext>;
  [key: string]: unknown;
}

export interface TeamColors {
  primary: string;
  secondary: string;
  accent: string;
}

export interface Team {
  id: number;
  abbrev: string;
  name: string;
  commonName: string;
  placeName: string;
  conference: { abbrev: string; name: string };
  division: { abbrev: string; name: string };
  colors: TeamColors;
  logos: { light: string; dark: string };
}

export interface StandingSplit {
  gamesPlayed: number;
  wins: number;
  losses: number;
  otLosses: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifferential: number;
}

export interface StandingsRow {
  teamAbbrev: string;
  date: string;
  gameTypeId: number;
  conferenceAbbrev: string;
  conferenceName: string;
  divisionAbbrev: string;
  divisionName: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  otLosses: number;
  ties: number;
  points: number;
  pointPctg: number;
  winPctg: number | null;
  regulationWins: number;
  regulationPlusOtWins: number;
  shootoutWins: number;
  shootoutLosses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifferential: number;
  goalsForPctg: number | null;
  goalDifferentialPctg: number | null;
  streakCode: string | null;
  streakCount: number | null;
  leagueSequence: number;
  conferenceSequence: number;
  divisionSequence: number;
  wildcardSequence: number;
  home: StandingSplit;
  road: StandingSplit;
  last10: StandingSplit;
}

export interface GameTeam {
  id: number;
  abbrev: string;
  commonName: string | null;
  placeName: string | null;
  score: number | null;
  logo: string | null;
  darkLogo: string | null;
}

export interface Game {
  id: number;
  season: string;
  gameType: number;
  gameDate: string;
  startTimeUTC: string;
  venue: string | null;
  neutralSite: boolean;
  state: string;
  scheduleState: string | null;
  homeTeam: GameTeam;
  awayTeam: GameTeam;
  period: number | null;
  lastPeriodType: string | null;
  winningGoalie: { playerId: number; name: string } | null;
  winningGoalScorer: { playerId: number; name: string } | null;
}

export interface SkaterSeason {
  playerId: number;
  teamAbbrev: string;
  season: string;
  gameType: 2;
  gamesPlayed: number;
  goals: number;
  assists: number;
  points: number;
  plusMinus: number;
  penaltyMinutes: number;
  powerPlayGoals: number;
  shorthandedGoals: number;
  gameWinningGoals: number;
  overtimeGoals: number;
  shots: number;
  shootingPctg: number;
  avgTimeOnIcePerGame: number;
  avgShiftsPerGame: number;
  faceoffWinPctg: number;
}

export interface GoalieSeason {
  playerId: number;
  teamAbbrev: string;
  season: string;
  gameType: 2;
  gamesPlayed: number;
  gamesStarted: number;
  wins: number;
  losses: number;
  overtimeLosses: number;
  goalsAgainstAverage: number;
  savePercentage: number;
  shotsAgainst: number;
  saves: number;
  goalsAgainst: number;
  shutouts: number;
  goals: number;
  assists: number;
  points: number;
  penaltyMinutes: number;
  timeOnIce: number;
}

export type PositionGroup = 'forward' | 'defense' | 'goalie';

export interface Player {
  id: number;
  name: string;
  firstName: string;
  lastName: string;
  initials: string;
  teamAbbrev: string;
  sweaterNumber: number | null;
  positionCode: string | null;
  positionGroup: PositionGroup;
  shootsCatches: string | null;
  birthDate: string | null;
  birthCity: string | null;
  birthCountry: string | null;
  heightInInches: number | null;
  weightInPounds: number | null;
  headshotUrl: string | null;
  active: boolean;
  seasonStats: SkaterSeason | GoalieSeason | null;
}

export interface ProviderTeamRecord extends ProviderValueMetadata {
  teamAbbrev: string;
  xgFor?: number;
  xgAgainst?: number;
  goalsFor?: number;
  goalsAgainst?: number;
  toiSeconds?: number;
  attempts?: number;
  shotsOnGoal?: number;
  gamesPlayed?: number;
  situations?: Record<string, unknown>;
  [metric: string]: unknown;
}

export interface ProviderGameRecord extends ProviderValueMetadata {
  gameId: number;
  teamAbbrev?: string;
  homeTeamAbbrev?: string;
  awayTeamAbbrev?: string;
  xgHome?: number;
  xgAway?: number;
  goalsHome?: number;
  goalsAway?: number;
  shotsOnGoalHome?: number;
  shotsOnGoalAway?: number;
  situations?: Record<string, unknown>;
  [metric: string]: unknown;
}

/** Provider season participant. May include players beyond the current active NHL roster. */
export interface ProviderPlayerRecord extends ProviderValueMetadata {
  playerId: number;
  teamAbbrev: string;
  playerName?: string;
  xg?: number;
  xgAgainst?: number;
  goals?: number;
  gamesPlayed?: number;
  toiSeconds?: number;
  attempts?: number;
  shotsOnGoal?: number;
  goalsAboveExpected?: number;
  goalsSavedAboveExpected?: number;
  gsax?: number;
  gsaa?: number;
  situations?: Record<string, unknown>;
  [metric: string]: unknown;
}

export interface Shot extends ProviderValueMetadata {
  shotId?: number;
  gameId: number;
  teamAbbrev: string;
  opponentTeamAbbrev?: string;
  playerId?: number;
  period?: number;
  timeSeconds?: number;
  xg?: number | null;
  distanceFeet?: number;
  shotDistance?: number;
  onGoal?: boolean;
  goal?: boolean;
  outcome?: 'goal' | 'shot-on-goal' | 'miss' | 'blocked';
  shotType?: string | null;
  strength?: string;
  situation?: '5on5' | '5on4' | '4on5' | 'other';
  emptyNet?: boolean;
  goalieId?: number;
  goalieInNet?: boolean;
  xCord?: number;
  yCord?: number;
  xCordAdjusted?: number;
  yCordAdjusted?: number;
  arenaAdjustedXCord?: number;
  arenaAdjustedYCord?: number;
  [metric: string]: unknown;
}

export interface ProviderSnapshot {
  schemaVersion: 1;
  season: string;
  providerId: ProviderId;
  modelVersion: string;
  syncedAt: string;
  capabilities: ProviderCapabilities;
  attribution: ProviderAttribution;
  tableContext?: ProviderTableContext;
  dataAsOf?: string;
  teams: ProviderTeamRecord[];
  games: ProviderGameRecord[];
  skaters: ProviderPlayerRecord[];
  goalies: ProviderPlayerRecord[];
  shots: Shot[];
}

export interface ProviderMeta {
  providerId: ProviderId;
  name: string;
  status: 'available' | 'unavailable';
  reason: string | null;
  modelVersion: string | null;
  syncedAt: string | null;
  capabilities: ProviderCapabilities | null;
  attribution: ProviderAttribution;
  tableContext?: ProviderTableContext | null;
  dataAsOf?: string | null;
  href: string | null;
  /** Registry configuration state delivered from the sync when available. */
  configStatus?: ProviderStatus;
}

export interface PlayerRef {
  playerId: number;
  name: string;
  initials: string;
  teamAbbrev: string;
  sweaterNumber: number | null;
  positionCode: string | null;
  positionGroup: PositionGroup;
  headshotUrl: string | null;
  active: boolean;
  href: string;
}

export interface ProviderTeamSlice {
  schemaVersion: 1;
  season: string;
  providerId: ProviderId;
  modelVersion: string;
  syncedAt: string;
  capabilities: ProviderCapabilities;
  attribution: ProviderAttribution;
  team: ProviderTeamRecord | null;
  games: ProviderGameRecord[];
  skaters: ProviderPlayerRecord[];
  goalies: ProviderPlayerRecord[];
}

export interface ProviderTeamsSlice {
  schemaVersion: 1;
  season: string;
  providerId: ProviderId;
  modelVersion: string;
  syncedAt: string;
  capabilities: ProviderCapabilities;
  attribution: ProviderAttribution;
  teams: ProviderTeamRecord[];
}

export interface ProviderSkatersSlice {
  schemaVersion: 1;
  season: string;
  providerId: ProviderId;
  modelVersion: string;
  syncedAt: string;
  capabilities: ProviderCapabilities;
  attribution: ProviderAttribution;
  skaters: ProviderPlayerRecord[];
}

export interface ProviderGoaliesSlice {
  schemaVersion: 1;
  season: string;
  providerId: ProviderId;
  modelVersion: string;
  syncedAt: string;
  capabilities: ProviderCapabilities;
  attribution: ProviderAttribution;
  goalies: ProviderPlayerRecord[];
}

export interface ProviderShotsSlice {
  schemaVersion: 1;
  season: string;
  providerId: ProviderId;
  modelVersion: string;
  syncedAt: string;
  capabilities: ProviderCapabilities;
  attribution: ProviderAttribution;
  shots: Shot[];
}

export interface ProviderMetaDocument {
  schemaVersion: 1;
  season: string;
  providerId: ProviderId;
  name: string;
  status: 'available' | 'unavailable';
  reason: string | null;
  modelVersion: string | null;
  syncedAt: string | null;
  capabilities: ProviderCapabilities | null;
  attribution: ProviderAttribution;
  tableContext?: ProviderTableContext | null;
  dataAsOf?: string | null;
  configStatus?: ProviderStatus;
}

export interface ProviderPlayerSlice {
  modelVersion: string;
  syncedAt: string;
  capabilities: ProviderCapabilities;
  attribution: ProviderAttribution;
  skater: ProviderPlayerRecord | null;
  goalie: ProviderPlayerRecord | null;
  shots: Shot[];
}

export interface TeamPerspective {
  isHome: boolean;
  opponentAbbrev: string;
  teamScore: number | null;
  opponentScore: number | null;
  result: 'W' | 'L' | 'T' | null;
}

export interface TeamGame extends Game {
  perspective: TeamPerspective;
}

export interface TeamPayload {
  schemaVersion: 1;
  season: string;
  generatedAt: string;
  snapshotDate: string;
  team: Team;
  standings: StandingsRow | null;
  roster: PlayerRef[];
  games: TeamGame[];
}

export interface PlayerPayload {
  schemaVersion: 1;
  season: string;
  generatedAt: string;
  snapshotDate: string;
  player: Player;
  team: Pick<Team, 'id' | 'abbrev' | 'name' | 'commonName' | 'colors' | 'logos'>;
  providers: Record<string, ProviderPlayerSlice>;
}

export interface PlayerIndex {
  schemaVersion: 1;
  season: string;
  generatedAt: string;
  snapshotDate: string;
  count: number;
  players: PlayerRef[];
}

export interface PlayerStatsEntry {
  playerId: number;
  teamAbbrev: string;
  positionGroup: PositionGroup;
  positionCode: string | null;
  seasonStats: SkaterSeason | GoalieSeason | null;
}

export interface PlayerStatsIndex {
  schemaVersion: 1;
  season: string;
  generatedAt: string;
  snapshotDate: string;
  count: number;
  players: PlayerStatsEntry[];
}

export interface CurrentPointer {
  schemaVersion: 1;
  snapshotId: string;
  season: string;
  generatedAt: string;
}

export interface SnapshotSliceMetadata {
  sha256: string;
  bytes: number;
}

export interface SnapshotManifest {
  schemaVersion: 1;
  snapshotId: string;
  season: string;
  defaultModel?: ProviderId;
  generatedAt: string;
  snapshotDate: string;
  counts: LeagueSnapshotCounts;
  files: Record<string, string>;
  providers: ProviderMeta[];
  sources: Manifest['sources'];
  slices: Record<string, SnapshotSliceMetadata>;
}

export interface LeagueSnapshotCounts {
  teams: number;
  standings: number;
  games: number;
  players: number;
  skaters: number;
  goalies: number;
  providersConfigured: number;
  providerSnapshots: number;
}

export interface LeagueIndex {
  schemaVersion: 1;
  season: string;
  defaultModel?: ProviderId;
  generatedAt: string;
  snapshotDate: string;
  counts: LeagueSnapshotCounts;
  files: Record<string, string>;
  providers: ProviderMeta[];
  teams: Array<Team & { href: string }>;
  standings: StandingsRow[];
}

export interface Manifest {
  schemaVersion: 1;
  season: string;
  defaultModel?: ProviderId;
  generatedAt: string;
  snapshotDate: string;
  counts: LeagueSnapshotCounts;
  files: Record<string, string>;
  providers: ProviderMeta[];
  sources: {
    nhl: { name: string; url: string; endpoints: string[] };
    providers: Array<{
      providerId: ProviderId;
      name: string;
      modelVersion: string | null;
      syncedAt: string | null;
      attribution: ProviderAttribution;
    }>;
  };
}

export type {
  AccessTier,
  ProviderConfig,
  ProviderRegistryConfig,
  ProviderStatus,
  ProviderStatusEntry,
  XgProvider,
} from '../lib/modelRegistry';
