export interface ScrollToSectionOptions {
  focus?: boolean;
}

/**
 * Scroll a section into view with reduced-motion support. Returns false when
 * the target is not present so callers rendering outside the host Page can
 * fall back to normal link navigation.
 */
export function scrollToSection(
  id: string,
  { focus = false }: ScrollToSectionOptions = {},
): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const target = document.getElementById(id);
  if (!target) {
    return false;
  }
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  target.scrollIntoView({
    behavior: prefersReducedMotion ? 'auto' : 'smooth',
    block: 'start',
  });
  if (focus) {
    if (!target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
    }
    target.focus({ preventScroll: true });
  }
  return true;
}
