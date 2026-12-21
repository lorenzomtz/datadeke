import { DEFAULT_PAGE, PAGE_CATALOG, type PageKey } from './pageMeta';

const PAGE_KEYS = Object.keys(PAGE_CATALOG) as PageKey[];

export interface HashRouteResolution {
  page: PageKey;
  canonicalHash: string;
  needsNormalization: boolean;
}

export function hashForPage(page: PageKey): string {
  return `#${PAGE_CATALOG[page].route}`;
}

export function resolveHashRoute(hash: string): HashRouteResolution {
  const rawHash = hash.trim();
  const path = `/${rawHash.replace(/^#/, '').replace(/^\/+/, '').replace(/\/+$/, '')}`;
  const page = PAGE_KEYS.find((key) => PAGE_CATALOG[key].route === path);
  const resolvedPage = page ?? DEFAULT_PAGE;
  const canonicalHash = hashForPage(resolvedPage);

  return {
    page: resolvedPage,
    canonicalHash,
    needsNormalization: rawHash !== canonicalHash,
  };
}
