import type { MouseEvent, ReactNode } from 'react';
import packageJson from '../../package.json';
import { PUBLIC_MODEL_PROVIDERS } from '../content/providers';
import { hashForPage } from '../lib/router';
import {
  DEFAULT_PAGE,
  PAGE_CATALOG,
  PAGE_KEYS,
  REPO_URL,
  ROADMAP_URL,
  SITE_DESCRIPTION,
  SITE_NAME,
  getPageMetadata,
  type PageKey,
} from '../lib/pageMeta';
import { useTeamContext } from '../context/TeamContext';
import { Brand } from './Brand';
import { InlineAlert } from './ui';
import ModelAttributionChip from './ModelAttributionChip';
import ModelSelector from './ModelSelector';
import TeamSwitcher from './TeamSwitcher';
import { Button, Chip } from './ui';

interface AppShellProps {
  page: PageKey;
  children: ReactNode;
}

function skipToContent(event: MouseEvent<HTMLAnchorElement>): void {
  event.preventDefault();
  const main = document.getElementById('main');
  main?.focus();
  main?.scrollIntoView({ block: 'start' });
}

export default function AppShell({ page, children }: AppShellProps) {
  const {
    leagueStatus,
    leagueError,
    league,
    modelNotice,
    retry,
  } = useTeamContext();
  const metadata = getPageMetadata(page);
  const homeHash = hashForPage(DEFAULT_PAGE);
  const pageLinks = PAGE_KEYS.map((pageKey, index) => ({
    key: pageKey,
    name: PAGE_CATALOG[pageKey].name,
    href: hashForPage(pageKey),
    isActive: pageKey === page,
    index,
  }));

  return (
    <div className="app-shell" id="top">
      <a className="skip-link" href="#main" onClick={skipToContent}>
        Skip to content
      </a>

      <aside className="sidebar" aria-label="Workspace sidebar">
        <a className="brand-link sidebar-brand" href={homeHash}>
          <Brand onDark />
        </a>

        <nav className="sidebar-nav" aria-label="Primary">
          <p className="sidebar-label">Workspace</p>
          <ul className="sidebar-nav-list">
            {pageLinks.map((link) => (
              <li key={link.key}>
                <a
                  className={`sidebar-nav-link${link.isActive ? ' is-active' : ''}`}
                  href={link.href}
                  aria-current={link.isActive ? 'page' : undefined}
                >
                  <span className="sidebar-nav-index" aria-hidden="true">
                    {String(link.index + 1).padStart(2, '0')}
                  </span>
                  <span>{link.name}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <section className="sidebar-snapshot" aria-label="Data snapshot">
          <div className="sidebar-snapshot-head">
            <span className="sidebar-label">Data snapshot</span>
            <span className="sidebar-status" role="status">
              <span className="status-dot" aria-hidden="true" />
              {leagueStatus === 'ready' ? 'Loaded' : leagueStatus === 'error' ? 'Unavailable' : 'Loading'}
            </span>
          </div>
          <p className="sidebar-snapshot-title">
            {leagueStatus === 'ready'
              ? 'League snapshot loaded'
              : leagueStatus === 'error'
                ? 'Snapshot unavailable'
                : 'Loading league snapshot'}
          </p>
          <p className="sidebar-snapshot-note">
            {leagueStatus === 'ready' && league
              ? `All ${league.counts.teams} teams · ${league.counts.games} games · ${league.counts.players} players · Snapshot ${league.snapshotDate}`
              : leagueStatus === 'error'
                ? (leagueError ?? 'The league snapshot could not be loaded.')
                : 'Loading the league directory, standings, and provider metadata.'}
          </p>
          {leagueStatus === 'error' && (
            <Button variant="ghost" size="sm" className="sidebar-retry" onClick={retry}>
              Retry snapshot
            </Button>
          )}
        </section>

        <div className="sidebar-footer">
          <p className="sidebar-footer-row">
            <span>{PUBLIC_MODEL_PROVIDERS.length} public models</span>
            <span>v{packageJson.version}</span>
          </p>
          <p className="sidebar-footer-note">Independent hockey analytics · No house xG</p>
        </div>
      </aside>

      <header className="mobile-header">
        <div className="mobile-brand-row">
          <a className="brand-link" href={homeHash} aria-label={`${SITE_NAME} home`}>
            <Brand compact />
          </a>
          <span className="mobile-brand-note">All 32 teams</span>
        </div>
        <nav className="mobile-nav" aria-label="Mobile primary">
          <ul className="mobile-nav-list">
            {pageLinks.map((link) => (
              <li key={link.key}>
                <a
                  className={`mobile-nav-link${link.isActive ? ' is-active' : ''}`}
                  href={link.href}
                  aria-current={link.isActive ? 'page' : undefined}
                >
                  {link.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <div className="shell-main">
        <header className="topbar">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <ol>
              <li>
                <span>Workspace</span>
              </li>
              <li aria-current="page">{metadata.name}</li>
            </ol>
          </nav>

          <div className="topbar-controls">
            <Chip dot>
              {leagueStatus === 'ready' && league
                ? `Snapshot · ${league.snapshotDate}`
                : leagueStatus === 'error'
                  ? 'Snapshot · Unavailable'
                  : 'Snapshot · Loading'}
            </Chip>
            <TeamSwitcher />
            <ModelSelector />
            <ModelAttributionChip />
          </div>
        </header>

        {modelNotice && (
          <InlineAlert tone="warning" role="status" className="model-fallback-notice">
            {modelNotice}
          </InlineAlert>
        )}

        <main id="main" tabIndex={-1} className="shell-content" data-page={page}>
          {children}
        </main>

        <div
          className="sr-only"
          role="status"
          aria-label="Page change announcement"
          aria-live="polite"
          aria-atomic="true"
        >
          {metadata.name}
        </div>

        <footer className="site-footer">
          <div className="container footer-inner">
            <a className="brand-link" href={homeHash}>
              <Brand compact onDark />
            </a>
            <p className="footer-copy">{SITE_DESCRIPTION}</p>
            <p className="footer-meta">
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                GitHub <span aria-hidden="true">↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <span aria-hidden="true">·</span>
              <span>
                <a href={ROADMAP_URL} target="_blank" rel="noreferrer">
                  Roadmap <span className="sr-only">(opens in a new tab)</span>
                </a>
              </span>
              <span aria-hidden="true">·</span>
              <span>© {new Date().getFullYear()} {SITE_NAME}</span>
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
