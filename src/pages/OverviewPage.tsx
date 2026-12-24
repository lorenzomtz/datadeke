import { BrandMark } from '../components/Brand';
import FinishingLeadersCard from '../components/FinishingLeadersCard';
import GoaltendingCard from '../components/GoaltendingCard';
import OverviewSnapshot from '../components/OverviewSnapshot';
import RecentFormCard from '../components/RecentFormCard';
import ShotMapPreview from '../components/ShotMapPreview';
import TeamTrendChart from '../components/TeamTrendChart';
import { Button, ButtonLink, Card, Chip, Eyebrow, ProviderNotice, SectionHeader } from '../components/ui';
import { PUBLIC_MODEL_PROVIDERS } from '../content/providers';
import { getEnabledCapabilities } from '../lib/modelRegistry';
import { ROADMAP_URL } from '../lib/pageMeta';
import { scrollToSection } from '../lib/scroll';

const PRINCIPLES = [
  {
    index: '01',
    title: 'All 32 teams',
    body: 'The full league is always in scope. Every team, player, and game is included — from the team switcher to shot-level views — across all 32 NHL clubs.',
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

export default function OverviewPage() {
  return (
    <>
      <OverviewSnapshot />
      <TeamTrendChart />
      <FinishingLeadersCard />
      <ShotMapPreview />
      <GoaltendingCard />
      <RecentFormCard />
      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero-grid">
          <div className="hero-copy">
            <Eyebrow>Hockey visualizations · All 32 teams</Eyebrow>
            <h2 id="hero-title" className="hero-title">
              Public models.
              <br /> <span className="hero-accent">Sharper</span> hockey questions.
            </h2>
            <p className="lead">
              DataDeke is an independent hockey analytics workspace for exploring publicly available
              expected-goals models across every NHL team, skater, and shot.
            </p>
            <p className="hero-note">
              No house xG model. No blended black box. Just credited public models, clear provenance, and
              tools to compare them.
            </p>
            <div className="hero-actions">
              <Button onClick={() => scrollToSection('providers')}>
                Meet the public models <span aria-hidden="true">↓</span>
              </Button>
              <ButtonLink href={ROADMAP_URL} target="_blank" rel="noreferrer">
                Follow the build <span aria-hidden="true">↗</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </ButtonLink>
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
                <Chip className="plate-chip">Hockey Visualizations</Chip>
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
          <SectionHeader
            eyebrow="What we’re building"
            title="A league-wide workspace."
            titleId="principles-title"
            description="DataDeke is being built around three commitments: complete league coverage, public models chosen by the user, and provenance you can inspect."
          />
          <ul className="principles-grid">
            {PRINCIPLES.map((principle) => (
              <Card as="li" className="principle-card" key={principle.index}>
                <span className="principle-index" aria-hidden="true">
                  {principle.index}
                </span>
                <h3>{principle.title}</h3>
                <p>{principle.body}</p>
              </Card>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--providers" id="providers" aria-labelledby="providers-title">
        <div className="container">
          <SectionHeader
            eyebrow="Public models, clearly credited"
            title="Built on models people already trust."
            titleId="providers-title"
            description="DataDeke is designed to work with free public expected-goals models whose data is available through clear, legitimate access paths. Provider outputs remain attributed to their creators and are never presented as DataDeke’s own."
          />

          <ul className="provider-grid">
            {PUBLIC_MODEL_PROVIDERS.map((provider, index) => (
              <Card as="li" className="provider-card" key={provider.id}>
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
                <ul
                  className="provider-capabilities"
                  aria-label={`${provider.name} capabilities`}
                >
                  {getEnabledCapabilities(provider.capabilities).map(({ key, label }) => (
                    <li key={key}>
                      <Chip tone="muted">{label}</Chip>
                    </li>
                  ))}
                </ul>
                <div className="provider-meta">
                  <span>{provider.accessTier === 'key-required' ? 'Free key' : 'Public download'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Model {provider.modelVersion}</span>
                </div>
              </Card>
            ))}
          </ul>

          <ProviderNotice provider="Attribution stays separate.">
            DataDeke is an independent project and is not affiliated with or endorsed by these providers.
            Provider names and marks belong to their respective owners, and each integration follows that
            provider’s published terms and access rules.
          </ProviderNotice>
        </div>
      </section>
    </>
  );
}
