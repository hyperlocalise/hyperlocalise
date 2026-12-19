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
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { getLocaleLabel } from "@/lib/i18n/locales";

import { glossaryUsesNativeDetailPage } from "@/lib/glossary/glossary-detail-id";

import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";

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
  const isNative = glossary?.source === "native";
  // TMS glossaries are read-only: the API refuses every write to them.
  const canManage = canManageGlossaries && isNative;
  const canContribute = isNative && (canManage || (glossaryQuery.data?.canContribute ?? false));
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
    canManage,
    canContribute,
    isNative,
    usesNativeDetail,
    isLiveCrowdin,
    isConceptGlossary,
    sourceLanguage,
  };
}
