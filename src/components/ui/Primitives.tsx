import { useEffect, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type DetailsHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react';
import type { ProviderId } from '../../content/providers';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'ghost' | 'danger';
export type ControlSize = 'sm' | 'md';

function buttonClasses(variant: ButtonVariant, size: ControlSize, className?: string): string {
  return cx('button', `button--${variant}`, size === 'sm' && 'button--sm', className);
}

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
    <button type={type} className={buttonClasses(variant, size, className)} {...rest}>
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
    <a className={buttonClasses(variant, size, className)} {...rest}>
      {children}
    </a>
  );
}

export type RowLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className'> & {
  className?: string;
};

export function RowLink({ className, ...rest }: RowLinkProps) {
  return <a className={cx('dd-row-link', className)} {...rest} />;
}

export type DisclosureVariant = 'default' | 'plain';

export interface DisclosureProps extends Omit<DetailsHTMLAttributes<HTMLDetailsElement>, 'children'> {
  summary: ReactNode;
  variant?: DisclosureVariant;
  children: ReactNode;
}

export function Disclosure({
  summary,
  variant = 'default',
  className,
  children,
  ...rest
}: DisclosureProps) {
  return (
    <details
      className={cx(
        'dd-disclosure',
        variant === 'plain' && 'dd-disclosure--plain',
        className,
      )}
      {...rest}
    >
      <summary className="dd-disclosure__summary">{summary}</summary>
      <div className="dd-disclosure__body">{children}</div>
    </details>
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
  as?: 'p' | 'h2' | 'h3' | 'span';
}

export function Eyebrow({ children, className, dot = true, as: Tag = 'p' }: EyebrowProps) {
  return (
    <Tag className={cx('eyebrow', className)}>
      {dot && <span className="eyebrow-dot" aria-hidden="true" />}
      {children}
    </Tag>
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
  | `provider-${ProviderId}`;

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

function useImageFallback(src?: string): { failed: boolean; markFailed: () => void } {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return { failed, markFailed: () => setFailed(true) };
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return `${first}${last}`.toUpperCase() || '?';
}

interface ImageFallbackProps {
  src?: string;
  alt: string;
  className: string;
  imageClassName: string;
  fallbackClassName: string;
  fallback: ReactNode;
  decorative?: boolean;
}

function ImageFallback({
  src,
  alt,
  className,
  imageClassName,
  fallbackClassName,
  fallback,
  decorative = false,
}: ImageFallbackProps) {
  const { failed, markFailed } = useImageFallback(src);

  if (src && !failed) {
    return (
      <img
        className={cx(className, imageClassName)}
        src={src}
        alt={decorative ? '' : alt}
        aria-hidden={decorative ? 'true' : undefined}
        onError={markFailed}
      />
    );
  }

  return (
    <span
      className={cx(className, fallbackClassName)}
      role="img"
      aria-label={alt}
      aria-hidden={decorative ? 'true' : undefined}
    >
      {fallback}
    </span>
  );
}

export interface AvatarProps {
  name: string;
  src?: string;
  size?: AvatarSize;
  className?: string;
}

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  return (
    <ImageFallback
      src={src}
      alt={name}
      className={cx('dd-avatar', `dd-avatar--${size}`, className)}
      imageClassName="dd-avatar__image"
      fallbackClassName="dd-avatar--fallback"
      fallback={initialsFor(name)}
    />
  );
}

export interface TeamLogoProps {
  abbr: string;
  name: string;
  src?: string;
  size?: AvatarSize;
  className?: string;
  decorative?: boolean;
}

export function TeamLogo({
  abbr,
  name,
  src,
  size = 'md',
  className,
  decorative = false,
}: TeamLogoProps) {
  return (
    <ImageFallback
      src={src}
      alt={`${name} logo`}
      className={cx('dd-team-logo', `dd-team-logo--${size}`, className)}
      imageClassName="dd-team-logo__image"
      fallbackClassName="dd-team-logo--fallback"
      fallback={abbr.toUpperCase()}
      decorative={decorative}
    />
  );
}
