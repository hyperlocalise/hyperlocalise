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
import type { ContentSource, ProjectSources } from "./content-source";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const HOUR = 60;
const DAY = 24 * HOUR;

const source = (values: Partial<ContentSource> & Pick<ContentSource, "id" | "name">) =>
  ({
    setUpIn: "automation",
    targetId: values.id,
    service: "github",
    resource: null,
    branch: null,
    serviceFolder: null,
    projectFolder: null,
    fileCount: null,
    bringsIn: true,
    sendsBack: true,
    trigger: "manual",
    alsoOnPush: false,
    nextRunAt: null,
    newContent: "ai",
    status: "synced",
    cause: null,
    filesSkipped: null,
    lastSyncedAt: ago(5),
    ...values,
  }) satisfies ContentSource;

/** A busy project, fed from every kind of place. */
export const busyProject: ProjectSources = {
  newContent: "ai",
  sources: [
    source({
      id: "sync",
      setUpIn: "sync",
      service: "gitlab",
      name: "acme/storefront",
      branch: "main",
      serviceFolder: "locales",
      projectFolder: "storefront",
      fileCount: 38,
      trigger: "daily",
      nextRunAt: ago(-9 * HOUR),
      lastSyncedAt: ago(4),
    }),
    source({
      id: "ios",
      setUpIn: "github_integration",
      name: "acme/ios-app",
      branch: "main, release/*",
      projectFolder: "ios",
      fileCount: 12,
      trigger: "push",
      status: "running",
      lastSyncedAt: ago(2 * HOUR),
    }),
    source({
      id: "contentful",
      service: "contentful",
      name: "Translate the marketing site",
      trigger: "service_change",
      lastSyncedAt: ago(22),
    }),
    source({
      id: "contentful-sync",
      setUpIn: "sync",
      service: "contentful",
      name: "Marketing site",
      projectFolder: "contentful/Marketing-site",
      fileCount: 217,
      trigger: "publish",
      lastSyncedAt: ago(9),
    }),
    source({
      id: "zendesk",
      setUpIn: "sync",
      service: "zendesk",
      name: "Help center articles",
      projectFolder: "help",
      fileCount: 96,
      trigger: "daily",
      newContent: "job",
      status: "failed",
      cause: "sign_in_expired",
      lastSyncedAt: ago(DAY),
    }),
    source({
      id: "notion",
      service: "notion",
      name: "Release notes",
      projectFolder: "releases",
      fileCount: 31,
      status: "paused",
      lastSyncedAt: ago(3 * DAY),
    }),
    source({
      id: "legal",
      setUpIn: "sync",
      service: "bitbucket",
      name: "acme/legal",
      branch: "main",
      serviceFolder: "docs",
      projectFolder: "legal",
      fileCount: 7,
      trigger: "daily",
      nextRunAt: ago(-9 * HOUR),
      status: "needs_look",
      filesSkipped: 2,
      lastSyncedAt: ago(5 * DAY),
    }),
    source({
      id: "workflow",
      setUpIn: "workflow",
      service: "bitbucket",
      name: "Nightly app texts",
      resource: "acme/app",
      branch: "main",
      serviceFolder: "docs",
      projectFolder: "app",
      fileCount: 4,
      trigger: "weekly",
      nextRunAt: ago(-2 * DAY),
      status: "failed",
      lastSyncedAt: ago(2 * DAY),
    }),
  ],
  files: [
    {
      origin: "uploads",
      fileCount: 17,
      peopleCount: 4,
      apiKeyNames: [],
      projectFolder: null,
      lastAddedAt: ago(2 * HOUR),
    },
    {
      origin: "figma",
      fileCount: 9,
      peopleCount: 2,
      apiKeyNames: [],
      projectFolder: "figma",
      lastAddedAt: ago(DAY),
    },
    {
      origin: "api",
      fileCount: 6,
      peopleCount: 0,
      apiKeyNames: ["Release pipeline", "Android build"],
      projectFolder: "android",
      lastAddedAt: ago(5 * HOUR),
    },
  ],
};

/** Long names, a source that only sends, one that never ran, and every other origin. */
export const unusualProject: ProjectSources = {
  newContent: "wait",
  sources: [
    source({
      id: "long",
      name: "acme-international-holdings/customer-facing-storefront-monorepo-2026",
      branch: "feature/internationalisation-of-the-checkout-and-returns-flow",
      projectFolder: "customer-facing/storefront/packages/checkout/src/locales",
      fileCount: 1240,
      trigger: "push",
      newContent: "workflow",
      status: "never",
      lastSyncedAt: null,
    }),
    source({
      id: "send-only",
      setUpIn: "github_integration",
      name: "acme/web",
      bringsIn: false,
      trigger: "hourly",
      status: "skipped",
    }),
    source({
      id: "import-only",
      service: "google_drive",
      name: "Contracts",
      sendsBack: false,
      trigger: "file_added",
      newContent: "wait",
    }),
    source({
      id: "never-worked",
      setUpIn: "sync",
      name: "acme/docs",
      trigger: "daily",
      status: "failed",
      cause: "folder_not_found",
      lastSyncedAt: null,
    }),
    source({
      id: "partly",
      setUpIn: "sync",
      service: "contentful",
      name: "Campaigns",
      trigger: "publish",
      status: "needs_look",
    }),
    source({ id: "chat", service: "hubspot", name: "Newsletter", trigger: "chat" }),
    source({
      id: "other",
      service: "bitbucket",
      name: "Webhook sync",
      setUpIn: "workflow",
      trigger: "other",
      alsoOnPush: true,
    }),
  ],
  files: (
    ["agent", "translations", "sample", "canva", "sanity_plugin", "github", "other"] as const
  ).map((origin) => ({
    origin,
    fileCount: 1,
    peopleCount: 0,
    apiKeyNames: [],
    projectFolder: origin === "github" ? "old-sync" : null,
    lastAddedAt: ago(40 * DAY),
  })),
};

export const emptyProject: ProjectSources = { newContent: "wait", sources: [], files: [] };
