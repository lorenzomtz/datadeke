import { getPageMetadata, type PageKey } from './pageMeta';

function setMetaContent(doc: Document, selector: string, content: string): void {
  doc.querySelector<HTMLMetaElement>(selector)?.setAttribute('content', content);
}

/**
 * Apply the active page's metadata to the document head. Build-time metadata
 * owns site-wide, image, and URL tags; this adapter updates page-scoped text only.
 */
export function applyPageMetadata(page: PageKey, doc: Document = document): void {
  const metadata = getPageMetadata(page);

  doc.title = metadata.title;
  setMetaContent(doc, 'meta[name="description"]', metadata.description);
  setMetaContent(doc, 'meta[property="og:title"]', metadata.title);
  setMetaContent(doc, 'meta[property="og:description"]', metadata.description);
  setMetaContent(doc, 'meta[name="twitter:title"]', metadata.title);
  setMetaContent(doc, 'meta[name="twitter:description"]', metadata.description);
}
