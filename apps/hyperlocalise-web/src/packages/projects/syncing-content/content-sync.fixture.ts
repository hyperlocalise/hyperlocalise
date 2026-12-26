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
import type { ContentSync, SyncConnections, SyncContentLoad, SyncRun } from "./content-sync";

const run: SyncRun = {
  id: "run_1",
  provider: "gitlab",
  trigger: "manual",
  status: "succeeded",
  pulled: {
    uploaded: 3,
    skipped: 1,
    failed: 0,
    unmatched: 0,
    remaining: 0,
    leftOut: 0,
    limited: false,
  },
  hiddenKeys: [],
  clashes: [],
  written: 2,
  sourceWritten: null,
  heldBack: 1,
  listsHeldBack: null,
  conflicts: null,
  sendFailed: null,
  notSent: null,
  kept: null,
  notReached: null,
  missingLocales: [],
  pushError: null,
  pullRequestUrl: "https://gitlab.com/acme/app/-/merge_requests/7",
  errorCode: null,
  errorMessage: null,
  cause: null,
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
  lastSyncedAt: "2026-11-04T00:31:00.000Z",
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
  services: {
    zendesk: {
      status: "connected",
      connections: [
        { id: "help-1", name: "Acme Support", detail: "acme.zendesk.com" },
        { id: "help-2", name: "Acme Travel", detail: "acme-travel.zendesk.com" },
      ],
    },
    notion: { status: "connected", connections: [] },
    google_drive: { status: "needs_reconnect", connections: [] },
    intercom: { status: "connected", connections: [] },
    sanity: { status: "connected", connections: [] },
    webflow: {
      status: "connected",
      connections: [
        { id: "site-1", name: "Harbour site", detail: "66f6e966c9e1dc700a857ca3" },
        { id: "site-2", name: "Campaign pages", detail: "66f6e966c9e1dc700a857cb7" },
      ],
    },
    storyblok: {
      status: "connected",
      connections: [{ id: "space-3", name: "Harbour space", detail: "284716" }],
    },
    braze: { status: "connected", connections: [] },
    iterable: { status: "connected", connections: [] },
    customer_io: { status: "connected", connections: [] },
    loops: { status: "connected", connections: [] },
    hubspot: { status: "connected", connections: [] },
    mailchimp: { status: "connected", connections: [] },
  },
  account: null,
};

const loadedContent = { isLoading: false, isError: false };

/** The help center of the first Zendesk connection. */
export const zendeskContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "section", id: "501", title: "First steps", place: "Getting started" },
    { kind: "section", id: "502", title: "Invite your team", place: "Getting started" },
    { kind: "section", id: "601", title: "Invoices and refunds", place: "Billing" },
    {
      kind: "section",
      id: "602",
      title: "Taxes for companies outside the European Union",
      place: "Billing",
    },
  ],
};

export const notionContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "page", id: "page-1", title: "Handbook", emoji: "📘" },
    { kind: "page", id: "page-2", title: "Release notes", emoji: null },
    { kind: "page", id: "page-3", title: "", emoji: null },
    { kind: "database", id: "db-1", title: "Help articles", emoji: "🛟" },
  ],
};

export const googleDriveContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "folder", id: "folder-1", title: "Website", description: "My Drive / Website" },
    {
      kind: "folder",
      id: "folder-2",
      title: "Website",
      description: "Marketing / Campaigns / Website",
    },
    { kind: "file", id: "file-1", title: "Price list.xlsx", description: "My Drive" },
  ],
};

/** Two Help Centers, and the collections of the one that is chosen. */
export const intercomContent: SyncContentLoad = {
  ...loadedContent,
  containers: [
    { id: "77", title: "Harbour Help" },
    { id: "78", title: "Partners" },
  ],
  items: [
    { kind: "collection", id: "11", title: "Visits" },
    { kind: "collection", id: "12", title: "Boats" },
  ],
};

/** Two Sanity projects with a dataset of the same name. */
export const sanityContent: SyncContentLoad = {
  ...loadedContent,
  containers: [
    { id: "ab1/production", title: "Harbour / production", name: "production", place: "Harbour" },
    { id: "ab1/staging", title: "Harbour / staging", name: "staging", place: "Harbour" },
    { id: "cd2/production", title: "Travel / production", name: "production", place: "Travel" },
  ],
  items: [
    { kind: "document_type", id: "page", title: "Page" },
    { kind: "document_type", id: "blogPost", title: "Blog post" },
  ],
};

export const webflowContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "collection", id: "posts", title: "Blog posts" },
    { kind: "collection", id: "authors", title: "Authors" },
  ],
};

export const storyblokContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "folder", id: "news", title: "News", description: "news" },
    { kind: "folder", id: "places/harbour", title: "Harbour", description: "places/harbour" },
    { kind: "folder", id: "archive/harbour", title: "Harbour", description: "archive/harbour" },
  ],
};

export const brazeContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "template", id: "t-1", title: "Welcome" },
    { kind: "template", id: "t-2", title: "Booking confirmed, with directions to the harbour" },
    { kind: "content_block", id: "b-1", title: "Footer" },
    { kind: "campaign", id: "c-1", title: "Summer sale" },
    { kind: "canvas", id: "v-1", title: "Win back" },
  ],
};

export const iterableContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "template", id: "101", title: "Welcome" },
    { kind: "snippet", id: "footer", title: "footer" },
  ],
};

/** Customer.io numbers each kind of message on its own. */
export const customerIoContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "campaign", id: "3", title: "Onboarding" },
    { kind: "broadcast", id: "3", title: "New timetable" },
    { kind: "newsletter", id: "7", title: "Harbour news" },
    { kind: "transactional", id: "3", title: "Receipt" },
  ],
};

export const loopsContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "transactional", id: "tr-1", title: "Reset password" },
    { kind: "campaign", id: "ca-1", title: "Spring sale" },
    { kind: "workflow", id: "wo-1", title: "Welcome series" },
  ],
};

export const hubspotContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "email", id: "9001", title: "Launch" },
    { kind: "blog_post", id: "9101", title: "How we rebuilt the pier" },
    { kind: "form", id: "f-1", title: "Newsletter sign-up" },
  ],
};

export const mailchimpContent: SyncContentLoad = {
  ...loadedContent,
  items: [
    { kind: "campaign", id: "ab12", title: "Spring sale" },
    { kind: "template", id: "4401", title: "Monthly letter" },
  ],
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
      pulled: {
        uploaded: 4,
        skipped: 212,
        failed: 1,
        unmatched: 0,
        remaining: 0,
        leftOut: 0,
        limited: false,
      },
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
      pulled: {
        uploaded: 180,
        skipped: 0,
        failed: 0,
        unmatched: 0,
        remaining: 33,
        leftOut: 0,
        limited: false,
      },
      written: 0,
      heldBack: null,
      pullRequestUrl: null,
    },
  ],
  lastSyncedAt: "2026-11-04T00:31:00.000Z",
} satisfies ContentSync;

/** A saved Notion sync that a colleague set up, with a run for each kind of result. */
export const notionSync = {
  sync: {
    schedule: "daily",
    nextRunAt: "2026-11-05T00:30:00.000Z",
    syncConfig: {
      provider: "notion",
      connectionId: "user_ada",
      resourceKey: "Handbook +1",
      providerFolder: "",
      projectFolder: "notion",
      items: [
        { kind: "page", id: "page-1", title: "Handbook" },
        { kind: "database", id: "db-1", title: "Help articles" },
      ],
      includeSubpages: true,
    },
  },
  runs: [
    {
      ...run,
      id: "notion_3",
      provider: "notion",
      trigger: "scheduled",
      pulled: {
        uploaded: 12,
        skipped: 188,
        failed: 2,
        unmatched: 0,
        remaining: 0,
        leftOut: 3,
        limited: true,
      },
      written: 24,
      heldBack: 5,
      kept: 1,
      notReached: 2,
      sendFailed: 4,
      missingLocales: ["vi-VN"],
      pullRequestUrl: null,
    },
    {
      ...run,
      id: "notion_2",
      provider: "notion",
      pullRequestUrl: null,
      pushError: { code: "content_sync_service_unavailable", message: "Unavailable" },
    },
    {
      ...run,
      id: "notion_1",
      provider: "notion",
      status: "failed",
      pulled: null,
      written: null,
      heldBack: null,
      pullRequestUrl: null,
      errorCode: "content_sync_service_needs_reconnect",
      errorMessage: "Connect the account again in Integrations, then try again.",
    },
  ],
  lastSyncedAt: "2026-11-04T00:31:00.000Z",
} satisfies ContentSync;

/** Runs with every kind of result. */
export const unusualRuns: SyncRun[] = [
  { ...run, id: "run_6", status: "running", pulled: null, written: null, pullRequestUrl: null },
  {
    ...run,
    id: "run_5",
    trigger: "push",
    pulled: {
      uploaded: 1284,
      skipped: 0,
      failed: 0,
      unmatched: 12,
      remaining: 0,
      leftOut: 0,
      limited: false,
    },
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
