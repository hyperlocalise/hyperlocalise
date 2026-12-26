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
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import type {
  TmsGlossaryMatch,
  TmsMatchSearch,
  TmsMatchSearchRequest,
  TmsMemoryMatch,
} from "@/lib/go-svc/go-svc-tms-api";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { toCrowdinGlossaryLanguageId } from "@/lib/providers/adapters/crowdin/crowdin-glossary-language";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";

/**
 * Looks up a source text in a connected TMS's glossaries and translation memories. go-svc talks
 * to the TMS; the callers check access.
 */

export type TmsMatchQuery = {
  organizationId: string;
  credential: { id: string; providerKind: ExternalTmsProviderKind };
  actorUserId?: string | null;
  sourceLocale: string;
  targetLocale: string;
  /** Only Crowdin looks up more than one. */
  expressions: string[];
  signal?: AbortSignal;
};

async function searchTmsMatches<T>(
  search: TmsMatchSearch,
  query: TmsMatchQuery,
  fields: Pick<
    TmsMatchSearchRequest,
    "externalProjectId" | "externalMemoryId" | "externalJobId" | "checkTranslatable" | "limit"
  >,
): Promise<Result<T[], TmsProviderLiveError>> {
  const languageId = (locale: string) =>
    query.credential.providerKind === "crowdin" ? toCrowdinGlossaryLanguageId(locale) : locale;

  try {
    const { matches } = await createGoSvcServerClient().tms.searchMatches<T>(
      search,
      {
        organizationId: query.organizationId,
        providerKind: query.credential.providerKind,
        credentialId: query.credential.id,
        actorUserId: query.actorUserId ?? undefined,
        expressions: query.expressions,
        sourceLanguage: languageId(query.sourceLocale),
        targetLanguage: languageId(query.targetLocale),
        ...fields,
      },
      { signal: query.signal },
    );
    return ok(matches);
  } catch (error) {
    if (error instanceof GoSvcClientError) {
      const message =
        error.code === "tms_not_connected"
          ? "Connect your TMS account in Integrations, then try again."
          : error.message;
      return err(new TmsProviderLiveError(error.code, message));
    }
    throw error;
  }
}

/** Crowdin and Lokalise only. With no project, it searches every glossary of a Crowdin account. */
export function searchTmsGlossary(
  query: TmsMatchQuery & {
    externalProjectId?: string;
    /** Asks Crowdin which concepts are kept untranslated, one request for each concept. */
    checkTranslatable?: boolean;
  },
): Promise<Result<TmsGlossaryMatch[], TmsProviderLiveError>> {
  return searchTmsMatches("glossary", query, {
    externalProjectId: query.externalProjectId,
    checkTranslatable: query.checkTranslatable,
  });
}

export function searchTmsMemory(
  query: TmsMatchQuery & {
    externalProjectId: string;
    /** Narrows the search to one memory. Smartling needs it. */
    externalMemoryId?: string;
    /** Phrase needs it: it searches the memories of a job. */
    externalJobId?: string;
    limit: number;
  },
): Promise<Result<TmsMemoryMatch[], TmsProviderLiveError>> {
  return searchTmsMatches("memory", query, {
    externalProjectId: query.externalProjectId,
    externalMemoryId: query.externalMemoryId,
    externalJobId: query.externalJobId,
    limit: query.limit,
  });
}
