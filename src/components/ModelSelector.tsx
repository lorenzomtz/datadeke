import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { useTeamContext } from '../context/TeamContext';
import { CAPABILITY_KEYS, CAPABILITY_LABELS } from '../lib/modelRegistry';
import {
  formatAccessTier,
  formatModelSyncDate,
  type ModelOption,
} from '../lib/modelSelection';
import { Badge, Button, StatePanel, type BadgeTone } from './ui';
import { cx } from './ui/cx';

const STATUS_LABELS: Record<ModelOption['status'], string> = {
  enabled: 'Enabled',
  configured: 'Configured',
  unconfigured: 'Unconfigured',
  disabled: 'Disabled',
  unavailable: 'Unavailable',
};

const STATUS_TONES: Record<ModelOption['status'], BadgeTone> = {
  enabled: 'success',
  configured: 'success',
  unconfigured: 'warning',
  disabled: 'neutral',
  unavailable: 'unavailable',
};

export function ModelOptionDetails({
  option,
  active,
}: {
  option: ModelOption;
  active: boolean;
}) {
  return (
    <>
      <span className="model-option__head">
        <Badge tone={`provider-${option.providerId}`}>{option.name}</Badge>
        <Badge tone={STATUS_TONES[option.status]}>{STATUS_LABELS[option.status]}</Badge>
        {option.isDefault && <Badge tone="info">Default</Badge>}
        {active && (
          <span className="model-option__selected" aria-hidden="true">
            Selected
          </span>
        )}
      </span>
      <span className="model-option__meta">
        <span>model {option.modelVersion}</span>
        <span aria-hidden="true">·</span>
        <span>{formatAccessTier(option.accessTier)}</span>
        <span aria-hidden="true">·</span>
        <span>synced {formatModelSyncDate(option.syncedAt)}</span>
      </span>
      <span className="model-option__capabilities" aria-label={`${option.name} capabilities`}>
        {CAPABILITY_KEYS.map((key) => (
          <Badge key={key} tone={option.capabilities[key] ? 'neutral' : 'unavailable'}>
            {CAPABILITY_LABELS[key]}
          </Badge>
        ))}
      </span>
      {option.reason && <span className="model-option__reason">{option.reason}</span>}
    </>
  );
}

export default function ModelSelector() {
  const {
    leagueStatus,
    leagueError,
    activeModel,
    activeModelId,
    activeModelOption,
    activeModelStatus,
    activeModelError,
    modelOptions,
    selectModel,
    retry,
  } = useTeamContext();
  const menuId = `${useId().replace(/:/g, '')}-model-menu`;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const activeName =
    activeModel?.name ??
    activeModelOption?.name ??
    (activeModelId
      ? modelOptions.find((option) => option.providerId === activeModelId)?.name ?? null
      : null);
  const selectedProviderId = activeModelOption?.providerId ?? activeModelId;
  const loading = activeModelStatus === 'loading';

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
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  const closeAndFocus = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      closeAndFocus();
    }
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    const menu = menuRef.current;
    if (!menu) {
      return;
    }
    const target =
      menu.querySelector<HTMLButtonElement>('[aria-checked="true"]:not(:disabled)') ??
      menu.querySelector<HTMLButtonElement>('[role="menuitemradio"]:not(:disabled)');
    target?.focus();
  }, [open]);

  const focusOption = (index: number) => {
    const options = [
      ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitemradio"]:not(:disabled)',
      ) ?? []),
    ];
    if (options.length === 0) {
      return;
    }
    const wrapped = ((index % options.length) + options.length) % options.length;
    options[wrapped]?.focus();
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAndFocus();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const options = [
        ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(
          '[role="menuitemradio"]:not(:disabled)',
        ) ?? []),
      ];
      const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement);
      if (options.length > 0) {
        focusOption(currentIndex < 0 ? 0 : currentIndex + (event.key === 'ArrowDown' ? 1 : -1));
      }
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const options = [
        ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(
          '[role="menuitemradio"]:not(:disabled)',
        ) ?? []),
      ];
      if (options.length > 0) {
        focusOption(event.key === 'Home' ? 0 : options.length - 1);
      }
    }
  };

  const handleSelect = (option: ModelOption) => {
    if (selectModel(option.providerId)) {
      closeAndFocus();
    }
  };

  return (
    <div
      className="model-selector"
      data-slot="model-selector"
      ref={rootRef}
      onBlur={(event) => {
        if (!open) {
          return;
        }
        const next = event.relatedTarget;
        if (!(next instanceof Node && event.currentTarget.contains(next))) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="model-selector__trigger"
        aria-label={activeName ? `Model: ${activeName}` : 'Model: Not selected'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-busy={loading ? true : undefined}
        disabled={leagueStatus === 'loading'}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="model-selector__label">Model</span>
        <span className="model-selector__value">
          {activeName ??
            (leagueStatus === 'loading'
              ? 'Loading models…'
              : leagueStatus === 'error'
                ? 'Models unavailable'
                : 'Not selected')}
        </span>
        {activeModelOption && (
          <span className="model-selector__version">{activeModelOption.modelVersion}</span>
        )}
        {loading && (
          <span className="model-selector__loading" aria-hidden="true">
            Loading
          </span>
        )}
        <span className="model-selector__chevron" aria-hidden="true">
          ▾
        </span>
      </button>

      {(activeModelError || (leagueStatus === 'error' && leagueError)) && (
        <div className="model-selector__error" role="alert">
          <span>{activeModelError ?? leagueError}</span>
          <Button variant="ghost" size="sm" onClick={retry}>
            Retry model data
          </Button>
        </div>
      )}

      {open && (
        <div className="model-selector__panel" id={menuId}>
          <div
            ref={menuRef}
            className="model-selector__menu"
            role="menu"
            aria-label="Select active model"
            onKeyDown={handleMenuKeyDown}
          >
            {modelOptions.map((option) => {
              const selected = option.providerId === selectedProviderId;
              const firstSelectable = modelOptions.find((entry) => entry.selectable);
              const hasSelectableSelected = modelOptions.some(
                (entry) => entry.providerId === selectedProviderId && entry.selectable,
              );
              const isTabStop =
                selected ||
                (!hasSelectableSelected && option.providerId === firstSelectable?.providerId);
              return (
                <button
                  key={option.providerId}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  aria-label={`${option.name}${selected ? ', selected' : ''}`}
                  tabIndex={isTabStop ? 0 : -1}
                  disabled={!option.selectable}
                  className={cx(
                    'model-option',
                    selected && 'is-selected',
                    !option.selectable && 'is-disabled',
                  )}
                  onClick={() => handleSelect(option)}
                >
                  <ModelOptionDetails option={option} active={selected} />
                </button>
              );
            })}
          </div>
          <div className="model-selector__footer">
            <a href="#/models" onClick={() => setOpen(false)}>
              Model Hub · setup and capability matrix
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

export function ModelSelectionList({ className }: { className?: string }) {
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
  const radioName = `active-model-${useId().replace(/:/g, '')}`;
  const selectedProviderId = activeModelOption?.providerId ?? activeModelId;

  if (leagueStatus === 'loading') {
    return (
      <StatePanel
        className={cx('model-selection-list', className)}
        state="loading"
        title="Loading public models"
        description="Reading enabled providers from the league snapshot."
      />
    );
  }

  if (leagueStatus === 'error') {
    return (
      <StatePanel
        className={cx('model-selection-list', className)}
        state="error"
        title="Public models unavailable"
        description={leagueError ?? 'The league snapshot could not be loaded.'}
        action={
          <Button size="sm" onClick={retry}>
            Retry model data
          </Button>
        }
      />
    );
  }

  return (
    <div className={cx('model-selection-list', className)}>
      {activeModelStatus === 'error' && (
        <div className="model-selection-list__error" role="alert">
          <p>{activeModelError ?? 'The active model snapshot could not be loaded.'}</p>
          <Button variant="ghost" size="sm" onClick={retry}>
            Retry model data
          </Button>
        </div>
      )}
      <fieldset className="model-selection-list__fieldset">
        <legend className="dd-field-label">Active model</legend>
        <div className="model-selection-list__options">
          {modelOptions.map((option) => {
            const selected = option.providerId === selectedProviderId;
            const inputId = `${radioName}-${option.providerId}`;
            return (
              <label
                key={option.providerId}
                htmlFor={inputId}
                className={cx(
                  'model-option',
                  'model-option--radio',
                  selected && 'is-selected',
                  !option.selectable && 'is-disabled',
                )}
              >
                <input
                  id={inputId}
                  type="radio"
                  name={radioName}
                  value={option.providerId}
                  checked={selected}
                  disabled={!option.selectable}
                  className="sr-only"
                  onChange={(_event: ChangeEvent<HTMLInputElement>) => {
                    selectModel(option.providerId);
                  }}
                />
                <span className="model-option__body">
                  <ModelOptionDetails option={option} active={selected} />
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
