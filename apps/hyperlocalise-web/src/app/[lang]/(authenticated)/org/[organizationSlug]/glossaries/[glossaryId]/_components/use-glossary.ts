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
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { GlossaryResponse } from "@/lib/glossary/glossary-api.schema";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { getLocaleLabel } from "@/lib/i18n/locales";

import { glossaryUsesNativeDetailPage } from "@/lib/glossary/glossary-detail-id";

import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";

function isNotFoundError(error: Error | null) {
  const cause = error?.cause ?? error;
  return cause instanceof GoSvcClientError && cause.status === 404;
}

export function useGlossary({
  organizationSlug,
  glossaryId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  canManageGlossaries: boolean;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const glossaryQuery = useQuery({
    queryKey: ["glossary", organizationSlug, glossaryId],
    queryFn: async () => {
      try {
        return (await goSvcClient.glossary.get(organizationSlug, glossaryId)) as GlossaryResponse;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadGlossaryFailed)), {
          cause: error,
        });
      }
    },
  });
  const glossary = glossaryQuery.data?.glossary;
  // A glossary that does not exist is a 404. Any other failure, such as a TMS that is down or
  // slow, is a load error the person can retry, not a missing glossary.
  const glossaryNotFound = isNotFoundError(glossaryQuery.error);
  const glossaryLoadFailed = glossaryQuery.isError && !glossaryNotFound;
  const isNative = glossary?.source === "native";
  // TMS glossaries are read-only: the API refuses every write to them.
  const canManage = canManageGlossaries && isNative;
  const canContribute = isNative && (canManage || (glossaryQuery.data?.canContribute ?? false));
  const canReview = canManage && (glossaryQuery.data?.canReview ?? true);
  const canPropose = isNative && (glossaryQuery.data?.canPropose ?? canContribute);
  const usesNativeDetail = glossaryUsesNativeDetailPage(glossaryId, glossary?.source);
  const isLiveCrowdin =
    glossary?.source === "external_tms" && glossary.externalProviderKind === "crowdin";
  const isConceptGlossary = Boolean(usesNativeDetail || isLiveCrowdin);
  const sourceLanguage = glossary?.languages.find((language) => language.isSource) ?? {
    locale: glossary?.sourceLocale ?? "",
    name: getLocaleLabel(glossary?.sourceLocale ?? ""),
    isSource: true,
  };
  return {
    glossaryQuery,
    glossary,
    glossaryLoadFailed,
    canManage,
    canContribute,
    canReview,
    canPropose,
    proposalCount: glossaryQuery.data?.proposalCount ?? 0,
    missingRequiredLocaleCount: glossaryQuery.data?.missingRequiredLocaleCount ?? 0,
    isNative,
    usesNativeDetail,
    isLiveCrowdin,
    isConceptGlossary,
    sourceLanguage,
  };
}
