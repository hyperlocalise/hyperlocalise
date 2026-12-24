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
import { FormattedMessage } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { ContentEditorFilesSidebar } from "@/components/content-editor/files/content-editor-files-sidebar";
import { Rows } from "@/components/ui/layout/rows";
import { Title } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import { Language } from "@/components/ui/language";

import { contentEditorVisualEditorMessages } from "./content-editor-visual-editor.messages";
import type { ContentEditorVisualEditorProgress } from "./content-editor-visual-editor.types";

export function ContentEditorVisualEditorFilesSidebar({
  files,
  selectedSourcePath,
  onSelectFile,
  progress,
  className,
}: {
  files: ProjectFileRecord[];
  selectedSourcePath: string | null;
  onSelectFile: (sourcePath: string) => void;
  progress: ContentEditorVisualEditorProgress;
  className?: string;
}) {
  return (
    <ContentEditorFilesSidebar
      files={files}
      selectedSourcePath={selectedSourcePath}
      onSelectFile={onSelectFile}
      className={className}
      footer={
        <Box paddingX="2u" paddingY="2u" display="flex" flexDirection="column" spacing="1.5u">
          <Rows spacing="1u">
            <Title tagName="h3" typographyRole="label-title" tone="subtle">
              <FormattedMessage {...contentEditorVisualEditorMessages.progressTitle} />
            </Title>
            <Progress value={progress.percent}>
              <ProgressLabel>
                <Language locale={progress.locale} />
              </ProgressLabel>
              <ProgressValue />
            </Progress>
          </Rows>

          <dl className="grid grid-cols-3 gap-2 text-center">
            <Box borderRadius="medium" background="faint" paddingX="1u" paddingY="1u">
              <dt className="text-2xs text-muted-foreground">
                <FormattedMessage {...contentEditorVisualEditorMessages.translatedCount} />
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-success tabular-nums">
                {progress.translated}
              </dd>
            </Box>
            <Box borderRadius="medium" background="faint" paddingX="1u" paddingY="1u">
              <dt className="text-2xs text-muted-foreground">
                <FormattedMessage {...contentEditorVisualEditorMessages.inReviewCount} />
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-warning tabular-nums">
                {progress.inReview}
              </dd>
            </Box>
            <Box borderRadius="medium" background="faint" paddingX="1u" paddingY="1u">
              <dt className="text-2xs text-muted-foreground">
                <FormattedMessage {...contentEditorVisualEditorMessages.untranslatedCount} />
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                {progress.untranslated}
              </dd>
            </Box>
          </dl>
        </Box>
      }
    />
  );
}
