import { Banner, IconButton, IconClose16, Muted, Text } from "@create-figma-plugin/ui";

import { useStore } from "../store/store-context";
import { toastBannerVariant } from "../workflow-ui";

/** The one place a screen shows the latest outcome. Errors stay until dismissed. */
export function Notice() {
  const store = useStore();
  const toast = store.toast.value;
  if (!toast) {
    return null;
  }
  return (
    <div className="notice" role={toast.tone === "critical" ? "alert" : "status"}>
      <Banner variant={toastBannerVariant(toast.tone)} icon={null}>
        <span className="noticeBody">{toast.message}</span>
      </Banner>
      <div className="noticeDismiss">
        <IconButton aria-label="Dismiss" onClick={() => store.dismissToast()}>
          <IconClose16 />
        </IconButton>
      </div>
    </div>
  );
}

/** Background load failures (workspace, page job) that are not tied to a button press. */
export function LoadFeedback() {
  const store = useStore();
  const status = store.statusMessage.value;
  const error = store.errorMessage.value;
  if (!status && !error) {
    return null;
  }
  return (
    <div className="feedback" role={error ? "alert" : "status"}>
      {status ? (
        <Text>
          <Muted>{status}</Muted>
        </Text>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
