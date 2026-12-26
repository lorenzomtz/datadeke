import type { ReactNode } from 'react';
import { getPageMetadata, type PageKey } from '../lib/pageMeta';

interface PageScaffoldProps {
  page: PageKey;
  description?: ReactNode;
  children: ReactNode;
}

export default function PageScaffold({ page, description, children }: PageScaffoldProps) {
  const metadata = getPageMetadata(page);

  return (
    <section className="page-scaffold" aria-labelledby="page-title">
      <div className="container">
        <header className="page-scaffold__header">
          <h1 id="page-title">{metadata.name}</h1>
          {description !== undefined && (
            <p className="page-scaffold__description">{description}</p>
          )}
        </header>
        {children}
      </div>
    </section>
  );
}
