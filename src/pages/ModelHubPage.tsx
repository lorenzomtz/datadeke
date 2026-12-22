import DerivedFormulaReference from '../components/DerivedFormulaReference';
import { ModelSelectionList } from '../components/ModelSelector';
import PageScaffold from '../components/PageScaffold';
import { SectionHeader, StatePanel } from '../components/ui';
import { useTeamContext } from '../context/TeamContext';

export default function ModelHubPage() {
  const { activeModel } = useTeamContext();

  return (
    <PageScaffold page="modelHub" eyebrow="Model Hub workspace">
      <section className="model-hub-selection" aria-labelledby="model-hub-active-title">
        <SectionHeader
          eyebrow="Active model"
          title="Choose one public model at a time"
          titleId="model-hub-active-title"
          description="Every xG-driven view reads from exactly one enabled public provider. Switching refreshes dependent views and never blends providers."
        />
        <ModelSelectionList />
      </section>

      <StatePanel
        className="placeholder-state"
        state="empty"
        title="Provider cards and comparison in progress"
        description="Provider cards, setup guidance, the Capability matrix, and cross-model comparison arrive in their milestone. Active-model selection and the formula and provenance reference below are live now."
      />
      <DerivedFormulaReference activeModel={activeModel} className="model-hub-reference" />
    </PageScaffold>
  );
}
