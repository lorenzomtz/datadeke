import DerivedFormulaReference from '../components/DerivedFormulaReference';
import PageScaffold from '../components/PageScaffold';
import { StatePanel } from '../components/ui';
import { useTeamContext } from '../context/TeamContext';

export default function ModelHubPage() {
  const { activeModel } = useTeamContext();

  return (
    <PageScaffold page="modelHub" eyebrow="Model Hub workspace">
      <StatePanel
        className="placeholder-state"
        state="empty"
        title="Provider controls in progress"
        description="Provider cards, setup guidance, the Capability matrix, active-model selection, and cross-model comparison arrive in their milestone. The formula and provenance reference below is live now."
      />
      <DerivedFormulaReference activeModel={activeModel} className="model-hub-reference" />
    </PageScaffold>
  );
}
