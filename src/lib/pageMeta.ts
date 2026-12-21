/**
 * Site metadata and page catalog.
 *
 * Site facts, page definitions, and build-time placeholder resolution live here
 * so the document head and runtime pages share one source of truth.
 */
export const SITE_NAME = 'DataDeke';
export const SITE_TAGLINE = 'Hockey Visualizations';
export const REPO_URL = 'https://github.com/lorenzomtz/datadeke';
export const ROADMAP_URL = `${REPO_URL}/issues`;
export const SITE_DESCRIPTION =
  'DataDeke is an independent hockey analytics workspace for exploring public expected-goals models across all 32 NHL teams.';

export const SOCIAL_IMAGE = {
  path: '/og-image.png',
  width: 1200,
  height: 630,
  alt: `${SITE_NAME} — ${SITE_TAGLINE}`,
} as const;

export interface PageDefinition {
  name: string;
  route: string;
  description?: string;
}

export const PAGE_CATALOG = {
  overview: { name: 'Overview', route: '#/overview' },
  shotLab: { name: 'Shot Lab', route: '#/shot-lab' },
  players: { name: 'Players', route: '#/players' },
  standings: { name: 'Standings', route: '#/standings' },
  modelHub: { name: 'Model Hub', route: '#/models' },
} as const satisfies Record<string, PageDefinition>;

export type PageKey = keyof typeof PAGE_CATALOG;

export const PAGE_KEYS = Object.keys(PAGE_CATALOG) as PageKey[];

export const DEFAULT_PAGE: PageKey = 'overview';

export interface PageMetadata {
  key: PageKey;
  name: string;
  title: string;
  description: string;
}

/** Return the resolved document metadata for a page: `{Page} · DataDeke`, with a description fallback. */
export function getPageMetadata(page: PageKey): PageMetadata {
  const definition: PageDefinition = PAGE_CATALOG[page];

  return {
    key: page,
    name: definition.name,
    title: `${definition.name} · ${SITE_NAME}`,
    description: definition.description ?? SITE_DESCRIPTION,
  };
}

/**
 * Resolve `%DD_*%` document metadata placeholders for one page and site origin.
 * Used by the Vite HTML transform so index.html and runtime pages share the same values.
 */
export function resolveMetadataPlaceholders(html: string, page: PageKey, siteUrl: string): string {
  const metadata = getPageMetadata(page);
  const baseUrl = siteUrl.trim().replace(/\/+$/, '');
  const placeholders: Record<string, string> = {
    SITE_NAME,
    SITE_URL: baseUrl,
    PAGE_TITLE: metadata.title,
    PAGE_DESCRIPTION: metadata.description,
    SOCIAL_IMAGE_URL: `${baseUrl}${SOCIAL_IMAGE.path}`,
    SOCIAL_IMAGE_WIDTH: String(SOCIAL_IMAGE.width),
    SOCIAL_IMAGE_HEIGHT: String(SOCIAL_IMAGE.height),
    SOCIAL_IMAGE_ALT: SOCIAL_IMAGE.alt,
  };

  return html.replace(/%DD_([A-Z0-9_]+)%/g, (match, name: string) => {
    const value = placeholders[name];
    if (value === undefined) {
      throw new Error(`Unknown document metadata placeholder: ${match}`);
    }
    return value;
  });
}
