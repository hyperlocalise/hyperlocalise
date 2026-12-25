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
import { useContext, useEffect, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";

import { useContentEditorRefusedSaves } from "../project-file/content-editor-refused-saves";
import { useContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync-context";
import { contentEditorWorkspaceContainerMessages } from "../shared/content-editor.messages";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
import { isSaveFailureCheck } from "../workspace/store/content-editor-workspace-store-utils";
import { useOptionalCatWorkspace } from "../workspace/content-editor-workspace-context";
import { contentEditorFailuresMessages as messages } from "./content-editor-failures.messages";
import {
  ContentEditorFailuresContext,
  type ContentEditorFailure,
} from "@/packages/content-editor/showing-failures/failures";

function Notice({
  failure,
  onDismiss,
}: {
  failure: ContentEditorFailure;
  /** Left out for a failed save that covers nothing, which stays until the text is saved. */
  onDismiss?: () => void;
}) {
  const { title, reason, action } = failure;
  return (
    <FailureNotice
      title={title}
      reason={reason}
      action={
        action ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onDismiss?.();
              action.onClick();
            }}
          >
            {action.label}
          </Button>
        ) : undefined
      }
      onDismiss={onDismiss}
    />
  );
}

/** The last row in sight has its notice below the edge of the list. */
const scrollIntoSight = (element: HTMLElement | null) =>
  element?.scrollIntoView?.({ block: "nearest" });

/** Under a string: what could not be done to it, such as saving, locking or splitting. */
export const ContentEditorStringFailure = observer(function ContentEditorStringFailure({
  segmentId,
  targetLocale,
  formatChecks,
  isFloating = false,
}: {
  segmentId: string;
  targetLocale: string;
  /** The string's checks, which keep a failed save until the text is saved. */
  formatChecks?: readonly ContentEditorFormatCheck[];
  /** Over the rows after it, for a Compact row, which never grows (DESIGN.md, Spacing & layout). */
  isFloating?: boolean;
}) {
  // Reads stores through methods: the React Compiler would cache their answers.
  "use no memo";
  const intl = useIntl();
  const failures = useContext(ContentEditorFailuresContext);
  const liveSync = useContentEditorLiveSync();
  const refusedSaves = useContentEditorRefusedSaves();
  const [closedSave, setClosedSave] = useState<ContentEditorFormatCheck>();
  useEffect(() => failures?.addPlace(segmentId), [failures, segmentId]);

  const failure = failures?.onString(segmentId);
  const lastFailedSave = formatChecks?.find(isSaveFailureCheck);
  // Trying again makes a new check, which shows again.
  const failedSave = lastFailedSave === closedSave ? undefined : lastFailedSave;
  if (!failure && !failedSave) return null;

  // Someone else's newer text is already next to the person's own, with what to do about it.
  const conflicts = liveSync ? liveSync.edits.conflicts : refusedSaves?.conflicts;
  if (!failure && conflicts?.noticeOn([segmentId], targetLocale)) return null;

  const notice = failure ? (
    <Notice failure={failure} onDismiss={() => failures?.clearString(segmentId)} />
  ) : (
    <Notice
      failure={{
        title: intl.formatMessage(contentEditorWorkspaceContainerMessages.saveTranslationFailed),
        reason: failedSave?.message,
      }}
      onDismiss={isFloating ? () => setClosedSave(failedSave) : undefined}
    />
  );
  return isFloating ? (
    <div
      ref={scrollIntoSight}
      data-slot="string-failure"
      className="absolute inset-x-0 top-full rounded-lg bg-background shadow-floating"
    >
      {notice}
    </div>
  ) : (
    <Box paddingTop="0.5u">{notice}</Box>
  );
});

/** Above the list: what failed for many strings at once, or for the whole file. */
export const ContentEditorPageFailure = observer(function ContentEditorPageFailure() {
  const failures = useContext(ContentEditorFailuresContext);
  const workspace = useOptionalCatWorkspace();
  useEffect(() => failures?.addPlace(), [failures]);

  const failure = failures?.page;
  if (!failures || !failure) return null;
  const { segmentId } = failure;
  const canShowString = !failure.action && segmentId && workspace?.queue.segmentMeta.has(segmentId);
  return (
    <Box paddingX="1.5u" paddingY="1u" flexSize="fixed">
      <Notice
        failure={
          canShowString
            ? {
                ...failure,
                action: {
                  label: <FormattedMessage {...messages.showString} />,
                  onClick: () => workspace?.setSelectedSegmentId(segmentId),
                },
              }
            : failure
        }
        onDismiss={() => failures.clearPage()}
      />
    </Box>
  );
});
