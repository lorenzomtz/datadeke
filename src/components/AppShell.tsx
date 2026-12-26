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
  SITE_NAME,
  getPageMetadata,
  type PageKey,
} from '../lib/pageMeta';
import { useTeamContext } from '../context/TeamContext';
import { Brand } from './Brand';
import { Button, InlineAlert } from './ui';
import ModelSelector from './ModelSelector';
import TeamSwitcher from './TeamSwitcher';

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
  const pageLinks = PAGE_KEYS.map((pageKey) => ({
    key: pageKey,
    name: PAGE_CATALOG[pageKey].name,
    href: hashForPage(pageKey),
    isActive: pageKey === page,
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
          <ul className="sidebar-nav-list">
            {pageLinks.map((link) => (
              <li key={link.key}>
                <a
                  className={`sidebar-nav-link${link.isActive ? ' is-active' : ''}`}
                  href={link.href}
                  aria-current={link.isActive ? 'page' : undefined}
                >
                  {link.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <section className="sidebar-snapshot" aria-label="Data snapshot">
          <p className="sidebar-snapshot-title">League snapshot</p>
          {leagueStatus === 'ready' && league ? (
            <>
              <p className="sidebar-snapshot-date">{league.snapshotDate}</p>
              <p className="sidebar-snapshot-note">
                All {league.counts.teams} teams, {league.counts.games} games,{' '}
                {league.counts.players} players
              </p>
            </>
          ) : leagueStatus === 'error' ? (
            <>
              <p className="sidebar-snapshot-note">
                {leagueError ?? 'The league snapshot could not be loaded.'}
              </p>
              <Button variant="ghost" size="sm" className="sidebar-retry" onClick={retry}>
                Retry snapshot
              </Button>
            </>
          ) : (
            <p className="sidebar-snapshot-note">Loading league snapshot…</p>
          )}
        </section>

        <div className="sidebar-footer">
          <p className="sidebar-footer-row">
            <span>{PUBLIC_MODEL_PROVIDERS.length} public models</span>
            <span>v{packageJson.version}</span>
          </p>
        </div>
      </aside>

      <header className="mobile-header">
        <div className="mobile-brand-row">
          <a className="brand-link" href={homeHash} aria-label={`${SITE_NAME} home`}>
            <Brand compact />
          </a>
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
          <div className="topbar-controls">
            <TeamSwitcher />
            <ModelSelector />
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
            <ul className="footer-meta">
              <li>
                <a href={REPO_URL} target="_blank" rel="noreferrer">
                  GitHub <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
              <li>
                <a href={ROADMAP_URL} target="_blank" rel="noreferrer">
                  Roadmap <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
              <li>© {new Date().getFullYear()} {SITE_NAME}</li>
            </ul>
          </div>
        </footer>
      </div>
    </div>
  );
}
