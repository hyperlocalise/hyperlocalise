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

import { ContentEditorSegmentActivityTab } from "@/components/content-editor/activity-log/content-editor-segment-activity-tab";
import { ContentEditorTranslationChangesPanel } from "@/components/content-editor/changes/content-editor-translation-changes-panel";
import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import { contentEditorViewToolMessages as messages } from "../content-editor-view-registry.messages";
import { readViewInputs, selectDetailsSegment } from "../content-editor-workspace-view-model";

/** The history of the string the Details tools follow, from the file's activity log. */
const ContentEditorActivityView = observer(function ContentEditorActivityView() {
  const store = useContentEditorWorkspace();
  const { taskScoped } = useContentEditorTaskScope();
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  const { organizationSlug, projectId, shell } = readViewInputs(store);
  const { fileContext } = shell;
  const sourcePath = segment.sourcePath ?? fileContext.sourcePath;
  // The file's activity log is closed to someone here through a task, and the all-files
  // view has no single file whose log to read.
  const canShowActivity =
    !taskScoped &&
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
            <ContentEditorSegmentActivityTab
              key={`${segment.id}:${segment.targetLocale}`}
              organizationSlug={organizationSlug}
              projectId={projectId}
              projectSource={
                isNativeContentEditorProviderKind(fileContext.providerKind)
                  ? "native"
                  : "external_tms"
              }
              sourcePath={sourcePath}
              segmentId={segment.id}
              targetLocale={segment.targetLocale}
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
