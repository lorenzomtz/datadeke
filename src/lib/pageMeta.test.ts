import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAGE,
  PAGE_CATALOG,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TAGLINE,
  SOCIAL_IMAGE,
  getPageMetadata,
  resolveMetadataPlaceholders,
} from './pageMeta';

describe('page catalog', () => {
  it('resolves every page title with the site convention', () => {
    for (const key of Object.keys(PAGE_CATALOG) as Array<keyof typeof PAGE_CATALOG>) {
      const metadata = getPageMetadata(key);
      expect(metadata.key).toBe(key);
      expect(metadata.name).toBe(PAGE_CATALOG[key].name);
      expect(metadata.title).toBe(`${PAGE_CATALOG[key].name} · ${SITE_NAME}`);
      expect(metadata.description).toBe(SITE_DESCRIPTION);
    }
  });

  it('defaults to Overview', () => {
    expect(DEFAULT_PAGE).toBe('overview');
    expect(getPageMetadata(DEFAULT_PAGE)).toMatchObject({
      name: 'Overview',
      title: 'Overview · DataDeke',
      description: SITE_DESCRIPTION,
    });
  });

  it('derives the social image alt from the site tagline', () => {
    expect(SOCIAL_IMAGE.alt).toBe(`${SITE_NAME} — ${SITE_TAGLINE}`);
  });
});

describe('resolveMetadataPlaceholders', () => {
  const template = [
    '<title>%DD_PAGE_TITLE%</title>',
    '<meta name="description" content="%DD_PAGE_DESCRIPTION%" />',
    '<meta name="application-name" content="%DD_SITE_NAME%" />',
    '<meta property="og:site_name" content="%DD_SITE_NAME%" />',
    '<meta property="og:url" content="%DD_SITE_URL%/" />',
    '<meta property="og:image" content="%DD_SOCIAL_IMAGE_URL%" />',
    '<meta property="og:image:width" content="%DD_SOCIAL_IMAGE_WIDTH%" />',
    '<meta property="og:image:height" content="%DD_SOCIAL_IMAGE_HEIGHT%" />',
    '<meta property="og:image:alt" content="%DD_SOCIAL_IMAGE_ALT%" />',
  ].join('\n');

  it('replaces all metadata placeholders and normalizes the site URL', () => {
    const result = resolveMetadataPlaceholders(template, 'overview', ' https://datadeke.example/// ');

    expect(result).toContain('<title>Overview · DataDeke</title>');
    expect(result).toContain(`content="${SITE_DESCRIPTION}"`);
    expect(result).toContain(`content="${SITE_NAME}"`);
    expect(result).toContain('content="https://datadeke.example/"');
    expect(result).toContain('content="https://datadeke.example/og-image.png"');
    expect(result).toContain(`content="${SOCIAL_IMAGE.width}"`);
    expect(result).toContain(`content="${SOCIAL_IMAGE.height}"`);
    expect(result).toContain(`content="${SITE_NAME} — ${SITE_TAGLINE}"`);
    expect(result).not.toMatch(/%DD_[A-Z0-9_]+%/);
  });

  it('throws on an unknown placeholder', () => {
    expect(() =>
      resolveMetadataPlaceholders('<title>%DD_PAGE_TITL%</title>', 'overview', 'https://datadeke.example'),
    ).toThrow(/Unknown document metadata placeholder: %DD_PAGE_TITL%/);
  });
});
