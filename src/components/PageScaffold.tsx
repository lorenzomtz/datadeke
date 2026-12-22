import type { ReactNode } from 'react';
import { Eyebrow } from './ui';
import { getPageMetadata, type PageKey } from '../lib/pageMeta';

interface PageScaffoldProps {
  page: PageKey;
  eyebrow: ReactNode;
  children: ReactNode;
}

export default function PageScaffold({ page, eyebrow, children }: PageScaffoldProps) {
  const metadata = getPageMetadata(page);

  return (
    <section className="placeholder-page" aria-labelledby="page-title">
      <div className="container">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 id="page-title">{metadata.name}</h1>
        <p className="lead placeholder-lead">{metadata.description}</p>
        {children}
      </div>
    </section>
  );
}
