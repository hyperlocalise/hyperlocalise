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
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  WORKSPACE_AUTOMATION_KNOWLEDGE_ACCEPT_EXTENSIONS,
  WORKSPACE_AUTOMATION_KNOWLEDGE_MAX_BYTES,
  WORKSPACE_AUTOMATION_KNOWLEDGE_MAX_FILES,
  type WorkspaceAutomationKnowledgeFileSummary,
} from "@/lib/agents/workspace-automation-knowledge-constants";
import { createApiClient } from "@/lib/api-client";
import { isApiResponseErrorCode, readApiResponseError } from "@/lib/api-error";
import {
  KnowledgeFiles,
  KnowledgeFilesSaveFirst,
  type KnowledgeFile,
  type KnowledgeFileProblem,
} from "@/packages/automations/adding-knowledge/knowledge-files";

const api = createApiClient();
const NO_FILES: WorkspaceAutomationKnowledgeFileSummary[] = [];
const KNOWLEDGE_FILE_ACCEPT = WORKSPACE_AUTOMATION_KNOWLEDGE_ACCEPT_EXTENSIONS.join(",");

function knowledgeFilesQueryKey(organizationSlug: string, automationId: string) {
  return ["workspace-automation-knowledge-files", organizationSlug, automationId] as const;
}

function knowledgeFileProblem(error: unknown): KnowledgeFileProblem | null {
  if (
    isApiResponseErrorCode(error, "knowledge_file_too_large") ||
    (error instanceof Error && error.message === "knowledge_file_too_large")
  ) {
    return "too_large";
  }
  if (isApiResponseErrorCode(error, "unsupported_knowledge_file")) {
    return "unsupported";
  }
  return isApiResponseErrorCode(error, "knowledge_file_limit_reached") ? "limit_reached" : null;
}

/** Loads, uploads and removes the files of a saved automation. */
export function WorkspaceAutomationKnowledgeFilesPanel({
  automationId,
  disabled,
  organizationSlug,
}: {
  automationId?: string;
  disabled?: boolean;
  organizationSlug: string;
}) {
  return automationId ? (
    <SavedKnowledgeFiles
      automationId={automationId}
      disabled={disabled}
      organizationSlug={organizationSlug}
    />
  ) : (
    <KnowledgeFilesSaveFirst />
  );
}

function SavedKnowledgeFiles({
  automationId,
  disabled,
  organizationSlug,
}: {
  automationId: string;
  disabled?: boolean;
  organizationSlug: string;
}) {
  const queryClient = useQueryClient();
  const queryKey = knowledgeFilesQueryKey(organizationSlug, automationId);

  const filesQuery = useQuery({
    queryKey,
    queryFn: async () => {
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

  const uploadFile = async (file: File) => {
    if (file.size > WORKSPACE_AUTOMATION_KNOWLEDGE_MAX_BYTES) {
      throw new Error("knowledge_file_too_large");
    }
    const formData = new FormData();
    formData.set("file", file);
    const response = await fetch(
      `/api/orgs/${encodeURIComponent(organizationSlug)}/automations/${encodeURIComponent(automationId)}/knowledge-files`,
      { method: "POST", body: formData },
    );
    if (!response.ok) {
      throw await readApiResponseError(response, "Couldn't upload knowledge file");
    }
    const { knowledgeFile } = (await response.json()) as {
      knowledgeFile: WorkspaceAutomationKnowledgeFileSummary;
    };
    await queryClient.invalidateQueries({ queryKey });
    return knowledgeFile;
  };

  const removeFile = async ({ id: knowledgeFileId }: KnowledgeFile) => {
    const response = await api.api.orgs[":organizationSlug"].automations[":automationId"][
      "knowledge-files"
    ][":knowledgeFileId"].$delete({
      param: { organizationSlug, automationId, knowledgeFileId },
    });
    if (!response.ok) {
      throw await readApiResponseError(response, "Couldn't delete knowledge file");
    }
    // Not waited for: the row says "Removed" first, and the list catches up behind it.
    void queryClient.invalidateQueries({ queryKey });
  };

  return (
    <KnowledgeFiles
      files={filesQuery.data ?? NO_FILES}
      status={filesQuery.isLoading ? "loading" : filesQuery.isError ? "failed" : "ready"}
      maxFiles={WORKSPACE_AUTOMATION_KNOWLEDGE_MAX_FILES}
      accept={KNOWLEDGE_FILE_ACCEPT}
      disabled={disabled}
      problemOf={knowledgeFileProblem}
      onUpload={uploadFile}
      onRemove={removeFile}
    />
  );
}
