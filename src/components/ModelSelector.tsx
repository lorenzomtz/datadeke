import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { useTeamContext } from '../context/TeamContext';
import type { ModelOption } from '../lib/modelSelection';
import {
  Button,
  InlineAlert,
  ModelOptionDetails,
  StatePanel,
} from './ui';
import { cx } from './ui/cx';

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
  const loading = activeModelStatus === 'loading' || leagueStatus === 'loading';
  const triggerText =
    activeName ??
    (leagueStatus === 'loading'
      ? 'Loading models…'
      : leagueStatus === 'error'
        ? 'Models unavailable'
        : 'Not selected');
  const triggerLabel = [
    'Model',
    triggerText,
    activeModelOption?.modelVersion,
    loading ? 'Loading' : null,
  ]
    .filter(Boolean)
    .join(' ');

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

  useEffect(() => {
    if (!open) {
      return;
    }
    const menu = menuRef.current;
    if (!menu) {
      return;
    }
    const target =
      menu.querySelector<HTMLButtonElement>('[aria-checked="true"]') ??
      menu.querySelector<HTMLButtonElement>('[role="menuitemradio"]');
    target?.focus();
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

  const menuOptions = () => [
    ...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []),
  ];

  const focusOption = (index: number) => {
    const options = menuOptions();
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
    const options = menuOptions();
    if (options.length === 0) {
      return;
    }
    const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusOption(currentIndex < 0 ? 0 : currentIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusOption(currentIndex < 0 ? options.length - 1 : currentIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusOption(options.length - 1);
    }
  };

  const handleSelect = (option: ModelOption) => {
    if (!option.selectable) {
      return;
    }
    if (selectModel(option.providerId)) {
      closeAndFocus();
    }
  };

  const hasSelectedOption = modelOptions.some(
    (option) => option.providerId === selectedProviderId,
  );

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
        className="dd-menu-trigger model-selector__trigger"
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-busy={loading ? true : undefined}
        disabled={leagueStatus === 'loading'}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="model-selector__label">Model</span>{' '}
        <span className="model-selector__value">{triggerText}</span>
        {activeModelOption && (
          <>
            {' '}
            <span className="model-selector__version">{activeModelOption.modelVersion}</span>
          </>
        )}
        {loading && (
          <>
            {' '}
            <span className="model-selector__loading" aria-hidden="true">
              Loading
            </span>
          </>
        )}{' '}
        <span className="model-selector__chevron" aria-hidden="true">
          ▾
        </span>
      </button>

      {(activeModelError || (leagueStatus === 'error' && leagueError)) && (
        <InlineAlert
          className="model-selector__error"
          action={
            <Button variant="ghost" size="sm" onClick={retry}>
              Retry model data
            </Button>
          }
        >
          {activeModelError ?? leagueError}
        </InlineAlert>
      )}

      {open && (
        <div className="model-selector__panel" id={menuId}>
          {leagueStatus !== 'ready' || modelOptions.length === 0 ? (
            <p className="model-selector__empty-note">
              Public model metadata is unavailable until the league snapshot loads.
            </p>
          ) : (
            <>
              <div
                ref={menuRef}
                className="model-selector__menu"
                role="menu"
                aria-label="Select active model"
                onKeyDown={handleMenuKeyDown}
              >
                {modelOptions.map((option, index) => {
                  const selected = option.providerId === selectedProviderId;
                  const isTabStop = selected || (!hasSelectedOption && index === 0);
                  return (
                    <button
                      key={option.providerId}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      aria-disabled={!option.selectable}
                      tabIndex={isTabStop ? 0 : -1}
                      className={cx(
                        'dd-option',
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
            </>
          )}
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
        <InlineAlert
          className="model-selection-list__error"
          action={
            <Button variant="ghost" size="sm" onClick={retry}>
              Retry model data
            </Button>
          }
        >
          {activeModelError ?? 'The active model snapshot could not be loaded.'}
        </InlineAlert>
      )}
      <fieldset className="model-selection-list__fieldset">
        <legend className="sr-only">Active model</legend>
        <div className="model-selection-list__options">
          {modelOptions.map((option) => {
            const selected = option.providerId === selectedProviderId;
            const inputId = `${radioName}-${option.providerId}`;
            return (
              <label
                key={option.providerId}
                htmlFor={inputId}
                className={cx(
                  'dd-option',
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
                <span className="dd-option__body">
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
