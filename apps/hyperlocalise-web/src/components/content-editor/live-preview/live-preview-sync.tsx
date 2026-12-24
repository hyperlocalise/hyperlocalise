/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { observer } from "mobx-react-lite";
import { useEffect } from "react";

import { useContentEditorWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import type { ContentEditorWorkspaceOrchestrator } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";
import { selectPreviewStringLookup } from "@/components/content-editor/workspace/views/content-editor-workspace-view-model";
import { resolveHtmlPreviewTexts } from "@/lib/visual-context/html-preview-text";
import {
  LIVE_PREVIEW_MAX_TEXT_LENGTH,
  type LivePreviewString,
} from "@/lib/visual-context/live-preview-protocol";

import { useLivePreview, type LivePreview } from "./live-preview-context";
import type { LivePreviewDraft } from "./store/live-preview-controller";

/** Sends the editor's texts to the live preview window as they change, whatever panel is open. */
export function ContentEditorLivePreviewSync() {
  const livePreview = useLivePreview();
  return livePreview ? <LivePreviewSync livePreview={livePreview} /> : null;
}

const LivePreviewSync = observer(function LivePreviewSync({
  livePreview: { store, controller },
}: {
  livePreview: LivePreview;
}) {
  const workspace = useContentEditorWorkspace();
  const locale = workspace.fileContext.targetLocale;
  // Reading the texts here re-renders this component as they change.
  const draft = store.strings ? selectLivePreviewDraft(workspace, store.strings) : null;

  useEffect(() => controller.changeLocale(locale), [controller, locale]);
  // The controller drops a draft that is the same as the last one.
  useEffect(() => {
    if (draft) controller.show(draft);
  });

  return null;
});

/** The text of each string on the page: the draft of the one being edited, the others' as loaded. */
function selectLivePreviewDraft(
  workspace: ContentEditorWorkspaceOrchestrator,
  strings: readonly LivePreviewString[],
): LivePreviewDraft {
  const { sourcePath: fileSourcePath, targetLocale } = workspace.fileContext;
  const selected = workspace.queue.segmentMeta.get(workspace.queue.selectedSegmentId);
  const active = selected
    ? strings.filter(
        ({ key, sourcePath }) =>
          key === selected.key &&
          (!sourcePath || sourcePath === (selected.sourcePath ?? fileSourcePath)),
      )
    : [];
  const texts = resolveHtmlPreviewTexts({
    nodes: [...strings],
    activeNodeIds: new Set(active.map(({ id }) => id)),
    active: {
      sourceText: selected?.sourceText ?? "",
      targetText: selected ? (workspace.targetState(selected.id)?.targetText ?? null) : null,
    },
    mode: "target",
    lookup: selectPreviewStringLookup(workspace, targetLocale),
  });
  return {
    locale: targetLocale,
    activeId: active[0]?.id ?? null,
    texts: [...texts]
      .filter(([, text]) => text.length <= LIVE_PREVIEW_MAX_TEXT_LENGTH)
      .map(([id, text]) => ({ id, text })),
  };
}
