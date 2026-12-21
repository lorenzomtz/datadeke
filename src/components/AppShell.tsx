import type { MouseEvent, ReactNode } from 'react';
import packageJson from '../../package.json';
import { PUBLIC_MODEL_PROVIDERS } from '../content/providers';
import { hashForPage } from '../lib/router';
import {
  DEFAULT_PAGE,
  PAGE_CATALOG,
  REPO_URL,
  ROADMAP_URL,
  SITE_DESCRIPTION,
  SITE_NAME,
  getPageMetadata,
  type PageKey,
} from '../lib/pageMeta';
import { Brand } from './Brand';

const PAGE_KEYS = Object.keys(PAGE_CATALOG) as PageKey[];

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
  const metadata = getPageMetadata(page);
  const homeHash = hashForPage(DEFAULT_PAGE);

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
            {PAGE_KEYS.map((pageKey, index) => {
              const item = PAGE_CATALOG[pageKey];
              const isActive = pageKey === page;

              return (
                <li key={pageKey}>
                  <a
                    className={`sidebar-nav-link${isActive ? ' is-active' : ''}`}
                    href={hashForPage(pageKey)}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span className="sidebar-nav-index" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span>{item.name}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <section className="sidebar-snapshot" aria-label="Data snapshot">
          <div className="sidebar-snapshot-head">
            <span className="sidebar-label">Data snapshot</span>
            <span className="sidebar-status">
              <span className="status-dot" aria-hidden="true" />
              Not synced
            </span>
          </div>
          <p className="sidebar-snapshot-title">No snapshot yet</p>
          <p className="sidebar-snapshot-note">
            All 32 teams, players, and games are in scope. League data and provider snapshots arrive with the
            data pipeline.
          </p>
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
            {PAGE_KEYS.map((pageKey) => {
              const item = PAGE_CATALOG[pageKey];
              const isActive = pageKey === page;

              return (
                <li key={pageKey}>
                  <a
                    className={`mobile-nav-link${isActive ? ' is-active' : ''}`}
                    href={hashForPage(pageKey)}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {item.name}
                  </a>
                </li>
              );
            })}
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
            <span className="snapshot-chip">
              <span className="status-dot" aria-hidden="true" />
              Snapshot · Not synced
            </span>
            <div className="topbar-slot" data-slot="team-switcher" role="group" aria-label="Team switcher slot">
              <span className="topbar-slot-label">Team</span>
              <span className="topbar-slot-value">All 32 teams</span>
            </div>
            <div className="topbar-slot" data-slot="model-selector" role="group" aria-label="Active model slot">
              <span className="topbar-slot-label">Model</span>
              <span className="topbar-slot-value">Not selected</span>
            </div>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="shell-content" data-page={page}>
          {children}
        </main>

        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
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
