"use client";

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
import { useIntl } from "react-intl";

import { useKeepsStrings } from "@/components/app-shell/connection/connection-provider";
import { editText } from "@/lib/harmonia/replica";

import { refusedEditMessage } from "../project-file/live-sync/content-editor-rejection-message";
import type { ContentEditorEditsStore } from "../project-file/live-sync/content-editor-edits-store";
import { useContentEditorUnsentEdits } from "../project-file/live-sync/use-content-editor-unsent-edits";
import { useContentEditorWorkspace } from "../workspace/content-editor-workspace-context";
import { contentEditorSyncStatusMessages as messages } from "@/packages/content-editor/showing-unsent-edits/unsent-edits.messages";

import {
  SaveStatusForScreenReaders,
  UnsentEdits,
} from "@/packages/content-editor/showing-unsent-edits/unsent-edits";

/**
 * Lists in the editor's header the text that the server refused, and tells a screen reader when a
 * save is done. The sign in the app's header says when edits wait for the connection.
 */
export const ContentEditorSyncStatus = observer(function ContentEditorSyncStatus() {
  const unsentEdits = useContentEditorUnsentEdits();
  const { edits, segments } = useContentEditorWorkspace();
  useKeepsStrings(Boolean(edits));
  if (edits) return <EditsStatus edits={edits} />;
  return (
    <>
      {/* Without Harmonia the editor waits for each save. A failed one has a message of its own. */}
      <SaveStatusForScreenReaders
        isSaving={segments.pendingWrites.size > 0}
        hasFailed={segments.hasFailedWrite}
      />
      {unsentEdits ? <EditsStatus edits={unsentEdits} /> : null}
    </>
  );
});

const EditsStatus = observer(function EditsStatus({ edits }: { edits: ContentEditorEditsStore }) {
  // Calls store methods: the React Compiler would cache their answers.
  "use no memo";
  const intl = useIntl();
  // Text that no input may hold any more: refused by the server, or typed in a deleted string.
  const kept = [
    ...edits.refused.map((edit) => ({
      id: edit.mutation.mutationId,
      text: editText(edit) ?? "",
      reason: edit.isUnsent ? intl.formatMessage(messages.unsent) : refusedEditMessage(intl, edit),
      dismiss: () => edits.discard(edit),
    })),
    ...edits.conflicts.deletedWithText.map(({ notice, text }) => ({
      id: `${notice.segmentId}:${notice.targetLocale}`,
      text,
      reason: intl.formatMessage(messages.deleted),
      dismiss: () => edits.conflicts.dismissDeleted(notice),
    })),
  ];
  return <UnsentEdits isSaving={edits.unsyncedCount > 0} kept={kept} />;
});
