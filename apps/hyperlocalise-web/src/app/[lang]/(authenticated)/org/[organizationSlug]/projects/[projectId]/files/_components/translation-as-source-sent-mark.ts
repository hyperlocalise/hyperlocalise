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
import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import type {
  TranslationAsSourceReceipt,
  TranslationAsSourceSend,
} from "@/packages/files/browsing-files/sent-files";

/**
 * Whether the Files page marks sent and received files: in projects that store their own files,
 * on the default branch only, since sends go between default branches.
 */
export function showsTranslationSourceMarks(projectId: string, branch: string | null): boolean {
  return (
    !parseProviderProjectId(projectId) &&
    resolvedProjectBranchName(branch) === DEFAULT_PROJECT_BRANCH_NAME
  );
}

export function translationAsSourceReceiptsQueryKey(organizationSlug: string, projectId: string) {
  return ["project-translation-source-received", organizationSlug, projectId] as const;
}

/** The project's files sent here from another project, by path. */
export async function fetchTranslationAsSourceReceipts(
  organizationSlug: string,
  projectId: string,
): Promise<Map<string, TranslationAsSourceReceipt>> {
  const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files[
    "translation-source"
  ].received.$get({ param: { organizationSlug, projectId } });
  if (response.status !== 200) {
    throw await readApiResponseError(response, "Couldn't load received files");
  }
  const body = await response.json();
  return new Map(body.received.map((receipt) => [receipt.sourcePath, receipt]));
}

export function translationAsSourceSendsQueryKey(organizationSlug: string, projectId: string) {
  return ["project-translation-source-sends", organizationSlug, projectId] as const;
}

/** The project's files that were sent to another project, by path. */
export async function fetchTranslationAsSourceSends(
  organizationSlug: string,
  projectId: string,
): Promise<Map<string, TranslationAsSourceSend[]>> {
  const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files[
    "translation-source"
  ].sent.$get({ param: { organizationSlug, projectId } });
  if (response.status !== 200) {
    throw await readApiResponseError(response, "Couldn't load sent files");
  }
  const body = await response.json();
  const sendsByPath = new Map<string, TranslationAsSourceSend[]>();
  for (const send of body.sends) {
    sendsByPath.set(send.sourcePath, [...(sendsByPath.get(send.sourcePath) ?? []), send]);
  }
  return sendsByPath;
}
