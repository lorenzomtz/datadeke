import DerivedFormulaReference from '../components/DerivedFormulaReference';
import ModelComparison from '../components/ModelComparison';
import { ModelSelectionList } from '../components/ModelSelector';
import PageScaffold from '../components/PageScaffold';
import ProviderCapabilityMatrix from '../components/ProviderCapabilityMatrix';
import ProviderCard from '../components/ProviderCard';
import {
  Button,
  Disclosure,
  SectionHeader,
  StatePanel,
} from '../components/ui';
import { PUBLIC_MODEL_PROVIDERS } from '../content/providers';
import { useTeamContext } from '../context/TeamContext';
import { PROVIDER_IDS, type ProviderId } from '../lib/modelRegistry';
import { scrollToSection } from '../lib/scroll';

const USAGE_RULES = [
  {
    title: 'No custom xG model',
    body: 'DataDeke does not fit, train, tune, calibrate, or publish its own xG model. It uses public models and credits them.',
  },
  {
    title: 'Consistent provider records',
    body: 'Each provider’s team, game, skater, goalie, and shot records are imported into one shared format with model version, sync date, and attribution attached. A failed sync never produces partial values.',
  },
  {
    title: 'Provenance labels',
    body: 'Every value is labeled provider-published, DataDeke-derived arithmetic, or unavailable with a reason. Missing values never become zero or another provider’s numbers.',
  },
  {
    title: 'Supported views',
    body: 'Each model’s published data decides which views it can power. A view that needs missing data shows an unavailable state with model-switch options instead of substituting data.',
  },
  {
    title: 'No cross-model blending',
    body: 'Every xG-dependent view reads from one active model. Comparisons show providers side by side without averaging or blending them into a single rating.',
  },
] as const;

function enableCommandFor(
  providerId: ProviderId,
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
    <PageScaffold page="modelHub">
      <section className="model-hub-selection" aria-labelledby="model-hub-active-title">
        <SectionHeader
          title="Active model"
          titleId="model-hub-active-title"
          description="Views read from one enabled model at a time. Switching refreshes dependent views; values are never blended across models."
          actions={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => scrollToSection('model-comparison', { focus: true })}
            >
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
        tabIndex={-1}
      >
        <SectionHeader
          title="Public model providers"
          titleId="provider-cards-title"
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
          title="How DataDeke uses public models"
          titleId="model-usage-title"
          description="DataDeke credits public models and does not publish an xG model of its own."
        />
        <Disclosure
          className="model-hub-disclosure"
          summary="Usage rules, model differences, and access policy"
        >
          <ul className="model-hub-rules">
            {USAGE_RULES.map((rule) => (
              <li key={rule.title}>
                <h3>{rule.title}</h3>
                <p>{rule.body}</p>
              </li>
            ))}
          </ul>
          <div className="model-hub-note">
            <h3>Why model values differ</h3>
            <p>
              Public xG models use different shot features, training seasons, and strength-state
              handling. Some are built for shot-level data while others publish aggregate tables
              only. Follow each provider&rsquo;s methodology when comparing values.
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
          </div>
          <div className="model-hub-note">
            <h3>Access rules and out-of-scope sources</h3>
            <p>
              DataDeke uses documented public downloads, approved free keys, and open datasets
              only. It never scrapes human-facing pages, bypasses rate limits or paywalls, or
              mirrors restricted files. Paid and subscription-gated providers are out of scope.
            </p>
          </div>
        </Disclosure>
      </section>

      <section
        className="model-hub-section"
        id="capability-matrix"
        aria-labelledby="capability-matrix-title"
      >
        <SectionHeader
          title="What each public model publishes"
          titleId="capability-matrix-title"
          description="Published record coverage by model."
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
          title="Compare providers side by side"
          titleId="model-comparison-title"
          description="Compare one metric across enabled providers. Missing values stay N/A, never interpolated or filled from another provider."
        />
        <ModelComparison />
      </section>

      <DerivedFormulaReference activeModel={activeModel} className="model-hub-reference" />
    </PageScaffold>
  );
}
