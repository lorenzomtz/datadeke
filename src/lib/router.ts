import { DEFAULT_PAGE, PAGE_CATALOG, PAGE_KEYS, type PageKey } from './pageMeta';

export interface HashRouteResolution {
  page: PageKey;
  canonicalHash: string;
  needsNormalization: boolean;
}

export function hashForPage(page: PageKey): string {
  return PAGE_CATALOG[page].route;
}

export function resolveHashRoute(hash: string): HashRouteResolution {
  const rawHash = hash.trim();
  const path = rawHash.replace(/^#/, '').replace(/^\/+/, '').replace(/\/+$/, '');
  const normalizedHash = `#/${path}`;
  const page = PAGE_KEYS.find((key) => PAGE_CATALOG[key].route === normalizedHash);
  const resolvedPage = page ?? DEFAULT_PAGE;
  const canonicalHash = hashForPage(resolvedPage);

  return {
    page: resolvedPage,
    canonicalHash,
    needsNormalization: rawHash !== canonicalHash,
  };
}
