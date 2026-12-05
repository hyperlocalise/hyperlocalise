import { useMemo, useRef } from "preact/hooks";

import { WorkflowSkeleton } from "./loading-skeleton";
import { postPluginMessage } from "./sandbox-request";
import { ConnectScreen } from "./screens/connect-screen";
import { LoadFeedback } from "./screens/notice";
import { ProjectScreen } from "./screens/project-screen";
import { UploadScreen } from "./screens/upload-screen";
import { WorkflowScreen } from "./screens/workflow-screen";
import { PluginStore } from "./store/plugin-store";
import { StoreContext } from "./store/store-context";
import { usePluginEffects } from "./store/use-plugin-effects";
import { usePluginUiResize } from "./use-plugin-ui-resize";

import "./ui.css";

/** Any change to these values can change the panel height, so Figma resizes the plugin. */
function layoutKey(store: PluginStore) {
  return [
    store.booted.value,
    store.connected.value,
    store.settings.value.projectId,
    store.pickingProject.value,
    store.workflowTab.value,
    store.signInUrl.value ?? "",
    store.uploadPreview.value ? "upload" : "workflow",
    store.workflowHydrating.value,
    store.busy.value ?? "",
    store.uploadPreviewLoading.value,
    store.projectsReloading.value,
    store.localesLoading.value,
    store.pagesLoading.value,
    store.toast.value?.message ?? "",
    store.statusMessage.value ?? "",
    store.errorMessage.value ?? "",
  ].join("|");
}

function Screens({ store }: { store: PluginStore }) {
  if (!store.booted.value) {
    return (
      <div className="body">
        <WorkflowSkeleton />
      </div>
    );
  }
  if (store.showConnectScreen.value) {
    return <ConnectScreen />;
  }
  if (store.showProjectScreen.value) {
    return <ProjectScreen />;
  }
  if (store.showUploadScreen.value) {
    return <UploadScreen />;
  }
  return store.showWorkflowScreen.value ? <WorkflowScreen /> : null;
}

export function App() {
  const store = useMemo(() => new PluginStore(), []);
  const shellRef = useRef<HTMLDivElement>(null);

  usePluginEffects(store);
  usePluginUiResize(shellRef, postPluginMessage, layoutKey(store));

  return (
    <StoreContext.Provider value={store}>
      <div
        className={`appShell${store.showUploadScreen.value ? " appShellFill" : ""}`}
        ref={shellRef}
      >
        <Screens store={store} />
        <LoadFeedback />
      </div>
    </StoreContext.Provider>
  );
}
