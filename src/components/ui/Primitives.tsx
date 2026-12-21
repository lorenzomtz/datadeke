import { useEffect, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'ghost' | 'danger';
export type ControlSize = 'sm' | 'md';

type ButtonBaseProps = {
  variant?: ButtonVariant;
  size?: ControlSize;
  className?: string;
  children?: ReactNode;
};

export type ButtonProps = ButtonBaseProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'>;

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx('button', `button--${variant}`, size === 'sm' && 'button--sm', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export type ButtonLinkProps = ButtonBaseProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className' | 'children'>;

export function ButtonLink({
  variant = 'ghost',
  size = 'md',
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <a className={cx('button', `button--${variant}`, size === 'sm' && 'button--sm', className)} {...rest}>
      {children}
    </a>
  );
}

type CardElement = 'div' | 'article' | 'section' | 'li';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: CardElement;
  tone?: 'default' | 'subtle';
}

export function Card({ as: Tag = 'div', tone = 'default', className, ...rest }: CardProps) {
  return <Tag className={cx('dd-card', `dd-card--${tone}`, className)} {...rest} />;
}

export interface EyebrowProps {
  children: ReactNode;
  className?: string;
  dot?: boolean;
}

export function Eyebrow({ children, className, dot = true }: EyebrowProps) {
  return (
    <p className={cx('eyebrow', className)}>
      {dot && <span className="eyebrow-dot" aria-hidden="true" />}
      {children}
    </p>
  );
}

export interface SectionHeaderProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  titleId?: string;
  actions?: ReactNode;
  className?: string;
}

export function SectionHeader({
  eyebrow,
  title,
  description,
  titleId,
  actions,
  className,
}: SectionHeaderProps) {
  return (
    <div className={cx('section-head', 'dd-section-header', className)}>
      {eyebrow !== undefined && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 id={titleId}>{title}</h2>
      {description !== undefined && <p className="section-lede">{description}</p>}
      {actions !== undefined && <div className="dd-section-header__actions">{actions}</div>}
    </div>
  );
}

export type ChipTone = 'neutral' | 'accent' | 'muted';

export interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  dot?: boolean;
  tone?: ChipTone;
}

export function Chip({ dot = false, tone = 'neutral', className, children, ...rest }: ChipProps) {
  return (
    <span className={cx('dd-chip', `dd-chip--${tone}`, className)} {...rest}>
      {dot && <span className="dd-chip__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

export type BadgeTone =
  | 'neutral'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'unavailable'
  | 'provider-moneypuck'
  | 'provider-naturalstattrick'
  | 'provider-onice'
  | 'provider-pucknightly';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'neutral', className, children, ...rest }: BadgeProps) {
  return (
    <span className={cx('dd-badge', `dd-badge--${tone}`, className)} {...rest}>
      {children}
    </span>
  );
}

export interface PillProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

export function Pill({ selected = false, className, type = 'button', ...rest }: PillProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cx('dd-pill', selected && 'is-selected', className)}
      {...rest}
    />
  );
}

export type AvatarSize = 'sm' | 'md' | 'lg';

function useImageFallback(src?: string): [boolean, () => void] {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return [failed, () => setFailed(true)];
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return `${first}${last}`.toUpperCase() || '?';
}

export interface AvatarProps {
  name: string;
  src?: string;
  size?: AvatarSize;
  className?: string;
}

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  const [failed, fail] = useImageFallback(src);
  const classes = cx('dd-avatar', `dd-avatar--${size}`, className);

  if (src && !failed) {
    return <img className={cx(classes, 'dd-avatar__image')} src={src} alt={name} onError={fail} />;
  }

  return (
    <span className={cx(classes, 'dd-avatar--fallback')} role="img" aria-label={name}>
      {initialsFor(name)}
    </span>
  );
}

export interface TeamLogoProps {
  abbr: string;
  name: string;
  src?: string;
  size?: AvatarSize;
  className?: string;
}

export function TeamLogo({ abbr, name, src, size = 'md', className }: TeamLogoProps) {
  const [failed, fail] = useImageFallback(src);
  const classes = cx('dd-team-logo', `dd-team-logo--${size}`, className);

  if (src && !failed) {
    return <img className={cx(classes, 'dd-team-logo__image')} src={src} alt={`${name} logo`} onError={fail} />;
  }

  return (
    <span className={cx(classes, 'dd-team-logo--fallback')} role="img" aria-label={`${name} logo`}>
      {abbr.toUpperCase()}
    </span>
  );
}
