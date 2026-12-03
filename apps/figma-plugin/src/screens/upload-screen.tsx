import { Bold, Button, Container, Muted, Text, VerticalSpace } from "@create-figma-plugin/ui";

import { useStore } from "../store/store-context";
import { cancelUploadPreview, confirmUpload } from "../store/translate-actions";
import { uploadVolume, type FigmaUploadPreview } from "../workflow-ui";
import { Notice } from "./notice";
import { UploadOptionsPanel, uploadStatsLine } from "./upload-options-panel";

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function changeLine(preview: FigmaUploadPreview) {
  if (preview.changedCount == null) {
    return "First upload for these pages.";
  }
  return preview.changedCount === 0
    ? "Nothing changed since the last upload."
    : `${plural(preview.changedCount, "text")} new or changed since the last upload.`;
}

export function UploadScreen() {
  const store = useStore();
  const preview = store.uploadPreview.value;
  if (!preview) {
    return null;
  }
  const busy = store.busy.value;
  const project = store.selectedProject.value;
  const volume = uploadVolume(preview.segmentsByPage.flatMap((entry) => entry.segments));
  const scopedPages = (preview.selectionScopedPageIds ?? [])
    .map((pageId) => store.pages.value.find((page) => page.pageId === pageId)?.pageName)
    .filter((name): name is string => Boolean(name));
  const statsLine = uploadStatsLine(preview.stats, preview.icuCount);
  const nothingToSend = volume.texts === 0;

  return (
    <div className="body uploadScreen" key="upload-preview">
      <div className="uploadScreenInner">
        <Container space="small">
          <Text>
            <Bold>Upload to {project?.name ?? "Hyperlocalise"}</Bold>
          </Text>
          <VerticalSpace space="extraSmall" />
          <Text>
            <Muted>
              {plural(preview.pageIds.length, "page")} · {plural(volume.texts, "text")} ·{" "}
              {plural(volume.words, "word")}
            </Muted>
          </Text>
          <VerticalSpace space="extraSmall" />
          <Text>
            <Muted>{changeLine(preview)}</Muted>
          </Text>
          {statsLine ? (
            <>
              <VerticalSpace space="extraSmall" />
              <Text>
                <Muted>{statsLine}</Muted>
              </Text>
            </>
          ) : null}
          {scopedPages.length > 0 ? (
            <div className="scopeNote" role="note">
              <Text>
                Only the selected layers on {scopedPages.join(", ")} will be uploaded. Clear the
                selection on the canvas to upload whole pages.
              </Text>
            </div>
          ) : null}
          <VerticalSpace space="small" />
          <UploadOptionsPanel />
        </Container>
        <div className="uploadScreenFooter">
          <Notice />
          <div className="uploadScreenActions">
            <Button
              onClick={() => void confirmUpload(store)}
              loading={busy === "upload"}
              disabled={busy != null || store.uploadPreviewLoading.value || nothingToSend}
            >
              Upload pages
            </Button>
            <Button secondary onClick={() => cancelUploadPreview(store)} disabled={busy != null}>
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
