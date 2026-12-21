import { useEffect } from 'react';
import { Brand, BrandMark } from './components/Brand';
import { PUBLIC_MODEL_PROVIDERS } from './content/providers';
import { applyPageMetadata } from './lib/documentMeta';
import { DEFAULT_PAGE, SITE_DESCRIPTION } from './lib/pageMeta';

const REPO_URL = 'https://github.com/lorenzomtz/datadeke';
const ROADMAP_URL = `${REPO_URL}/issues`;

const PRINCIPLES = [
  {
    index: '01',
    title: 'All 32 teams',
    body: 'The full league is the default. Every team, player, and game is in scope — from the team switcher to shot-level views — with no shortlist of tracked teams.',
  },
  {
    index: '02',
    title: 'Public models, your call',
    body: 'Choose from free, publicly documented expected-goals models. Every view names the active model, version, and sync date so you always know whose numbers you are reading.',
  },
  {
    index: '03',
    title: 'No blended black box',
    body: 'Models stay separate. DataDeke never averages providers or invents missing values, and it does not train an expected-goals model of its own.',
  },
] as const;

export default function App() {
  useEffect(() => {
    applyPageMetadata(DEFAULT_PAGE);
  }, []);

  return (
    <div className="site" id="top">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <a className="brand-link" href="#top">
            <Brand />
          </a>
          <nav className="header-nav" aria-label="Page sections">
            <a href="#principles">Principles</a>
            <a href="#providers">Public models</a>
            <a className="header-link--roadmap" href={ROADMAP_URL} target="_blank" rel="noreferrer">
              Roadmap <span aria-hidden="true">↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="hero" aria-labelledby="hero-title">
          <div className="container hero-grid">
            <div className="hero-copy">
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Hockey visualizations · All 32 teams
              </p>
              <h1 id="hero-title">
                Public models.
                <br /> <span className="hero-accent">Sharper</span> hockey questions.
              </h1>
              <p className="lead">
                DataDeke is an independent hockey analytics workspace for exploring publicly available
                expected-goals models across every NHL team, skater, and shot.
              </p>
              <p className="hero-note">
                No house xG model. No blended black box. Just credited public models, clear provenance, and
                tools to compare them.
              </p>
              <div className="hero-actions">
                <a className="button button--primary" href="#providers">
                  Meet the public models <span aria-hidden="true">↓</span>
                </a>
                <a className="button button--ghost" href={ROADMAP_URL} target="_blank" rel="noreferrer">
                  Follow the build <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>
            </div>

            <div className="brand-stage">
              <div className="brand-plate">
                <svg className="brand-plate-art" viewBox="0 0 420 420" aria-hidden="true">
                  <circle cx="330" cy="340" r="205" fill="none" stroke="currentColor" strokeWidth="1.2" />
                  <circle cx="330" cy="340" r="126" fill="none" stroke="currentColor" strokeWidth="1.2" />
                  <circle cx="330" cy="340" r="6" fill="currentColor" />
                  <path d="M40 340h360M330 20v360" stroke="currentColor" strokeWidth="1" strokeDasharray="4 7" />
                </svg>
                <div className="brand-plate-top">
                  <span className="plate-label">Brand mark</span>
                  <span className="plate-chip">Hockey Visualizations</span>
                </div>
                <div className="brand-lockup">
                  <BrandMark size={136} className="brand-plate-mark" label="DataDeke brand mark" />
                  <div className="brand-plate-word" aria-hidden="true">
                    Data<span>Deke</span>
                  </div>
                  <div className="brand-plate-tag" aria-hidden="true">
                    Public models · One league
                  </div>
                </div>
                <div className="brand-plate-foot" aria-hidden="true">
                  <span>All 32 teams</span>
                  <span>Clear attribution</span>
                  <span>No house xG</span>
                </div>
              </div>
              <p className="brand-caption">
                <span className="swatches" aria-hidden="true">
                  <span className="swatch swatch--ink" />
                  <span className="swatch swatch--accent" />
                  <span className="swatch swatch--highlight" />
                </span>
                Built to make public hockey models easier to read, compare, and trust.
              </p>
            </div>
          </div>
        </section>

        <section className="section" id="principles" aria-labelledby="principles-title">
          <div className="container">
            <div className="section-head">
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                What we&rsquo;re building
              </p>
              <h2 id="principles-title">A league-wide workspace.</h2>
              <p className="section-lede">
                DataDeke is being built around three commitments: complete league coverage, public models
                chosen by the user, and provenance you can inspect.
              </p>
            </div>
            <ul className="principles-grid">
              {PRINCIPLES.map((principle) => (
                <li className="principle-card" key={principle.index}>
                  <span className="principle-index" aria-hidden="true">
                    {principle.index}
                  </span>
                  <h3>{principle.title}</h3>
                  <p>{principle.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="section section--providers" id="providers" aria-labelledby="providers-title">
          <div className="container">
            <div className="section-head">
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Public models, clearly credited
              </p>
              <h2 id="providers-title">Built on models people already trust.</h2>
              <p className="section-lede">
                DataDeke is designed to work with free public expected-goals models whose data is available
                through clear, legitimate access paths. Provider outputs remain attributed to their creators
                and are never presented as DataDeke&rsquo;s own.
              </p>
            </div>

            <ul className="provider-grid">
              {PUBLIC_MODEL_PROVIDERS.map((provider, index) => (
                <li className="provider-card" key={provider.id}>
                  <div className="provider-top">
                    <span className="provider-index" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <a className="provider-link" href={provider.url} target="_blank" rel="noreferrer">
                      {provider.name} <span aria-hidden="true">↗</span>
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </div>
                  <p>{provider.summary}</p>
                </li>
              ))}
            </ul>

            <div className="provider-note">
              <strong>Attribution stays separate.</strong> DataDeke is an independent project and is not
              affiliated with or endorsed by these providers. Provider names and marks belong to their
              respective owners, and each integration follows that provider&rsquo;s published terms and
              access rules.
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <a className="brand-link" href="#top">
            <Brand compact onDark />
          </a>
          <p className="footer-copy">{SITE_DESCRIPTION}</p>
          <p className="footer-meta">
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              GitHub <span aria-hidden="true">↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <span aria-hidden="true">·</span>
            <span>© {new Date().getFullYear()} DataDeke</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
