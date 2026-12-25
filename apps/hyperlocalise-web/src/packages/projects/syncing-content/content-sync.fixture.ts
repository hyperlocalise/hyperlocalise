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
import type { ContentSync, SyncConnections, SyncRun } from "./content-sync";

const run: SyncRun = {
  id: "run_1",
  provider: "gitlab",
  trigger: "manual",
  status: "succeeded",
  pulled: { uploaded: 3, skipped: 1, failed: 0, unmatched: 0, remaining: 0 },
  hiddenKeys: [],
  clashes: [],
  written: 2,
  sourceWritten: null,
  heldBack: 1,
  listsHeldBack: null,
  conflicts: null,
  notSent: null,
  kept: null,
  notReached: null,
  missingLocales: [],
  pushError: null,
  pullRequestUrl: "https://gitlab.com/acme/app/-/merge_requests/7",
  errorCode: null,
  errorMessage: null,
  startedAt: "2026-11-04T00:30:00.000Z",
};

export const contentSync = {
  sync: {
    schedule: "hourly",
    nextRunAt: "2026-11-04T01:00:00.000Z",
    syncConfig: {
      provider: "gitlab",
      connectionId: "42",
      resourceKey: "acme/app",
      providerFolder: "locales",
      projectFolder: "gitlab/acme/app",
      branch: "release",
      pathTemplate: "{{locale}}.json",
    },
  },
  runs: [
    {
      ...run,
      id: "run_3",
      clashes: [{ path: "locales/de.json", keys: ["checkout.pay", "checkout.back"], keyCount: 5 }],
    },
    {
      ...run,
      id: "run_2",
      trigger: "scheduled",
      status: "failed",
      pullRequestUrl: null,
      errorMessage: "GitLab answered that the branch release is protected.",
    },
    run,
  ],
} satisfies ContentSync;

/** A workspace with GitLab and GitHub, and no Bitbucket. */
export const connections: SyncConnections = {
  connections: [
    { provider: "github", connectionId: "ios", resourceKey: "acme/ios-app", branch: "main" },
    {
      provider: "github",
      connectionId: "docs",
      resourceKey: "acme-international/customer-help-center-and-release-notes",
      branch: "main",
    },
    {
      provider: "gitlab",
      connectionId: "42",
      resourceKey: "acme/app",
      canRead: true,
      canSend: true,
    },
    {
      provider: "gitlab",
      connectionId: "43",
      resourceKey: "acme/web",
      canRead: true,
      canSend: false,
    },
  ],
  gitlab: { connected: true, available: true, connectionId: null, tokenCanSend: true },
  gitlabConnections: [],
  bitbucket: { connected: false, needsReconnect: false, available: false },
  contentful: {
    connections: [
      { id: "space-1", name: "Marketing site", spaceId: "x7a9k2m4q1zd", environmentId: "master" },
      { id: "space-2", name: "Help center", spaceId: "p3v8c5n6t0wb", environmentId: "staging" },
    ],
    connectionId: "space-1",
    contentTypes: [
      { id: "landingPage", name: "Landing page" },
      { id: "blogPost", name: "Blog post" },
      { id: "faq", name: "Frequently asked question" },
      { id: "banner", name: "Seasonal campaign banner with a call to action" },
    ],
  },
};

/** A saved Contentful sync, with a run for each kind of result. */
export const contentfulSync = {
  sync: {
    schedule: "daily",
    nextRunAt: "2026-11-05T00:30:00.000Z",
    syncConfig: {
      provider: "contentful",
      connectionId: "space-1",
      resourceKey: "Marketing site",
      providerFolder: "",
      projectFolder: "contentful/Marketing-site",
      contentTypeIds: ["landingPage", "blogPost"],
      syncOnPush: true,
      importExistingTranslations: true,
      existingTranslationStatus: "needs_review",
    },
  },
  runs: [
    {
      ...run,
      id: "contentful_2",
      provider: "contentful",
      trigger: "push",
      pulled: { uploaded: 4, skipped: 212, failed: 1, unmatched: 0, remaining: 0 },
      hiddenKeys: [
        {
          path: "contentful/Marketing-site/blogPost/summer-sale.json",
          keys: ["title", "summary"],
          keyCount: 9,
        },
      ],
      written: 18,
      heldBack: 3,
      kept: 2,
      notSent: 1,
      notReached: 1,
      missingLocales: ["vi-VN", "th"],
      pullRequestUrl: null,
    },
    {
      ...run,
      id: "contentful_1",
      provider: "contentful",
      pulled: { uploaded: 180, skipped: 0, failed: 0, unmatched: 0, remaining: 33 },
      written: 0,
      heldBack: null,
      pullRequestUrl: null,
    },
  ],
} satisfies ContentSync;

/** Runs with every kind of result. */
export const unusualRuns: SyncRun[] = [
  { ...run, id: "run_6", status: "running", pulled: null, written: null, pullRequestUrl: null },
  {
    ...run,
    id: "run_5",
    trigger: "push",
    pulled: { uploaded: 1284, skipped: 0, failed: 0, unmatched: 12, remaining: 0 },
    hiddenKeys: [
      { path: "locales/en/checkout.json", keys: ["checkout.pay", "checkout.back"], keyCount: 41 },
    ],
    sourceWritten: 1,
    heldBack: 2,
    listsHeldBack: 1,
    conflicts: 1,
    notSent: 3,
  },
  {
    ...run,
    id: "run_4",
    trigger: "scheduled",
    pullRequestUrl: null,
    pushError: { code: "push_refused", message: "The branch release is protected." },
  },
];
