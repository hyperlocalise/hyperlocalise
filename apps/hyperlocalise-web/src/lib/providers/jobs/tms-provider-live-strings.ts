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
import type {
  ProjectFileContentEditorComment,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import type { TmsStringAction, TmsStringActionRequest } from "@/lib/go-svc/go-svc-tms-api";
import { getActiveOrganizationExternalTmsProviderCredentialRow } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";

/**
 * Single strings of a connected TMS project, for the content editor. go-svc talks to the TMS; the
 * callers check access.
 */

type ActorOptions = { actorUserId?: string | null };

type StringFile = {
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
};

const TMS_FILE_NOT_FOUND_CODE = "tms_file_not_found";
const TMS_STRING_NOT_FOUND_CODE = "cat_segment_not_found";

function hasCode(error: unknown, ...codes: string[]) {
  return error instanceof TmsProviderLiveError && codes.includes(error.code);
}

async function runTmsStringAction<T>(
  organizationId: string,
  action: TmsStringAction,
  fields: Omit<
    TmsStringActionRequest,
    "organizationId" | "providerKind" | "credentialId" | "actorUserId"
  >,
  options?: ActorOptions,
): Promise<T> {
  const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(organizationId);
  if (!credential) {
    throw new TmsProviderLiveError("no_active_tms_provider", "No external TMS is connected.");
  }

  try {
    return await createGoSvcServerClient().tms.runStringAction<T>(action, {
      organizationId,
      providerKind: credential.providerKind,
      credentialId: credential.id,
      actorUserId: options?.actorUserId ?? undefined,
      ...fields,
    });
  } catch (error) {
    if (error instanceof GoSvcClientError) {
      throw new TmsProviderLiveError(error.code, error.message);
    }
    throw error;
  }
}

/** Null when the string has no translation yet. */
export async function getTmsProviderLiveCatSegmentTarget(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  targetLocale: string,
  externalStringId: string,
  options?: ActorOptions & StringFile,
): Promise<ProjectFileContentEditorTranslation | null | "not_found"> {
  try {
    const { translation } = await runTmsStringAction<{
      translation: ProjectFileContentEditorTranslation | null;
    }>(
      organizationId,
      "translation",
      {
        externalProjectId,
        sourcePath,
        targetLocale,
        externalStringId,
        externalResourceId: options?.externalResourceId ?? undefined,
        resourceType: options?.resourceType,
      },
      options,
    );
    return translation;
  } catch (error) {
    if (hasCode(error, TMS_FILE_NOT_FOUND_CODE, TMS_STRING_NOT_FOUND_CODE)) {
      return "not_found";
    }
    throw error;
  }
}

export async function getTmsProviderLiveCatSegmentComments(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  targetLocale: string,
  externalStringId: string,
  options?: ActorOptions & StringFile,
): Promise<ProjectFileContentEditorComment[]> {
  try {
    const { comments } = await runTmsStringAction<{ comments: ProjectFileContentEditorComment[] }>(
      organizationId,
      "comments",
      {
        externalProjectId,
        sourcePath,
        targetLocale,
        externalStringId,
        externalResourceId: options?.externalResourceId ?? undefined,
        resourceType: options?.resourceType,
      },
      options,
    );
    return comments;
  } catch (error) {
    if (hasCode(error, TMS_FILE_NOT_FOUND_CODE)) {
      return [];
    }
    throw error;
  }
}

/** Null when the TMS has no such file. */
export async function saveTmsProviderLiveCatTranslation(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  input: {
    targetLocale: string;
    externalStringId: string;
    text: string;
    externalResourceId?: string | null;
  },
  options?: ActorOptions,
): Promise<ProjectFileContentEditorTranslation | null> {
  try {
    const { translation } = await runTmsStringAction<{
      translation: ProjectFileContentEditorTranslation;
    }>(
      organizationId,
      "save-translation",
      {
        externalProjectId,
        sourcePath,
        ...input,
        externalResourceId: input.externalResourceId ?? undefined,
      },
      options,
    );
    return translation;
  } catch (error) {
    if (hasCode(error, TMS_FILE_NOT_FOUND_CODE)) {
      return null;
    }
    throw error;
  }
}

export async function setTmsProviderLiveCatStringsHidden(
  organizationId: string,
  externalProjectId: string,
  input: {
    externalStringIds: string[];
    isHidden: boolean;
  },
  options?: ActorOptions,
): Promise<{ updatedCount: number; isHidden: boolean }> {
  const { updatedCount } = await runTmsStringAction<{ updatedCount: number }>(
    organizationId,
    "set-hidden",
    { externalProjectId, ...input },
    options,
  );
  return { updatedCount, isHidden: input.isHidden };
}

/** Null when the TMS has no such file. */
export async function saveTmsProviderLiveCatComment(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  input: {
    targetLocale: string;
    externalStringId: string;
    text: string;
    externalResourceId?: string | null;
    type?: "comment" | "issue";
    issueType?: string;
  },
  options?: ActorOptions,
): Promise<ProjectFileContentEditorComment | null> {
  const { type, externalResourceId, ...fields } = input;
  try {
    const { comment } = await runTmsStringAction<{ comment: ProjectFileContentEditorComment }>(
      organizationId,
      "add-comment",
      {
        externalProjectId,
        sourcePath,
        ...fields,
        externalResourceId: externalResourceId ?? undefined,
        commentType: type,
      },
      options,
    );
    return comment;
  } catch (error) {
    if (hasCode(error, TMS_FILE_NOT_FOUND_CODE)) {
      return null;
    }
    throw error;
  }
}

export async function resolveTmsProviderLiveCatComment(
  organizationId: string,
  externalProjectId: string,
  externalCommentId: string,
  options?: ActorOptions,
): Promise<ProjectFileContentEditorComment> {
  const { comment } = await runTmsStringAction<{ comment: ProjectFileContentEditorComment }>(
    organizationId,
    "resolve-comment",
    { externalProjectId, externalCommentId },
    options,
  );
  return comment;
}
