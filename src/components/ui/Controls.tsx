import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cx } from './cx';

function useFieldId(id?: string): string {
  const generatedId = useId().replace(/:/g, '');
  return id ?? generatedId;
}

interface FieldShellProps {
  label: string;
  htmlFor: string;
  hint?: string;
  hintId?: string;
  className?: string;
  children: ReactNode;
}

function FieldShell({ label, htmlFor, hint, hintId, className, children }: FieldShellProps) {
  return (
    <div className={cx('dd-field', className)}>
      <label className="dd-field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && (
        <p className="dd-field-hint" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  );
}

export interface SegmentedOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps {
  label: string;
  name: string;
  options: readonly SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export function SegmentedControl({
  label,
  name,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps) {
  return (
    <fieldset className={cx('dd-segmented', className)}>
      <legend className="dd-field-label">{label}</legend>
      <div className="dd-segmented__track">
        {options.map((option) => {
          const isSelected = option.value === value;

          return (
            <label
              key={option.value}
              className={cx(
                'dd-segmented__option',
                isSelected && 'is-selected',
                option.disabled && 'is-disabled',
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={isSelected}
                disabled={option.disabled}
                className="sr-only"
                onChange={() => onChange(option.value)}
              />
              <span>{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'children'> {
  label: string;
  hint?: string;
  id?: string;
  options: readonly SelectOption[];
  className?: string;
}

export function SelectField({ label, hint, id, options, className, ...rest }: SelectFieldProps) {
  const fieldId = useFieldId(id);
  const hintId = hint ? `${fieldId}-hint` : undefined;

  return (
    <FieldShell label={label} htmlFor={fieldId} hint={hint} hintId={hintId} className={className}>
      <select id={fieldId} className="dd-select" aria-describedby={hintId} {...rest}>
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> {
  label: string;
  id?: string;
  className?: string;
}

export function SearchField({ label, id, className, ...rest }: SearchFieldProps) {
  const fieldId = useFieldId(id);

  return (
    <FieldShell label={label} htmlFor={fieldId} className={cx('dd-search-field', className)}>
      <input id={fieldId} type="search" className="dd-search" {...rest} />
    </FieldShell>
  );
}
