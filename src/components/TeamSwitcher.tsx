import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { useTeamContext } from '../context/TeamContext';
import {
  filterTeamGroups,
  formatTeamPoints,
  formatTeamRecord,
  formatXgShare,
} from '../lib/teamDirectory';
import TeamXgBadge from './TeamXgBadge';
import { SearchField, TeamLogo } from './ui';

type PendingFocus = 'search' | 'first' | 'last' | null;

function formatSyncedDate(value: string): string {
  return value ? value.slice(0, 10) : 'unknown';
}

function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export default function TeamSwitcher() {
  const {
    status,
    selectedTeam,
    directory,
    selectTeam,
    activeModel,
    activeModelStatus,
  } = useTeamContext();
  const menuId = `${useId().replace(/:/g, '')}-team-menu`;
  const searchId = `${menuId}-search`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<PendingFocus>(null);

  const filteredGroups = useMemo(
    () => filterTeamGroups(directory?.groups ?? [], query),
    [directory, query],
  );
  const filteredTeams = useMemo(
    () => filteredGroups.flatMap((group) => group.teams),
    [filteredGroups],
  );

  const focusSearch = () => {
    panelRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
  };

  const focusItem = (index: number) => {
    const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]');
    items?.[index]?.focus();
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    const pending = pendingFocusRef.current;
    pendingFocusRef.current = null;
    if (pending === 'search') {
      focusSearch();
    } else if (pending === 'last') {
      focusItem(filteredTeams.length - 1);
    } else if (pending === 'first') {
      focusItem(0);
    }
  }, [open, filteredTeams.length]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
        setQuery('');
        pendingFocusRef.current = null;
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  const openMenu = (focus: Exclude<PendingFocus, null>) => {
    setQuery('');
    setActiveIndex(focus === 'last' ? Math.max((directory?.teams.length ?? 1) - 1, 0) : 0);
    pendingFocusRef.current = focus;
    setOpen(true);
  };

  const closeWithoutFocus = () => {
    setOpen(false);
    setQuery('');
    pendingFocusRef.current = null;
  };

  const closeAndReturnFocus = () => {
    setOpen(false);
    setQuery('');
    pendingFocusRef.current = null;
    triggerRef.current?.focus();
  };

  const chooseTeam = (abbrev: string) => {
    selectTeam(abbrev);
    closeAndReturnFocus();
  };

  const moveItemFocus = (nextIndex: number) => {
    if (filteredTeams.length === 0) {
      return;
    }
    const count = filteredTeams.length;
    const wrapped = ((nextIndex % count) + count) % count;
    setActiveIndex(wrapped);
    focusItem(wrapped);
  };

  const handleTriggerClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (open) {
      closeWithoutFocus();
      return;
    }
    openMenu(event.detail === 0 ? 'first' : 'search');
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (open) {
        moveItemFocus(0);
      } else {
        openMenu('first');
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (open) {
        moveItemFocus(filteredTeams.length - 1);
      } else {
        openMenu('last');
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      closeAndReturnFocus();
    }
  };

  const handleSearchChange = (event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value);
    setActiveIndex(0);
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveItemFocus(0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveItemFocus(filteredTeams.length - 1);
    } else if (event.key === 'Enter' && filteredTeams.length > 0) {
      event.preventDefault();
      chooseTeam(filteredTeams[0].team.abbrev);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeAndReturnFocus();
    }
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (filteredTeams.length === 0) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeAndReturnFocus();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveItemFocus(activeIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveItemFocus(activeIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveItemFocus(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveItemFocus(filteredTeams.length - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeAndReturnFocus();
    }
  };

  const handleItemKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    abbrev: string,
  ) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      chooseTeam(abbrev);
    }
  };

  const handleRootBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!open) {
      return;
    }
    const next = event.relatedTarget;
    if (!(next instanceof Node && event.currentTarget.contains(next))) {
      closeWithoutFocus();
    }
  };

  const record = selectedTeam ? formatTeamRecord(selectedTeam.standings) : '';
  const points = selectedTeam ? formatTeamPoints(selectedTeam.standings) : '';
  const triggerLabel = selectedTeam
    ? `Team: ${selectedTeam.team.name}, ${record}, ${points}`
    : undefined;

  return (
    <div
      className="team-switcher"
      data-slot="team-switcher"
      ref={rootRef}
      onBlur={handleRootBlur}
    >
      <button
        ref={triggerRef}
        type="button"
        className="team-switcher__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        aria-busy={status === 'loading' ? true : undefined}
        disabled={status !== 'ready' || !selectedTeam}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="team-switcher__field-label">Team</span>
        {selectedTeam && (
          <TeamLogo
            abbr={selectedTeam.team.abbrev}
            name={selectedTeam.team.name}
            src={selectedTeam.team.logos.light}
            size="sm"
            className="team-switcher__trigger-logo"
          />
        )}
        <span className="team-switcher__trigger-copy">
          <span className="team-switcher__team-name">
            {selectedTeam?.team.name ??
              (status === 'error'
                ? 'Teams unavailable'
                : status === 'loading'
                  ? 'Loading teams…'
                  : 'Team unavailable')}
          </span>
          {selectedTeam && (
            <span className="team-switcher__team-meta">
              {record} · {points}
            </span>
          )}
        </span>
        <span className="team-switcher__chevron" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && selectedTeam && (
        <div className="team-switcher__panel" ref={panelRef}>
          <div className="team-switcher__search">
            <SearchField
              id={searchId}
              label="Search teams"
              value={query}
              onChange={handleSearchChange}
              onKeyDown={handleSearchKeyDown}
              placeholder="Full name, common name, or abbreviation"
              autoComplete="off"
              aria-controls={menuId}
            />
          </div>

          <div
            id={menuId}
            role="menu"
            aria-label="Select a team"
            className="team-switcher__list"
            ref={menuRef}
            onKeyDown={handleMenuKeyDown}
          >
            {filteredGroups.length === 0 ? (
              <p className="team-switcher__empty" role="status">
                No teams match “{query.trim()}”.
              </p>
            ) : (
              filteredGroups.map((group, groupIndex) => {
                const groupLabelId = `${menuId}-group-${groupIndex}`;
                return (
                  <div
                    key={group.key}
                    className="team-switcher__group"
                    role="group"
                    aria-labelledby={groupLabelId}
                  >
                    <p id={groupLabelId} className="team-switcher__group-label">
                      {group.label}
                    </p>
                    {group.teams.map((entry) => {
                      const index = filteredTeams.findIndex(
                        (option) => option.team.abbrev === entry.team.abbrev,
                      );
                      const isSelected = entry.team.abbrev === selectedTeam.team.abbrev;
                      const optionRecord = formatTeamRecord(entry.standings);
                      const optionPoints = formatTeamPoints(entry.standings);
                      const xgText = formatXgShare(entry.xgShare);
                      const optionLabel = `${entry.team.name}, ${optionRecord}, ${optionPoints}, xG share ${xgText}`;

                      return (
                        <button
                          key={entry.team.abbrev}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          aria-label={optionLabel}
                          tabIndex={index === activeIndex ? 0 : -1}
                          className={cx(
                            'team-switcher__option',
                            isSelected && 'is-selected',
                          )}
                          onClick={() => chooseTeam(entry.team.abbrev)}
                          onFocus={() => setActiveIndex(index)}
                          onMouseEnter={() => setActiveIndex(index)}
                          onKeyDown={(event) => handleItemKeyDown(event, entry.team.abbrev)}
                        >
                          <TeamLogo
                            abbr={entry.team.abbrev}
                            name={entry.team.name}
                            src={entry.team.logos.light}
                            size="sm"
                            className="team-switcher__option-logo"
                          />
                          <span className="team-switcher__option-copy">
                            <span className="team-switcher__option-name">
                              {entry.team.name}
                            </span>
                            <span className="team-switcher__option-meta">
                              {optionRecord} · {optionPoints}
                            </span>
                          </span>
                          <TeamXgBadge
                            teamName={entry.team.name}
                            xgShare={entry.xgShare}
                            activeModel={activeModel}
                            className="team-switcher__xg-badge"
                          />
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>

          <div className="team-switcher__footer">
            <p className="team-switcher__snapshot">
              League snapshot {directory?.snapshotDate ?? 'unknown'}
            </p>
            {activeModel?.valuesAvailable ? (
              <p className="team-switcher__model">
                xG share:{' '}
                <a
                  href={activeModel.attribution.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {activeModel.attribution.text}
                </a>{' '}
                · model {activeModel.modelVersion} · synced{' '}
                {formatSyncedDate(activeModel.syncedAt)}
              </p>
            ) : activeModel?.supportsTeamXg && activeModelStatus === 'loading' ? (
              <p className="team-switcher__model">
                Loading xG share from {activeModel.name}…
              </p>
            ) : activeModel?.supportsTeamXg && activeModelStatus === 'error' ? (
              <p className="team-switcher__model">
                xG share — · could not load {activeModel.name}
              </p>
            ) : (
              <p className="team-switcher__model">
                xG share — · no active team-capable model
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
