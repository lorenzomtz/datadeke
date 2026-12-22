import type { ReactNode } from 'react';
import { useTeamContext } from '../context/TeamContext';
import type { ProviderCapabilities } from '../lib/modelRegistry';
import {
  capabilityLabel,
  findCapabilitySwitchOptions,
  modelSupportsCapability,
} from '../lib/modelSelection';
import { Button, ButtonLink, CapabilityWarning, StatePanel } from './ui';
import { cx } from './ui/cx';

export interface CapabilityGateProps {
  capability: keyof ProviderCapabilities;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

export default function CapabilityGate({
  capability,
  title,
  description,
  children,
  className,
}: CapabilityGateProps) {
  const {
    leagueStatus,
    leagueError,
    activeModelId,
    activeModelOption,
    activeModelStatus,
    activeModelError,
    modelOptions,
    selectModel,
    retry,
  } = useTeamContext();

  const label = capabilityLabel(capability);
  const unavailableTitle = title ?? `${label} unavailable`;
  const switchLabel =
    capability === 'shotLevel'
      ? 'Switch to a shot-level model'
      : `Switch to a ${label.toLowerCase()} model`;
  const supportsCapability = modelSupportsCapability(activeModelOption, capability);

  if (leagueStatus === 'loading') {
    return (
      <StatePanel
        className={cx('capability-gate', className)}
        state="loading"
        title="Loading active model"
        description="Reading the enabled public models for this view."
      />
    );
  }

  if (leagueStatus === 'error') {
    return (
      <StatePanel
        className={cx('capability-gate', className)}
        state="error"
        title="Active model unavailable"
        description={leagueError ?? 'The league snapshot could not be loaded.'}
        action={
          <Button size="sm" onClick={retry}>
            Retry model data
          </Button>
        }
      />
    );
  }

  if (!activeModelId || !activeModelOption) {
    return (
      <CapabilityWarning
        className={cx('capability-gate', className)}
        title={unavailableTitle}
        action={
          <ButtonLink href="#/models" size="sm">
            Open Model Hub
          </ButtonLink>
        }
      >
        No active model is selected for this view. Choose an enabled public model in Model Hub to
        load {label}.
      </CapabilityWarning>
    );
  }

  if (!supportsCapability) {
    const switchOptions = findCapabilitySwitchOptions(modelOptions, capability).filter(
      (option) => option.providerId !== activeModelOption.providerId,
    );
    const missingMessage =
      capability === 'shotLevel'
        ? `${activeModelOption.name} is aggregate-only and does not publish the shotLevel Capability (${label}). Shot-level views stay unavailable and are never filled from another provider.`
        : `${activeModelOption.name} does not publish the ${capability} Capability (${label}). This view stays unavailable and is never filled from another provider.`;

    const action =
      switchOptions.length > 0 ? (
        <div className="capability-gate__switch" role="group" aria-label={switchLabel}>
          <span className="capability-gate__switch-label">{switchLabel}</span>
          <div className="capability-gate__actions">
            {switchOptions.map((option) => (
              <Button
                key={option.providerId}
                size="sm"
                onClick={() => selectModel(option.providerId)}
              >
                {option.name}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <span className="capability-gate__no-switch">
          {switchLabel}: no other enabled public model publishes this Capability.
        </span>
      );

    return (
      <CapabilityWarning
        className={cx('capability-gate', className)}
        title={unavailableTitle}
        action={action}
      >
        {description ?? missingMessage}
      </CapabilityWarning>
    );
  }

  if (activeModelStatus === 'error') {
    return (
      <StatePanel
        className={cx('capability-gate', className)}
        state="error"
        title={`${label} unavailable`}
        description={activeModelError ?? `${activeModelOption.name} data could not be loaded.`}
        action={
          <Button size="sm" onClick={retry}>
            Retry model data
          </Button>
        }
      />
    );
  }

  if (activeModelStatus === 'loading') {
    return (
      <StatePanel
        className={cx('capability-gate', className)}
        state="loading"
        title={`Loading ${activeModelOption.name} data…`}
        description={`Preparing ${label} from the active public model.`}
      />
    );
  }

  if (activeModelStatus === 'unavailable' || activeModelStatus === 'idle') {
    return (
      <StatePanel
        className={cx('capability-gate', className)}
        state="unavailable"
        title={`${label} unavailable`}
        description={`${activeModelOption.name} data is not available for this view. Try another enabled model or retry the snapshot.`}
        action={
          <Button variant="ghost" size="sm" onClick={retry}>
            Retry model data
          </Button>
        }
      />
    );
  }

  return <>{children}</>;
}
