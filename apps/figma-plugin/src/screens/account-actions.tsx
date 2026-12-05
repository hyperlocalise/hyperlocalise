import { disconnect } from "../store/connect-actions";
import { useStore } from "../store/store-context";
import { TextButton } from "../text-button";

export function AccountActions() {
  const store = useStore();
  const busy = store.busy.value != null;
  const hasProject = Boolean(store.settings.value.projectId);
  const picking = store.pickingProject.value;
  return (
    <div className="inlineActions">
      {hasProject && !picking ? (
        <TextButton disabled={busy} onClick={() => (store.pickingProject.value = true)}>
          Change project
        </TextButton>
      ) : null}
      {hasProject && picking ? (
        <TextButton disabled={busy} onClick={() => (store.pickingProject.value = false)}>
          Cancel
        </TextButton>
      ) : null}
      <TextButton disabled={busy} onClick={() => disconnect(store)}>
        Disconnect
      </TextButton>
    </div>
  );
}
