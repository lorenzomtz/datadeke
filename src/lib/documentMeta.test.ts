import { beforeEach, describe, expect, it } from 'vitest';
import { applyPageMetadata } from './documentMeta';
import { SITE_DESCRIPTION } from './pageMeta';

function metaContent(selector: string): string | null {
  return document.querySelector(selector)?.getAttribute('content') ?? null;
}

describe('applyPageMetadata', () => {
  beforeEach(() => {
    document.head.innerHTML = `
      <title>Stale title</title>
      <meta name="description" content="stale" />
      <meta name="application-name" content="DataDeke" />
      <meta property="og:site_name" content="DataDeke" />
      <meta property="og:title" content="stale" />
      <meta property="og:description" content="stale" />
      <meta property="og:url" content="https://datadeke.example/" />
      <meta property="og:image" content="https://datadeke.example/og-image.png" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content="stale" />
      <meta name="twitter:description" content="stale" />
      <meta name="twitter:image" content="https://datadeke.example/og-image.png" />
    `;
  });

  it('updates page-scoped metadata for the active page', () => {
    applyPageMetadata('shotLab', document);

    expect(document.title).toBe('Shot Lab · DataDeke');
    expect(metaContent('meta[name="description"]')).toBe(SITE_DESCRIPTION);
    expect(metaContent('meta[property="og:title"]')).toBe('Shot Lab · DataDeke');
    expect(metaContent('meta[property="og:description"]')).toBe(SITE_DESCRIPTION);
    expect(metaContent('meta[name="twitter:title"]')).toBe('Shot Lab · DataDeke');
    expect(metaContent('meta[name="twitter:description"]')).toBe(SITE_DESCRIPTION);
  });

  it('leaves site-wide, image, and URL metadata untouched', () => {
    applyPageMetadata('overview', document);

    expect(metaContent('meta[name="application-name"]')).toBe('DataDeke');
    expect(metaContent('meta[property="og:site_name"]')).toBe('DataDeke');
    expect(metaContent('meta[property="og:url"]')).toBe('https://datadeke.example/');
    expect(metaContent('meta[property="og:image"]')).toBe('https://datadeke.example/og-image.png');
    expect(metaContent('meta[name="twitter:card"]')).toBe('summary_large_image');
    expect(metaContent('meta[name="twitter:image"]')).toBe('https://datadeke.example/og-image.png');
  });
});
