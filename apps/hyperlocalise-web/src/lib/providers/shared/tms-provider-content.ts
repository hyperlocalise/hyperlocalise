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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { TmsJobTranslation } from "@/lib/go-svc/go-svc-tms-api";
import { isErr, type Result } from "@/lib/primitives/result/results";

import { crowdinAuth } from "@/lib/providers/adapters/crowdin/crowdin-auth";
import {
  getPhraseUserConnection,
  resolvePhraseUserConnectionSecretMaterial,
} from "@/lib/providers/adapters/phrase/phrase-auth";
import { lokaliseAuth } from "@/lib/providers/adapters/lokalise/lokalise-auth";
import {
  crowdinUsesPerUserAuth,
  OAUTH_AUTH_MODE,
  resolveExternalTmsSecretMaterial,
  type ExternalTmsCredential,
  type ExternalTmsProviderKind,
} from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import type { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";
import {
  readTmsProviderLiveJobContent,
  saveTmsProviderLiveJobTranslations,
} from "@/lib/providers/jobs/tms-provider-live-job-content";
import { encodeProviderJobId } from "@/lib/providers/jobs/tms-provider-resource-id";
import type {
  ExternalTmsContentSyncFailure,
  ExternalTmsTaskContent,
} from "@/lib/providers/jobs/tms-provider-types";

/** Translations saved in one request, which must fit go-svc's time limit. */
const SAVE_CHUNK_SIZE = 200;

export type ExternalTmsContentPullResult = {
  runId: string;
  content: ExternalTmsTaskContent;
  counts: {
    unitsDiscovered: number;
    translationsDiscovered: number;
    approvedTranslations: number;
  };
  failures: ExternalTmsContentSyncFailure[];
};

export type ExternalTmsTranslationPushResult = {
  runId: string;
  status: "succeeded" | "failed";
  counts: {
    translationsRequested: number;
    translationsUploaded: number;
    translationsFailed: number;
  };
  failures: ExternalTmsContentSyncFailure[];
};

export type ExternalTmsJobInput = {
  organizationId: string;
  projectId: string;
  providerKind: ExternalTmsProviderKind;
  externalJobId: string;
  actorUserId?: string | null;
};

/** Reads a job's strings and translations. Throws when the TMS can't be read. */
export async function pullExternalTmsTaskContent(
  input: ExternalTmsJobInput,
): Promise<ExternalTmsContentPullResult> {
  const jobId = await loadEncodedJobId(input);
  const content = unwrapJobResult(
    await readTmsProviderLiveJobContent(input.organizationId, jobId, input),
  );
  const translations = content.units.flatMap((unit) => unit.translations);

  return {
    runId: `direct_${randomUUID()}`,
    content,
    counts: {
      unitsDiscovered: content.units.length,
      translationsDiscovered: translations.length,
      approvedTranslations: translations.filter((translation) => translation.isApproved).length,
    },
    failures: [],
  };
}

/** Saves reviewed translations. Throws when nothing was saved. */
export async function pushExternalTmsTranslations(
  input: ExternalTmsJobInput & { translations: TmsJobTranslation[] },
): Promise<ExternalTmsTranslationPushResult> {
  const jobId = await loadEncodedJobId(input);
  const failures: ExternalTmsContentSyncFailure[] = [];

  for (let index = 0; index < input.translations.length; index += SAVE_CHUNK_SIZE) {
    const translations = input.translations.slice(index, index + SAVE_CHUNK_SIZE);
    const result = await saveTmsProviderLiveJobTranslations(
      input.organizationId,
      jobId,
      translations,
      input,
    );
    if (index === 0) {
      failures.push(...unwrapJobResult(result));
      continue;
    }
    if (isErr(result) || !result.value) {
      const message = isErr(result) ? result.error.message : JOB_NOT_FOUND_MESSAGE;
      failures.push(
        ...translations.map(({ externalStringId, locale }) => ({
          externalStringId,
          locale,
          message,
        })),
      );
      continue;
    }
    failures.push(...result.value);
  }

  return {
    runId: `direct_${randomUUID()}`,
    status: failures.length > 0 ? "failed" : "succeeded",
    counts: {
      translationsRequested: input.translations.length,
      translationsUploaded: input.translations.length - failures.length,
      translationsFailed: failures.length,
    },
    failures,
  };
}

export const JOB_NOT_FOUND_MESSAGE = "The job was not found in the connected TMS.";

export function unwrapJobResult<T>(result: Result<T | null, TmsProviderLiveError>): T {
  if (isErr(result)) {
    throw result.error;
  }
  if (!result.value) {
    throw new Error(JOB_NOT_FOUND_MESSAGE);
  }
  return result.value;
}

export async function resolveExternalTmsSecretMaterialForActor(input: {
  credential: ExternalTmsCredential;
  organizationId: string;
  actorUserId?: string | null;
}) {
  if (
    !(
      input.credential.providerKind === "crowdin" &&
      crowdinUsesPerUserAuth(input.credential.authMode)
    ) &&
    !(
      input.credential.providerKind === "phrase" && input.credential.authMode === OAUTH_AUTH_MODE
    ) &&
    !(input.credential.providerKind === "lokalise" && input.credential.authMode === OAUTH_AUTH_MODE)
  ) {
    return resolveExternalTmsSecretMaterial({ credential: input.credential });
  }

  if (!input.actorUserId) {
    throw new Error(`${input.credential.providerKind}_user_connection_required`);
  }

  if (input.credential.providerKind === "phrase") {
    const connection = await getPhraseUserConnection({
      organizationId: input.organizationId,
      userId: input.actorUserId,
    });
    if (!connection) {
      throw new Error("phrase_user_connection_required");
    }

    return resolvePhraseUserConnectionSecretMaterial({
      connection,
      baseUrl: input.credential.baseUrl,
    });
  }

  if (input.credential.providerKind === "lokalise") {
    const connection = await lokaliseAuth.getUserConnection({
      organizationId: input.organizationId,
      userId: input.actorUserId,
    });
    if (!connection) {
      throw new Error("lokalise_user_connection_required");
    }

    return lokaliseAuth.resolveUserConnectionSecretMaterial({ connection });
  }

  const connection = await crowdinAuth.getUserConnection({
    organizationId: input.organizationId,
    userId: input.actorUserId,
  });
  if (!connection) {
    throw new Error("crowdin_user_connection_required");
  }

  return crowdinAuth.resolveUserConnectionSecretMaterial({
    connection,
    authMode: input.credential.authMode ?? OAUTH_AUTH_MODE,
  });
}

export async function loadEncodedJobId(input: ExternalTmsJobInput) {
  const [project] = await db
    .select({ externalProjectId: schema.projects.externalProjectId })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.externalProviderKind, input.providerKind),
        eq(schema.projects.source, "external_tms"),
      ),
    )
    .limit(1);

  if (!project?.externalProjectId) {
    throw new Error("external_tms_project_not_found");
  }

  return encodeProviderJobId({
    providerKind: input.providerKind,
    externalProjectId: project.externalProjectId,
    externalJobId: input.externalJobId,
  });
}
