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
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { formatFileSize } from "@/components/ui/format-file-size";
import { useRef } from "react";
import { TrashIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { Button } from "@/components/ui/button";
import { createApiClient } from "@/lib/api-client";
import { isApiResponseErrorCode, readApiResponseError } from "@/lib/api-error";
import {
  WORKSPACE_AUTOMATION_KNOWLEDGE_ACCEPT_EXTENSIONS,
  WORKSPACE_AUTOMATION_KNOWLEDGE_MAX_BYTES,
  WORKSPACE_AUTOMATION_KNOWLEDGE_MAX_FILES,
  type WorkspaceAutomationKnowledgeFileSummary,
} from "@/lib/agents/workspace-automation-knowledge-constants";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { workspaceAutomationFormMessages } from "./workspace-automation-form.messages";

const api = createApiClient();
const NO_FILES: WorkspaceAutomationKnowledgeFileSummary[] = [];
const fileKey = (file: WorkspaceAutomationKnowledgeFileSummary) => file.id;
const KNOWLEDGE_FILE_ACCEPT = WORKSPACE_AUTOMATION_KNOWLEDGE_ACCEPT_EXTENSIONS.join(",");

function knowledgeFilesQueryKey(organizationSlug: string, automationId: string) {
  return ["workspace-automation-knowledge-files", organizationSlug, automationId] as const;
}

export function WorkspaceAutomationKnowledgeFilesPanel({
  automationId,
  disabled,
  organizationSlug,
}: {
  automationId?: string;
  disabled?: boolean;
  organizationSlug: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);

  const filesQuery = useQuery({
    queryKey: automationId ? knowledgeFilesQueryKey(organizationSlug, automationId) : ["none"],
    enabled: Boolean(automationId),
    queryFn: async () => {
      if (!automationId) {
        return [] as WorkspaceAutomationKnowledgeFileSummary[];
      }
      const response = await api.api.orgs[":organizationSlug"].automations[":automationId"][
        "knowledge-files"
      ].$get({
        param: { organizationSlug, automationId },
      });
      if (!response.ok) {
        throw await readApiResponseError(response, "Couldn't load knowledge files");
      }
      const body = (await response.json()) as {
        knowledgeFiles: WorkspaceAutomationKnowledgeFileSummary[];
      };
      return body.knowledgeFiles;
    },
  });

  const added = useDoneMark();
  const removedFile = useRemovedRow(filesQuery.data ?? NO_FILES, fileKey);
  const uploadFailure = useFailureNotice();
  const deleteFailure = useFailureNotice();
  const uploadMutation = useMutation({
    onMutate: uploadFailure.clear,
    mutationFn: async (file: File) => {
      if (!automationId) {
        throw new Error("missing_automation");
      }
      if (file.size > WORKSPACE_AUTOMATION_KNOWLEDGE_MAX_BYTES) {
        throw new Error("knowledge_file_too_large");
      }

      const formData = new FormData();
      formData.set("file", file);
      const response = await fetch(
        `/api/orgs/${encodeURIComponent(organizationSlug)}/automations/${encodeURIComponent(automationId)}/knowledge-files`,
        {
          method: "POST",
          body: formData,
        },
      );
      if (!response.ok) {
        throw await readApiResponseError(response, "Couldn't upload knowledge file");
      }
      return response.json() as Promise<{
        knowledgeFile: WorkspaceAutomationKnowledgeFileSummary;
      }>;
    },
    onSuccess: async ({ knowledgeFile }) => {
      if (!automationId) {
        return;
      }
      await queryClient.invalidateQueries({
        queryKey: knowledgeFilesQueryKey(organizationSlug, automationId),
      });
      added.show(intl.formatMessage(doneMarkMessages.added), knowledgeFile.id);
    },
    onError: (error) => {
      const reason =
        isApiResponseErrorCode(error, "knowledge_file_too_large") ||
        (error instanceof Error && error.message === "knowledge_file_too_large")
          ? workspaceAutomationFormMessages.knowledgeFileTooLarge
          : isApiResponseErrorCode(error, "unsupported_knowledge_file")
            ? workspaceAutomationFormMessages.knowledgeFileUnsupported
            : isApiResponseErrorCode(error, "knowledge_file_limit_reached")
              ? workspaceAutomationFormMessages.knowledgeFileLimitReached
              : null;
      uploadFailure.show(
        intl.formatMessage(workspaceAutomationFormMessages.knowledgeFileUploadError),
        reason ? intl.formatMessage(reason) : undefined,
      );
    },
  });

  const deleteMutation = useMutation({
    onMutate: deleteFailure.clear,
    mutationFn: async ({ id: knowledgeFileId }: WorkspaceAutomationKnowledgeFileSummary) => {
      if (!automationId) {
        throw new Error("missing_automation");
      }
      const response = await api.api.orgs[":organizationSlug"].automations[":automationId"][
        "knowledge-files"
      ][":knowledgeFileId"].$delete({
        param: { organizationSlug, automationId, knowledgeFileId },
      });
      if (!response.ok) {
        throw await readApiResponseError(response, "Couldn't delete knowledge file");
      }
    },
    onSuccess: (_, file) => {
      if (!automationId) {
        return;
      }
      removedFile.remove(file, intl.formatMessage(doneMarkMessages.removed));
      void queryClient.invalidateQueries({
        queryKey: knowledgeFilesQueryKey(organizationSlug, automationId),
      });
    },
    onError: () => {
      deleteFailure.show(
        intl.formatMessage(workspaceAutomationFormMessages.knowledgeFileDeleteError),
      );
    },
  });

  if (!automationId) {
    return (
      <Text size="xsmall" wrapStyle="pretty" tone="subtle">
        <FormattedMessage {...workspaceAutomationFormMessages.knowledgeFilesSaveFirst} />
      </Text>
    );
  }

  const files = filesQuery.data ?? [];
  const atLimit = files.length >= WORKSPACE_AUTOMATION_KNOWLEDGE_MAX_FILES;

  return (
    <Rows spacing="1.5u">
      <input
        ref={inputRef}
        type="file"
        accept={KNOWLEDGE_FILE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        disabled={disabled || uploadMutation.isPending || atLimit}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            uploadMutation.mutate(file);
          }
        }}
      />
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage
            {...workspaceAutomationFormMessages.knowledgeFilesCount}
            values={{ count: files.length, max: WORKSPACE_AUTOMATION_KNOWLEDGE_MAX_FILES }}
          />
        </Text>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          shape="pill"
          disabled={disabled || uploadMutation.isPending || atLimit}
          onClick={() => inputRef.current?.click()}
        >
          <UploadSimpleIcon className="size-3.5" />
          <FormattedMessage {...workspaceAutomationFormMessages.uploadKnowledgeFile} />
        </Button>
      </Row>
      {uploadFailure.notice}
      {filesQuery.isError ? (
        <Text size="xsmall" tone="critical">
          <FormattedMessage {...workspaceAutomationFormMessages.knowledgeFilesLoadError} />
        </Text>
      ) : null}
      {removedFile.rows.length === 0 && !filesQuery.isLoading ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...workspaceAutomationFormMessages.knowledgeFilesEmpty} />
        </Text>
      ) : (
        <List spacing="1u">
          {removedFile.rows.map((file) => (
            <Rows tagName="li" key={file.id} spacing="1u">
              <Box
                display="flex"
                alignY="center"
                spacing="1u"
                borderRadius="medium"
                border="standard"
                background="canvas"
                paddingX="1.5u"
                paddingY="1u"
              >
                <FileKindIcon path={file.filename} />
                <Column alignY="center">
                  <Text lineClamp={1} size="xsmall" tone="content">
                    {file.filename}
                  </Text>
                  <Text size="xxsmall" tone="subtle">
                    {formatFileSize(intl, file.byteSize)}
                    {file.extractedCharacterCount > 0
                      ? ` · ${intl.formatMessage(workspaceAutomationFormMessages.knowledgeFileExtracted, { count: file.extractedCharacterCount })}`
                      : ` · ${intl.formatMessage(workspaceAutomationFormMessages.knowledgeFileNoText)}`}
                  </Text>
                </Column>
                {added.markAt(file.id)}
                {removedFile.markAt(file.id) ?? (
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-sm"

                    disabled={disabled || deleteMutation.isPending}
                    aria-label={intl.formatMessage(
                      workspaceAutomationFormMessages.removeKnowledgeFile,
                      {
                        filename: file.filename,
                      },
                    )}
                    onClick={() => deleteMutation.mutate(file)}
                  >
                    <TrashIcon className="size-4" />
                  </Button>
                )}
              </Box>
              {deleteMutation.variables?.id === file.id ? deleteFailure.notice : null}
            </Rows>
          ))}
        </List>
      )}
    </Rows>
  );
}
