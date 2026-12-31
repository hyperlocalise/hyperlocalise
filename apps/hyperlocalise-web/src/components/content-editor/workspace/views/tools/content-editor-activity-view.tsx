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
import { FormattedMessage } from "react-intl";

import { ContentEditorStringHistory } from "@/components/content-editor/activity-log/content-editor-string-history";
import { ContentEditorTranslationChangesPanel } from "@/components/content-editor/changes/content-editor-translation-changes-panel";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { Box } from "@/components/ui/layout/box";
import { LockedNote } from "@/components/ui/locked";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";
import { LockedStringReason } from "@/packages/strings/describing-strings/locked-string-reason";
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import { contentEditorViewToolMessages as messages } from "./content-editor-activity-view.messages";
import {
  readViewInputs,
  selectDetailsSegment,
  selectWorkspacePermissions,
} from "../content-editor-workspace-view-model";

/** The history of the string the Details tools follow, with the way back to its earlier texts. */
const ContentEditorActivityView = observer(function ContentEditorActivityView() {
  const store = useContentEditorWorkspace();
  const { taskScoped } = useContentEditorTaskScope();
  const { client } = useGoSvcClient();
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  const { organizationSlug, projectId, shell } = readViewInputs(store);
  const { fileContext } = shell;
  const sourcePath = segment.sourcePath ?? fileContext.sourcePath;
  const { isNativeProject, canEdit } = selectWorkspacePermissions(store);
  // Someone here through a task reads a string's versions but not the file's activity log, which is
  // all that a connected TMS has. The all-files view has no single file whose log to read.
  const canShowActivity =
    (isNativeProject || !taskScoped) &&
    organizationSlug &&
    projectId &&
    sourcePath &&
    !isContentEditorAllFilesSourcePath(sourcePath);

  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[segment.id]}>
      <ScrollArea height="fill">
        <Box
          display="flex"
          flexDirection="column"
          spacing="1u"
          paddingX="2u"
          paddingY="1u"
          data-inspector-activity
        >
          <ContentEditorTranslationChangesPanel segment={segment} />
          {canShowActivity ? (
            <ContentEditorStringHistory
              key={`${segment.id}:${segment.targetLocale}`}
              scope={{ client, organizationSlug, projectId }}
              projectSource={isNativeProject ? "native" : "external_tms"}
              sourcePath={sourcePath}
              segmentId={segment.id}
              targetLocale={segment.targetLocale}
              canEdit={canEdit}
              lockedNote={
                isContentEditorSegmentReadOnly(segment) ? (
                  <LockedNote kind="locked">
                    <LockedStringReason segment={segment} />
                  </LockedNote>
                ) : undefined
              }
              filter={store.ui.segmentActivityFilter}
              onFilterChange={(next) => store.ui.setSegmentActivityFilter(next)}
            />
          ) : (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.activityUnavailable} />
            </Text>
          )}
        </Box>
      </ScrollArea>
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorActivityView;
