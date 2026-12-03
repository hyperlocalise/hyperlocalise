import { Columns, Muted, Text } from "@create-figma-plugin/ui";

import { FieldSkeleton } from "../loading-skeleton";
import { useStore } from "../store/store-context";
import { applyTranslations, openUploadPreview } from "../store/translate-actions";
import { TooltipButton } from "../tooltip-wrap";
import { Notice } from "./notice";

/**
 * Upload sends the design's text to Hyperlocalise; Apply brings translations back.
 * AI translation from the plugin is hidden for now (`translatePages` stays available).
 */
function TranslationActions() {
  const store = useStore();
  const busy = store.busy.value;

  if (store.workflowHydrating.value) {
    return (
      <div className="footerPrimaryAction">
        <FieldSkeleton />
      </div>
    );
  }

  // Busy and loading are shown on the buttons, so only explain a block the user can act on.
  const blockedReason =
    busy == null && !store.applyStatusLoading.value && store.applyButtonDisabled.value
      ? store.applyTooltip.value
      : undefined;

  return (
    <>
      {blockedReason ? (
        <div className="blockedReason">
          <Text>
            <Muted>{blockedReason}</Muted>
          </Text>
        </div>
      ) : null}
      <Columns space="extraSmall">
        <TooltipButton
          fullWidth
          secondary
          tooltipLabel={store.uploadTooltip.value}
          onClick={() => void openUploadPreview(store)}
          disabled={!store.canUpload.value || store.uploadPreviewLoading.value}
          loading={store.uploadPreviewLoading.value}
        >
          Upload
        </TooltipButton>
        <TooltipButton
          fullWidth
          tooltipLabel={store.applyTooltip.value}
          onClick={() => void applyTranslations(store)}
          disabled={store.applyButtonDisabled.value}
          loading={busy === "apply"}
        >
          {store.applyLabel.value}
        </TooltipButton>
      </Columns>
    </>
  );
}

export function WorkflowFooter() {
  const store = useStore();
  return (
    <div className="footer">
      <Notice />
      {store.workflowTab.value === "translate" ? <TranslationActions /> : null}
    </div>
  );
}
