import { Bold, Container, SegmentedControl, Text, VerticalSpace } from "@create-figma-plugin/ui";

import { DesignContextPanel } from "../design-panel/design-context-panel";
import { WorkflowSkeleton } from "../loading-skeleton";
import { DEFAULT_API_URL } from "../settings";
import type { WorkflowTab } from "../store/plugin-store";
import { useStore } from "../store/store-context";
import { AccountActions } from "./account-actions";
import { LanguageField } from "./language-field";
import { TranslateTab } from "./translate-tab";
import { VariablesTab } from "./variables-tab";
import { WorkflowFooter } from "./workflow-footer";

const TAB_OPTIONS = [
  { value: "translate", children: "Translations" },
  { value: "design", children: "Strings from code" },
  { value: "variables", children: "Variables" },
];

function DesignTab() {
  const store = useStore();
  const project = store.selectedProject.value;
  const auth = store.auth.value;
  const file = store.file.value;
  if (!project || !auth || !file) {
    return null;
  }
  return (
    <>
      <LanguageField />
      <DesignContextPanel
        appUrl={store.settings.value.appUrl}
        apiUrl={DEFAULT_API_URL}
        organizationSlug={store.settings.value.organizationSlug || null}
        auth={auth}
        project={project}
        pageId={file.pageId}
        fileName={file.fileName}
        locale={store.settings.value.selectedLocale}
        disabled={store.busy.value != null}
        run={(work) => store.runAction("design", work)}
        showToast={(message, tone) => store.showToast(message, tone)}
        openExternal={(url) => store.openExternal(url)}
      />
    </>
  );
}

export function WorkflowScreen() {
  const store = useStore();
  const tab = store.workflowTab.value;

  return (
    <>
      <div className="body" key="workflow-main">
        {store.workflowHydrating.value ? (
          <WorkflowSkeleton />
        ) : (
          <Container space="small">
            <div className="screenHeader">
              <Text>
                <Bold>{store.selectedProject.value?.name ?? "Project"}</Bold>
              </Text>
              <AccountActions />
            </div>
            <VerticalSpace space="small" />
            <SegmentedControl
              value={tab}
              disabled={store.busy.value != null}
              options={TAB_OPTIONS}
              onValueChange={(value: string) => (store.workflowTab.value = value as WorkflowTab)}
            />
            <VerticalSpace space="medium" />
            {tab === "translate" ? (
              <TranslateTab />
            ) : tab === "variables" ? (
              <VariablesTab />
            ) : (
              <DesignTab />
            )}
            <VerticalSpace space="small" />
          </Container>
        )}
      </div>
      <WorkflowFooter />
    </>
  );
}
