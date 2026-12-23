import { useId, useState } from 'react';
import type { PublicModelProvider } from '../content/providers';
import {
  CAPABILITY_KEYS,
  CAPABILITY_LABELS,
  getEnabledCapabilities,
} from '../lib/modelRegistry';
import {
  formatAccessTier,
  formatModelSyncDate,
  type ModelOption,
} from '../lib/modelSelection';
import {
  Badge,
  Button,
  Card,
  Chip,
  ModelStatusBadge,
} from './ui';

export interface ProviderCardProps {
  provider: PublicModelProvider;
  option: ModelOption;
  active: boolean;
  enableCommand: string;
}

function providerActionLabel(provider: PublicModelProvider, option: ModelOption): string {
  if (option.status === 'disabled') {
    return `Enable ${provider.name}`;
  }
  if (option.status === 'unconfigured') {
    return `Fix ${provider.name} setup`;
  }
  if (option.status === 'unavailable') {
    return `Troubleshoot ${provider.name}`;
  }
  return `View ${provider.name} setup`;
}

export default function ProviderCard({
  provider,
  option,
  active,
  enableCommand,
}: ProviderCardProps) {
  const [guideOpen, setGuideOpen] = useState(false);
  const titleId = `${useId().replace(/:/g, '')}-provider-title`;
  const guideId = `${useId().replace(/:/g, '')}-provider-guide`;
  const supportedCapabilities = getEnabledCapabilities(provider.capabilities);
  const missingCapabilities = CAPABILITY_KEYS.filter(
    (key) => !provider.capabilities[key],
  ).map((key) => CAPABILITY_LABELS[key]);

  return (
    <Card
      as="article"
      className="provider-card provider-card--model-hub"
      aria-label={provider.name}
      data-provider-id={provider.id}
      data-provider-status={option.status}
    >
      <div className="provider-top">
        <h3 className="provider-card__heading">
          <a
            id={titleId}
            className="provider-link"
            href={provider.url}
            target="_blank"
            rel="noreferrer"
          >
            {provider.name} <span aria-hidden="true">↗</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </h3>
        <div className="provider-card__badges">
          <ModelStatusBadge status={option.status} />
          {active && <Badge tone="success">Active model</Badge>}
          {option.isDefault && <Badge tone="info">Default</Badge>}
          {!provider.capabilities.shotLevel && (
            <Badge tone="warning">Aggregate-only</Badge>
          )}
        </div>
      </div>

      <p className="provider-card__summary">{provider.summary}</p>

      <dl className="provider-card__facts">
        <div>
          <dt>Access tier</dt>
          <dd>{formatAccessTier(provider.accessTier)}</dd>
        </div>
        <div>
          <dt>Model version</dt>
          <dd>{option.modelVersion}</dd>
        </div>
        <div>
          <dt>Sync status</dt>
          <dd>{formatModelSyncDate(option.syncedAt)}</dd>
        </div>
        <div>
          <dt>Coverage</dt>
          <dd>{provider.coverage.seasons}</dd>
        </div>
      </dl>

      {option.status === 'unconfigured' && provider.credentials ? (
        <p className="provider-card__status-help">
          {option.reason ? `${option.reason} ` : ''}Add{' '}
          <code>{provider.credentials.envVar}</code> or{' '}
          <code>{provider.credentials.fileEnvVar}</code> to configure this provider. Credential
          values are never displayed here.
        </p>
      ) : option.reason ? (
        <p className="provider-card__status-help">{option.reason}</p>
      ) : null}

      <div className="provider-card__capabilities">
        <p className="provider-card__label">Capabilities</p>
        <ul
          className="provider-capabilities"
          aria-label={`${provider.name} capabilities`}
        >
          {supportedCapabilities.map(({ key, label }) => (
            <li key={key}>
              <Chip tone="muted">{label}</Chip>
            </li>
          ))}
        </ul>
        {missingCapabilities.length > 0 && (
          <p className="provider-card__missing">
            Not published: {missingCapabilities.join(', ')}.
          </p>
        )}
      </div>

      <div className="provider-card__validation">
        <div className="provider-card__validation-head">
          <p className="provider-card__label">Published validation &amp; metrics</p>
          <Badge tone="info">Provider-reported</Badge>
        </div>
        <p>
          {provider.validation.note}{' '}
          <a href={provider.validation.url} target="_blank" rel="noreferrer">
            {provider.validation.label} <span aria-hidden="true">↗</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      </div>

      <div className="provider-card__access">
        <p className="provider-card__label">Access &amp; limitations</p>
        <ul className="provider-card__notes">
          {provider.accessNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </div>

      <div className="provider-card__links">
        <a href={provider.methodology.url} target="_blank" rel="noreferrer">
          Methodology <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <a href={provider.attribution.termsUrl} target="_blank" rel="noreferrer">
          Terms &amp; policy <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <a href={provider.attribution.url} target="_blank" rel="noreferrer">
          {provider.attribution.label} <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {provider.setupUrl && (
          <a href={provider.setupUrl} target="_blank" rel="noreferrer">
            Access setup <span aria-hidden="true">↗</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>

      <Button
        variant="ghost"
        size="sm"
        className="provider-card__toggle"
        aria-expanded={guideOpen}
        aria-controls={guideId}
        onClick={() => setGuideOpen((open) => !open)}
      >
        {providerActionLabel(provider, option)}
      </Button>

      <div
        id={guideId}
        className="provider-card__guide"
        hidden={!guideOpen}
        role="region"
        aria-label={`${provider.name} setup guidance`}
      >
        <p className="provider-card__label">Setup steps</p>
        <ol className="provider-card__steps">
          {provider.setupSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {provider.credentials && (
          <p className="provider-card__credentials">
            Credential names: <code>{provider.credentials.envVar}</code> or{' '}
            <code>{provider.credentials.fileEnvVar}</code>. DataDeke never displays credential
            values.
          </p>
        )}
        <p className="provider-card__label">
          {option.status === 'disabled' ? 'Enable locally' : 'Check locally'}
        </p>
        <p className="provider-card__command">
          <code>
            {option.status === 'disabled' ? enableCommand : 'pnpm data --status'}
          </code>
        </p>
        <p className="provider-card__guide-note">
          Provider configuration is local to the data sync. After changing providers or
          credentials, run <code>pnpm data</code> again so the Model Hub reflects the new
          status. Setup steps and credential names are documented in{' '}
          <a
            href="https://github.com/lorenzomtz/datadeke/blob/main/docs/providers.md"
            target="_blank"
            rel="noreferrer"
          >
            docs/providers.md <span aria-hidden="true">↗</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          .
        </p>
      </div>
    </Card>
  );
}
