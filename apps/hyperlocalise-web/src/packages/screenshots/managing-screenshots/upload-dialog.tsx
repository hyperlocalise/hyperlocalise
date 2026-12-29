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
import { CheckSquareIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { BranchesIcon, ProjectsIcon } from "@/components/ui/app-icons";
import { FileDropArea } from "@/components/ui/file-drop-area";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionCheckbox, OptionRow } from "@/components/ui/option-row";
import { PropertyPill } from "@/components/ui/property-menu";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import type { ProjectScreenshotMatchScope } from "@/packages/screenshots/matching-strings/match-strings-dialog";

import { screenshotsPageMessages as messages } from "./screenshots-page.messages";

/** Images, HTML previews and videos. Each file says itself what it is. */
const ACCEPTED_TYPES = "image/png,image/jpeg,image/webp,.zip,application/zip,.mp4,video/mp4";

export function UploadDialog({
  branch,
  open,
  onOpenChange,
  onUploadFiles,
  matchAfterUpload,
  onMatchAfterUploadChange,
  matchAfterUploadScope,
  onEditScope,
}: {
  branch?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploadFiles: (files: File[]) => void;
  matchAfterUpload: boolean;
  onMatchAfterUploadChange: (value: boolean) => void;
  matchAfterUploadScope: ProjectScreenshotMatchScope;
  onEditScope: () => void;
}) {
  const intl = useIntl();
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={<FormattedMessage {...messages.uploadButton} />}
      description={
        branch ? (
          <FormattedMessage
            {...messages.uploadToBranch}
            values={{
              branch: (
                <>
                  <BranchesIcon aria-hidden className="inline size-4 align-text-bottom" />{" "}
                  <code>{branch}</code>
                </>
              ),
            }}
          />
        ) : (
          <FormattedMessage {...messages.uploadDialogDescription} />
        )
      }
      showDescription={branch !== undefined}
      closeOnly={<FormattedMessage {...messages.cancel} />}
    >
      <FileDropArea
        accept={ACCEPTED_TYPES}
        multiple
        // The dialog closes, and the list of uploads says why a file was refused.
        includeRefused
        title={<FormattedMessage {...messages.dropTitle} />}
        hint={<FormattedMessage {...messages.dropHint} />}
        onFiles={onUploadFiles}
      />
      <Box>
        <OptionRow
          label={<FormattedMessage {...messages.afterUpload} />}
          help={<FormattedMessage {...messages.uploadMatchHelp} />}
        >
          <OptionCheckbox checked={matchAfterUpload} onCheckedChange={onMatchAfterUploadChange}>
            <FormattedMessage {...messages.matchAfterUpload} />
          </OptionCheckbox>
        </OptionRow>
        {matchAfterUpload ? (
          <OptionRow label={<FormattedMessage {...messages.matchScope} />}>
            <PropertyPill
              showCaret
              icon={
                matchAfterUploadScope.kind === "file" ? (
                  <FileKindIcon path={matchAfterUploadScope.sourcePath} size="small" />
                ) : matchAfterUploadScope.kind === "keys" ? (
                  <CheckSquareIcon />
                ) : (
                  <ProjectsIcon />
                )
              }
              onClick={onEditScope}
            >
              <VisuallyHidden>{intl.formatMessage(messages.changeScope)}</VisuallyHidden>{" "}
              <MatchScopeSummary scope={matchAfterUploadScope} />
            </PropertyPill>
          </OptionRow>
        ) : null}
      </Box>
    </FormDialog>
  );
}

function MatchScopeSummary({ scope }: { scope: ProjectScreenshotMatchScope }) {
  switch (scope.kind) {
    case "project":
      return <FormattedMessage {...messages.matchScopeSummaryProject} />;
    case "file":
      return (
        <FormattedMessage {...messages.matchScopeSummaryFile} values={{ file: scope.sourcePath }} />
      );
    case "keys":
      return (
        <FormattedMessage
          {...messages.matchScopeSummaryKeys}
          values={{ count: scope.keys.length }}
        />
      );
  }
}
