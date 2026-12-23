import DerivedFormulaReference from '../components/DerivedFormulaReference';
import { ModelSelectionList } from '../components/ModelSelector';
import PageScaffold from '../components/PageScaffold';
import ProviderCapabilityMatrix from '../components/ProviderCapabilityMatrix';
import ProviderCard from '../components/ProviderCard';
import {
  Button,
  Card,
  SectionHeader,
  StatePanel,
} from '../components/ui';
import { PUBLIC_MODEL_PROVIDERS } from '../content/providers';
import { useTeamContext } from '../context/TeamContext';
import { PROVIDER_IDS } from '../lib/modelRegistry';

const USAGE_RULES = [
  {
    title: 'No custom xG model',
    body: 'DataDeke does not fit, train, tune, calibrate, or publish its own xG model. It consumes and credits public models.',
  },
  {
    title: 'Normalized provider records',
    body: 'Adapters normalize each provider into canonical team, game, skater, goalie, and shot records stamped with providerId, modelVersion, syncedAt, and attribution. Missing files or schema drift fail the sync instead of creating partial or inferred values.',
  },
  {
    title: 'Provenance labels',
    body: 'Every value is labeled provider-published, DataDeke-derived arithmetic, or unavailable with a reason. Missing values never become zero or another provider’s numbers.',
  },
  {
    title: 'Capability gating',
    body: 'Registry Capabilities decide which views a model can support. A view that needs a missing Capability shows an unavailable state with switch options instead of substituting data.',
  },
  {
    title: 'No cross-model blending',
    body: 'Every xG-dependent view reads from exactly one active provider. Comparisons place providers side by side without averaging, interpolating, or blending them into a single rating.',
  },
] as const;

function scrollToSection(id: string): void {
  const section = document.getElementById(id);
  section?.scrollIntoView({
    behavior:
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    block: 'start',
  });
  section?.focus({ preventScroll: true });
}

function enableCommandFor(
  providerId: string,
  options: ReturnType<typeof useTeamContext>['modelOptions'],
): string {
  const enabledIds = PROVIDER_IDS.filter((id) => {
    if (id === providerId) {
      return true;
    }
    const option = options.find((entry) => entry.providerId === id);
    return option !== undefined && option.status !== 'disabled' && option.status !== 'unavailable';
  });
  return `pnpm data --providers ${enabledIds.join(',')}`;
}

export default function ModelHubPage() {
  const {
    leagueStatus,
    leagueError,
    activeModel,
    activeModelId,
    activeModelOption,
    modelOptions,
    retry,
  } = useTeamContext();
  const selectedProviderId = activeModelOption?.providerId ?? activeModelId;
  const providerRows = PUBLIC_MODEL_PROVIDERS.map((provider) => ({
    provider,
    option: modelOptions.find((entry) => entry.providerId === provider.id) ?? null,
    active: provider.id === selectedProviderId,
  }));

  return (
    <PageScaffold page="modelHub" eyebrow="Model Hub workspace">
      <section className="model-hub-selection" aria-labelledby="model-hub-active-title">
        <SectionHeader
          eyebrow="Active model"
          title="Choose one public model at a time"
          titleId="model-hub-active-title"
          description="Every xG-driven view reads from exactly one enabled public provider. Switching refreshes dependent views and never blends providers."
          actions={
            <Button variant="ghost" onClick={() => scrollToSection('model-comparison')}>
              Compare public models <span aria-hidden="true">↓</span>
            </Button>
          }
        />
        <ModelSelectionList />
      </section>

      <section
        className="model-hub-section"
        id="provider-cards"
        aria-labelledby="provider-cards-title"
      >
        <SectionHeader
          eyebrow="Public model providers"
          title="Four free models, clearly credited"
          titleId="provider-cards-title"
          description="Provider cards show methodology, published validation references, access tiers, setup steps, Capability badges, status, model version, and sync date. Credential values are never displayed."
        />
        {leagueStatus === 'loading' ? (
          <StatePanel
            state="loading"
            title="Loading provider status"
            description="Reading enabled and configured providers from the league snapshot."
          />
        ) : leagueStatus === 'error' ? (
          <StatePanel
            state="error"
            title="Provider status unavailable"
            description={leagueError ?? 'The league snapshot could not be loaded.'}
            action={
              <Button size="sm" onClick={retry}>
                Retry provider status
              </Button>
            }
          />
        ) : (
          <ul className="provider-grid model-hub__provider-grid">
            {providerRows.map(({ provider, option, active }) => (
              <li key={provider.id} className="model-hub__provider-item">
                {option ? (
                  <ProviderCard
                    provider={provider}
                    option={option}
                    active={active}
                    enableCommand={enableCommandFor(provider.id, modelOptions)}
                  />
                ) : (
                  <StatePanel
                    state="unavailable"
                    title={`${provider.name} status unavailable`}
                    description="Provider metadata is missing from this sync."
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        className="model-hub-section"
        aria-labelledby="model-usage-title"
      >
        <SectionHeader
          eyebrow="How DataDeke uses public models"
          title="A model consumer, not a model author"
          titleId="model-usage-title"
          description="DataDeke keeps provider outputs separate, transparent, and credited. It does not fit, train, tune, calibrate, or blend an xG model of its own."
        />
        <ul className="model-hub-grid">
          {USAGE_RULES.map((rule) => (
            <Card as="li" key={rule.title} tone="subtle" className="model-hub-card">
              <h3>{rule.title}</h3>
              <p>{rule.body}</p>
            </Card>
          ))}
        </ul>
        <Card className="model-hub-note">
          <h3>Why model values differ</h3>
          <p>
            Public xG models use different shot features, training seasons, and strength-state
            handling. Some are built for shot-level data while others publish aggregate tables
            only. Differences are descriptive, not &ldquo;correct vs. wrong&rdquo; — follow each
            provider&rsquo;s methodology before comparing values:
          </p>
          <ul className="model-hub-methodology-links">
            {PUBLIC_MODEL_PROVIDERS.map((provider) => (
              <li key={provider.id}>
                <a href={provider.methodology.url} target="_blank" rel="noreferrer">
                  {provider.name} methodology <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </Card>
        <Card tone="subtle" className="model-hub-note">
          <h3>Access rules and out-of-scope sources</h3>
          <p>
            DataDeke uses documented public downloads, approved free keys, and open datasets
            only. It never scrapes human-facing pages, bypasses rate limits or paywalls, or
            mirrors restricted files. Paid and subscription-gated providers are out of scope.
          </p>
        </Card>
      </section>

      <section
        className="model-hub-section"
        id="capability-matrix"
        aria-labelledby="capability-matrix-title"
      >
        <SectionHeader
          eyebrow="Capability matrix"
          title="What each public model publishes"
          titleId="capability-matrix-title"
          description="Capabilities match the Provider registry. Aggregate-only providers are highlighted and never substitute for shot-level or period-split views."
        />
        {leagueStatus === 'ready' && modelOptions.length > 0 ? (
          <ProviderCapabilityMatrix
            rows={providerRows
              .filter(
                (row): row is typeof row & { option: NonNullable<typeof row.option> } =>
                  row.option !== null,
              )
              .map(({ provider, option, active }) => ({ provider, option, active }))}
          />
        ) : leagueStatus === 'loading' ? (
          <StatePanel
            state="loading"
            title="Loading capability matrix"
            description="Reading provider Capabilities from the league snapshot."
          />
        ) : (
          <StatePanel
            state="unavailable"
            title="Capability matrix unavailable"
            description="Provider metadata could not be loaded from the league snapshot."
          />
        )}
      </section>

      <section
        className="model-hub-section model-hub-section--comparison"
        id="model-comparison"
        aria-labelledby="model-comparison-title"
        tabIndex={-1}
      >
        <SectionHeader
          eyebrow="Model comparison"
          title="Compare providers side by side"
          titleId="model-comparison-title"
          description="Compare enabled providers without blending, interpolating, or filling missing values. The comparison workspace arrives with the comparison view in this milestone."
        />
        <StatePanel
          state="empty"
          title="Comparison workspace in progress"
          description="Provider cards, setup guidance, and the Capability matrix above are ready. Side-by-side comparison lands with the next change."
        />
      </section>

      <DerivedFormulaReference activeModel={activeModel} className="model-hub-reference" />
    </PageScaffold>
  );
}
