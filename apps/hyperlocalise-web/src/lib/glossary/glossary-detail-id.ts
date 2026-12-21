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
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import { isQueryableNativeGlossaryId } from "@/lib/glossary/glossary-persisted-id";
import { parseLiveProviderGlossaryId } from "@/lib/providers/jobs/tms-provider-resource-id";

/**
 * The glossary id in a page's route segment. A live TMS id such as `crowdin:glossary:42` can still
 * be percent-encoded there when the page is opened or reloaded directly, and go-svc would not
 * recognise `crowdin%3Aglossary%3A42`.
 */
export function decodeGlossaryRouteId(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function glossaryUsesNativeDetailPage(
  glossaryId: string,
  source?: "native" | "external_tms" | null,
) {
  if (parseLiveProviderGlossaryId(glossaryId)) {
    return false;
  }
  if (source === "native") {
    return true;
  }
  return isQueryableNativeGlossaryId(glossaryId);
}

export function resolveGlossaryDetailId(input: {
  glossaryId: string;
  providerKind?: ExternalTmsProviderKind | null;
  externalResourceId?: string | null;
}): string {
  const liveId = parseLiveProviderGlossaryId(input.glossaryId);
  if (liveId?.providerKind === "crowdin") {
    return input.glossaryId;
  }

  if (input.providerKind === "crowdin") {
    const externalGlossaryId = input.externalResourceId ?? input.glossaryId;
    return `crowdin:glossary:${externalGlossaryId}`;
  }

  return input.glossaryId;
}

export function buildGlossaryDetailUrl(input: {
  organizationSlug: string;
  glossaryId: string;
  providerKind?: ExternalTmsProviderKind | null;
  externalResourceId?: string | null;
}): string {
  const detailId = resolveGlossaryDetailId({
    glossaryId: input.glossaryId,
    providerKind: input.providerKind,
    externalResourceId: input.externalResourceId,
  });
  return `/org/${input.organizationSlug}/glossaries/${detailId}`;
}

export function buildGlossaryConceptDetailUrl(input: {
  organizationSlug: string;
  glossaryId: string;
  conceptId: string;
  providerKind?: ExternalTmsProviderKind | null;
  externalResourceId?: string | null;
}): string {
  return `${buildGlossaryDetailUrl(input)}/concepts/${encodeURIComponent(input.conceptId)}`;
}

/** @deprecated Use {@link buildGlossaryDetailUrl} with providerKind crowdin. */
export function buildCrowdinGlossaryConcordanceUrl(input: {
  organizationSlug: string;
  glossaryId: string;
  externalResourceId?: string | null;
}): string {
  return buildGlossaryDetailUrl({
    organizationSlug: input.organizationSlug,
    glossaryId: input.glossaryId,
    providerKind: "crowdin",
    externalResourceId: input.externalResourceId,
  });
}
