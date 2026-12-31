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
"use client";

import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { FolderIcon, FileTextIcon } from "@phosphor-icons/react";

import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { WorkspaceGoogleDriveFolderTree } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/workspace-google-drive-folder-tree";
import type {
  WorkspaceAutomationFieldErrors,
  WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  GOOGLE_DRIVE_TRANSLATION_OUTPUTS,
  type GoogleDriveTranslationOutput,
} from "@/lib/google-drive/translation-filename";
import { OptionCheckbox, OptionRow, OptionSection, OptionSelect } from "@/components/ui/option-row";
import { googleDriveFolderManagementMessages } from "@/packages/integrations/connecting-google-drive/google-drive-folder-management.messages";
import type { GoogleDriveTreeToggleChange } from "@/packages/integrations/connecting-google-drive/google-drive-folder-tree";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import { workspaceAutomationGoogleDriveSettingsMessages as messages } from "./workspace-automation-google-drive-settings.messages";

const TRANSLATION_OUTPUT_EXAMPLE: Record<GoogleDriveTranslationOutput, string> = {
  prefix: "[vi-VN] overview.docx",
  suffix: "overview [vi-VN].docx",
  underscore: "overview_vi-VN.docx",
  folder: "vi-VN/overview.docx",
};

const TRANSLATION_OUTPUT_MESSAGE: Record<
  GoogleDriveTranslationOutput,
  (typeof messages)[GoogleDriveTranslationOutput]
> = {
  prefix: messages.prefix,
  suffix: messages.suffix,
  underscore: messages.underscore,
  folder: messages.folder,
};

export function WorkspaceAutomationGoogleDriveSettings({
  organizationSlug,
  form,
  setForm,
  fieldErrors,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  setForm: (next: WorkspaceAutomationFormState) => void;
  fieldErrors: WorkspaceAutomationFieldErrors;
}) {
  const intl = useIntl();
  const { client, loading: sessionLoading } = useGoSvcClient();
  const foldersQuery = useQuery({
    queryKey: ["google-drive-folders", organizationSlug],
    enabled: !sessionLoading,
    queryFn: ({ signal }) => client.googleDrive.listFolders(organizationSlug, { signal }),
  });

  const folders = useMemo(() => foldersQuery.data ?? [], [foldersQuery.data]);

  const selectedDriveIds = useMemo(() => {
    const selectedRecords = new Set(form.googleDriveFolderIds);
    return new Set([
      ...folders
        .filter((folder) => selectedRecords.has(folder.id))
        .map((folder) => folder.folderId),
      ...form.googleDriveFileIds,
    ]);
  }, [folders, form.googleDriveFileIds, form.googleDriveFolderIds]);

  const toggleSelection = useCallback(
    (change: {
      select: GoogleDriveTreeToggleChange[];
      unselect: GoogleDriveTreeToggleChange[];
    }) => {
      const byDriveId = new Map(folders.map((folder) => [folder.folderId, folder.id]));
      const nextFolders = new Set(form.googleDriveFolderIds);
      const nextFiles = new Set(form.googleDriveFileIds);
      for (const item of change.unselect) {
        const recordId = byDriveId.get(item.node.id);
        if (recordId) {
          nextFolders.delete(recordId);
        }
        nextFiles.delete(item.node.id);
      }
      for (const item of change.select) {
        const recordId = byDriveId.get(item.node.id);
        if (recordId) {
          nextFolders.add(recordId);
          nextFiles.delete(item.node.id);
          continue;
        }
        nextFiles.add(item.node.id);
      }
      setForm({
        ...form,
        googleDriveFolderIds: [...nextFolders],
        googleDriveFileIds: [...nextFiles],
      });
    },
    [folders, form, setForm],
  );

  return (
    <Rows spacing="2u">
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.helper} />
      </TypographyP>
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        {fieldErrors.googleDrive ? (
          <TypographyP size="small" tone="critical">
            {fieldErrors.googleDrive}
          </TypographyP>
        ) : null}
        {foldersQuery.isPending ? (
          <Skeleton shape="control" height={40} />
        ) : foldersQuery.isError ? (
          <TypographyP size="small" tone="critical">
            <FormattedMessage {...googleDriveFolderManagementMessages.browseFailed} />
          </TypographyP>
        ) : folders.length === 0 ? (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...googleDriveFolderManagementMessages.emptyFolders} />
          </TypographyP>
        ) : (
          <WorkspaceGoogleDriveFolderTree
            organizationSlug={organizationSlug}
            selectedDriveIds={selectedDriveIds}
            connectedItems={folders}
            onToggle={toggleSelection}
          />
        )}
        <OptionRow label={<FormattedMessage {...messages.earlierTranslations} />}>
          <OptionCheckbox
            checked={form.googleDriveIncludeTranslatedFiles}
            onCheckedChange={(googleDriveIncludeTranslatedFiles) =>
              setForm({ ...form, googleDriveIncludeTranslatedFiles })
            }
          >
            <FormattedMessage
              {...messages.includeTranslatedFiles}
              values={{ example: TRANSLATION_OUTPUT_EXAMPLE[form.googleDriveTranslationOutput] }}
            />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
      <OptionSection title={<FormattedMessage {...choosingContentMessages.sendingBack} />}>
        <OptionRow label={<FormattedMessage {...messages.translationOutputLabel} />}>
          <OptionSelect
            label={intl.formatMessage(messages.translationOutputLabel)}
            value={form.googleDriveTranslationOutput}
            options={GOOGLE_DRIVE_TRANSLATION_OUTPUTS.map((output) => ({
              value: output,
              label: intl.formatMessage(TRANSLATION_OUTPUT_MESSAGE[output]),
              description: TRANSLATION_OUTPUT_EXAMPLE[output],
              icon: output === "folder" ? <FolderIcon /> : <FileTextIcon />,
            }))}
            onValueChange={(googleDriveTranslationOutput) =>
              setForm({ ...form, googleDriveTranslationOutput })
            }
          />
        </OptionRow>
      </OptionSection>
    </Rows>
  );
}
