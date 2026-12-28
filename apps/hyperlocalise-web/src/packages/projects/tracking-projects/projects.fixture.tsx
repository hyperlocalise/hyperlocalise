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
import type { ProjectListLinks, ProjectListRow } from "./project-list";

export function createProjectListRow(overrides: Partial<ProjectListRow> = {}): ProjectListRow {
  return {
    id: "project_native",
    name: "Hyperlocalise Web",
    key: "HW",
    identifier: "HW",
    description: "No description",
    descriptionValue: "",
    translationContext: "No translation context",
    translationContextValue: "",
    created: "2026-04-29T09:00:00.000Z",
    updated: "2026-04-30T09:00:00.000Z",
    source: "native",
    externalProviderKind: null,
    externalProjectId: null,
    sourceLocale: "en",
    targetLocales: ["vi"],
    externalProjectUrl: null,
    isActive: true,
    logoUrl: null,
    lastActivityAt: "2026-04-30T09:00:00.000Z",
    lastSyncedAt: null,
    lastSyncErrorAt: null,
    lastSyncErrorMessage: null,
    openJobCount: 0,
    ...overrides,
  };
}

export const nativeProjectsFixture: ProjectListRow[] = [
  createProjectListRow({
    id: "marketing",
    name: "Marketing Site",
    descriptionValue: "Web copy & landing pages",
    targetLocales: ["fr", "de", "vi", "zh", "ja", "es"],
    openJobCount: 2,
  }),
  createProjectListRow({
    id: "docs",
    name: "Product Docs",
    descriptionValue: "Developer documentation",
    targetLocales: ["fr", "de", "vi", "zh"],
    openJobCount: 1,
    dueAt: "2031-03-15T12:59:59.000Z",
  }),
];

export const tmsProjectsFixture: ProjectListRow[] = [
  createProjectListRow({
    id: "mobile",
    name: "Mobile App",
    descriptionValue: "iOS & Android strings",
    source: "external_tms",
    externalProviderKind: "crowdin",
    externalProjectUrl: "https://crowdin.example/project",
    targetLocales: ["fr", "de", "vi", "zh", "ja", "es", "ko", "pt", "it", "nl", "ar", "th"],
    openJobCount: 3,
    lastActivityAt: "2026-04-30T03:20:00.000Z",
  }),
];

/** Stops a click, so a story doesn't leave its page. */
const stay = (event: { preventDefault: () => void }) => event.preventDefault();

export const projectLinksFixture: ProjectListLinks = {
  project: ({ projectId, prefetch: _prefetch, onClick, ...link }) => (
    <a
      href={`/org/acme/projects/${projectId}`}
      onClick={(event) => {
        stay(event);
        onClick?.(event);
      }}
      {...link}
    />
  ),
  jobs: ({ projectId, prefetch: _prefetch, ...link }) => (
    <a href={`/org/acme/projects/${projectId}/jobs`} onClick={stay} {...link} />
  ),
  integrations: <a href="/org/acme/integrations" onClick={stay} />,
};
