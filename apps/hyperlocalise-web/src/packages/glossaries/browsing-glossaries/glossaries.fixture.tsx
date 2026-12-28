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
import type { GlossaryCreateForm, GlossaryListLinks, GlossaryListRow } from "./glossary-list";

const fixedNow = "2026-06-07T12:00:00.000Z";

export function createGlossaryListRow(overrides: Partial<GlossaryListRow> = {}): GlossaryListRow {
  const id = overrides.id ?? "11111111-1111-4111-8111-111111111111";
  return {
    id,
    detailId: id,
    icon: null,
    name: "Product UI",
    description: "Core product terminology",
    source: "native",
    externalProviderKind: null,
    externalUrl: null,
    sourceLocale: "en-US",
    localeCoverage: ["en-US", "vi-VN"],
    termCountLabel: "120",
    projectCount: 0,
    externalProjectId: null,
    externalProjectName: null,
    projectLinkId: null,
    updatedBy: null,
    createdAtIso: fixedNow,
    updatedAtIso: fixedNow,
    ...overrides,
  };
}

export const glossariesFixture: GlossaryListRow[] = [
  createGlossaryListRow(),
  createGlossaryListRow({
    id: "44444444-4444-4444-8444-444444444444",
    name: "Product team terms",
    description: "Team terminology for the product squad",
    icon: { type: "icon", name: "rocket", color: "mint" },
    localeCoverage: ["en-US"],
    termCountLabel: "18",
  }),
  createGlossaryListRow({
    id: "22222222-2222-4222-8222-222222222222",
    name: "Phrase Term Base",
    description: "Marketing terminology",
    source: "external_tms",
    externalProviderKind: "phrase",
    externalProjectId: "phrase-project-9",
    externalUrl: "https://phrase.com/tb/42",
    localeCoverage: ["en-US", "fr-FR", "de-DE", "es-ES"],
    termCountLabel: "4.2k",
    projectLinkId: "project-1",
    updatedBy: "External TMS sync",
  }),
  createGlossaryListRow({
    id: "33333333-3333-4333-8333-333333333333",
    name: "Crowdin Glossary",
    description: "No description",
    source: "external_tms",
    externalProviderKind: "crowdin",
    externalProjectId: "crowdin-project-1",
    localeCoverage: ["en-US", "de-DE"],
    termCountLabel: "85",
    updatedBy: "External TMS sync",
  }),
];

export const glossaryLinksFixture: GlossaryListLinks = {
  glossary: ({ glossaryId, children }) => (
    <a href={`/org/acme/glossaries/${glossaryId}`}>{children}</a>
  ),
  project: (projectId) => <a href={`/org/acme/projects/${projectId}`} />,
  integrations: <a href="/org/acme/integrations" />,
};

export function createEmptyGlossaryFormFixture(): GlossaryCreateForm {
  return {
    name: "",
    description: "",
    sourceLocale: "en-US",
    projectIds: [],
  };
}
