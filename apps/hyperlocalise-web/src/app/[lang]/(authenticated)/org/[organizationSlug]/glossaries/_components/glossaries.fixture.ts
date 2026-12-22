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
import { createIntl } from "react-intl";

import type { GlossaryRecord } from "@/lib/glossary/glossary-api.schema";

import {
  buildProjectIdByExternalKey,
  mapGlossaryToListRow,
  type GlossaryListRow,
} from "./glossary-list";

const intl = createIntl({ locale: "en", messages: {} });
const fixedNow = "2026-06-07T12:00:00.000Z";

const projectMap = buildProjectIdByExternalKey([
  {
    id: "project-1",
    externalProviderKind: "phrase",
    externalProjectId: "phrase-project-9",
  },
]);

function createApiGlossary(overrides: Partial<GlossaryRecord> = {}): GlossaryRecord {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    organizationId: "org-1",
    createdByUserId: null,
    name: "Product UI",
    description: "Core product terminology",
    sourceLocale: "en-US",
    targetLocale: null,
    status: "active",
    source: "native",
    controlLevel: "org",
    teamId: null,
    externalProviderKind: null,
    externalProjectId: null,
    externalResourceType: null,
    externalGlossaryId: null,
    localeCoverage: ["en-US", "vi-VN"],
    languages: [
      { locale: "en-US", name: "American English", isSource: true },
      { locale: "vi-VN", name: "Vietnamese (Vietnam)", isSource: false },
    ],
    termCount: 120,
    syncState: null,
    termCapabilities: { preferredTerms: true, forbiddenTerms: true },
    externalUrl: null,
    lastSyncedAt: null,
    lastSyncErrorAt: null,
    lastSyncErrorMessage: null,
    createdAt: fixedNow,
    updatedAt: fixedNow,
    ...overrides,
  };
}

export function createGlossaryListRow(overrides: Partial<GlossaryListRow> = {}): GlossaryListRow {
  return {
    ...mapGlossaryToListRow(createApiGlossary(), projectMap, intl),
    ...overrides,
  };
}

export const glossariesFixture: GlossaryListRow[] = [
  createGlossaryListRow(),
  mapGlossaryToListRow(
    createApiGlossary({
      id: "44444444-4444-4444-8444-444444444444",
      name: "Product team terms",
      description: "Team terminology for the product squad",
      controlLevel: "team",
      teamId: "team-product-1",
      teamName: "Product",
      localeCoverage: ["en-US"],
      languages: [{ locale: "en-US", name: "American English", isSource: true }],
      termCount: 18,
    }),
    projectMap,
    intl,
  ),
  mapGlossaryToListRow(
    createApiGlossary({
      id: "22222222-2222-4222-8222-222222222222",
      name: "Phrase Term Base",
      description: "Marketing terminology",
      source: "external_tms",
      externalProviderKind: "phrase",
      externalProjectId: "phrase-project-9",
      externalResourceType: "term_base",
      externalGlossaryId: "tb-42",
      localeCoverage: ["en-US", "fr-FR", "de-DE", "es-ES"],
      termCount: 4_200,
      syncState: "synced",
      externalUrl: "https://phrase.com/tb/42",
      lastSyncedAt: "2026-05-20T12:00:00.000Z",
    }),
    projectMap,
    intl,
  ),
  mapGlossaryToListRow(
    createApiGlossary({
      id: "33333333-3333-4333-8333-333333333333",
      name: "Crowdin Glossary",
      description: "",
      source: "external_tms",
      externalProviderKind: "crowdin",
      externalProjectId: "crowdin-project-1",
      externalResourceType: "glossary",
      externalGlossaryId: "gl-99",
      localeCoverage: ["en-US", "de-DE"],
      termCount: 85,
      syncState: "error",
      lastSyncErrorAt: "2026-05-19T08:00:00.000Z",
      lastSyncErrorMessage: "Provider API rate limit exceeded",
    }),
    projectMap,
    intl,
  ),
];

export function createEmptyGlossaryFormFixture() {
  return {
    name: "",
    description: "",
    sourceLocale: "en-US",
    projectIds: [],
  };
}
