import DerivedFormulaReference from '../components/DerivedFormulaReference';
import { Eyebrow, StatePanel } from '../components/ui';
import { useTeamContext } from '../context/TeamContext';
import { getPageMetadata } from '../lib/pageMeta';

export default function ModelHubPage() {
  const metadata = getPageMetadata('modelHub');
  const { activeModel } = useTeamContext();

  return (
    <section className="placeholder-page" aria-labelledby="page-title">
      <div className="container">
        <Eyebrow>Model Hub workspace</Eyebrow>
        <h1 id="page-title">{metadata.name}</h1>
        <p className="lead placeholder-lead">{metadata.description}</p>
        <StatePanel
          className="placeholder-state"
          state="empty"
          title="Provider controls in progress"
          description="Provider cards, setup guidance, the Capability matrix, active-model selection, and cross-model comparison arrive in their milestone. The formula and provenance reference below is live now."
        />
        <DerivedFormulaReference activeModel={activeModel} className="model-hub-reference" />
      </div>
    </section>
  );
}
