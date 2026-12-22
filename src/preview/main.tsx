import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/entry';
import DesignSystemPreview from './DesignSystemPreview';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DesignSystemPreview />
  </StrictMode>,
);
