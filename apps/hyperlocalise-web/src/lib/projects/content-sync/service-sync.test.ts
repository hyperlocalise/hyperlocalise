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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const {
  importZendesk,
  pushZendesk,
  importNotion,
  pushNotion,
  importDrive,
  pushDrive,
  importIntercom,
  pushIntercom,
  importSanity,
  pushSanity,
  importWebflow,
  pushWebflow,
  importStoryblok,
  pushStoryblok,
  importBraze,
  pushBraze,
  importBrazeCampaigns,
  pushBrazeCampaigns,
  importIterable,
  pushIterable,
  importCustomerIo,
  pushCustomerIo,
  importLoops,
  pushLoops,
  importHubspot,
  pushHubspot,
  importMailchimp,
  pushMailchimp,
  loadHelpCenter,
  detectTypes,
} = vi.hoisted(() => ({
  importZendesk: vi.fn(),
  pushZendesk: vi.fn(),
  importNotion: vi.fn(),
  pushNotion: vi.fn(),
  importDrive: vi.fn(),
  pushDrive: vi.fn(),
  importIntercom: vi.fn(),
  pushIntercom: vi.fn(),
  importSanity: vi.fn(),
  pushSanity: vi.fn(),
  importWebflow: vi.fn(),
  pushWebflow: vi.fn(),
  importStoryblok: vi.fn(),
  pushStoryblok: vi.fn(),
  importBraze: vi.fn(),
  pushBraze: vi.fn(),
  importBrazeCampaigns: vi.fn(),
  pushBrazeCampaigns: vi.fn(),
  importIterable: vi.fn(),
  pushIterable: vi.fn(),
  importCustomerIo: vi.fn(),
  pushCustomerIo: vi.fn(),
  importLoops: vi.fn(),
  pushLoops: vi.fn(),
  importHubspot: vi.fn(),
  pushHubspot: vi.fn(),
  importMailchimp: vi.fn(),
  pushMailchimp: vi.fn(),
  loadHelpCenter: vi.fn(),
  detectTypes: vi.fn(),
}));

vi.mock("@/lib/zendesk/import-zendesk-articles", () => ({
  runImportZendeskArticles: importZendesk,
}));
vi.mock("@/lib/zendesk/push-zendesk-translations", () => ({
  runPushZendeskTranslations: pushZendesk,
}));
vi.mock("@/lib/notion/import-notion-pages", () => ({ runImportNotionPages: importNotion }));
vi.mock("@/lib/notion/push-notion-translations", () => ({ runPushNotionTranslations: pushNotion }));
vi.mock("@/lib/google-drive/import-google-drive-files", () => ({
  runImportGoogleDriveFiles: importDrive,
}));
vi.mock("@/lib/google-drive/push-google-drive-translations", () => ({
  runPushGoogleDriveTranslations: pushDrive,
}));
vi.mock("@/lib/intercom/import-intercom-articles", () => ({
  runImportIntercomArticles: importIntercom,
}));
vi.mock("@/lib/intercom/push-intercom-translations", () => ({
  runPushIntercomTranslations: pushIntercom,
}));
vi.mock("@/lib/sanity/import-sanity-documents", () => ({ runImportSanityDocuments: importSanity }));
vi.mock("@/lib/sanity/push-sanity-translations", () => ({ runPushSanityTranslations: pushSanity }));
vi.mock("@/lib/webflow/import-webflow-items", () => ({ runImportWebflowItems: importWebflow }));
vi.mock("@/lib/webflow/push-webflow-translations", () => ({
  runPushWebflowTranslations: pushWebflow,
}));
vi.mock("@/lib/storyblok/import-storyblok-stories", () => ({
  runImportStoryblokStories: importStoryblok,
}));
vi.mock("@/lib/storyblok/push-storyblok-translations", () => ({
  runPushStoryblokTranslations: pushStoryblok,
}));
vi.mock("@/lib/braze/import-braze-templates", () => ({ runImportBrazeTemplates: importBraze }));
vi.mock("@/lib/braze/push-braze-templates", () => ({ runPushBrazeTemplates: pushBraze }));
vi.mock("@/lib/braze/import-braze-campaigns", () => ({
  runImportBrazeCampaigns: importBrazeCampaigns,
}));
vi.mock("@/lib/braze/push-braze-campaigns", () => ({ runPushBrazeCampaigns: pushBrazeCampaigns }));
vi.mock("@/lib/iterable/import-iterable-templates", () => ({
  runImportIterableTemplates: importIterable,
}));
vi.mock("@/lib/iterable/push-iterable-templates", () => ({
  runPushIterableTemplates: pushIterable,
}));
vi.mock("@/lib/customer-io/import-customer-io-campaigns", () => ({
  runImportCustomerIoCampaigns: importCustomerIo,
}));
vi.mock("@/lib/customer-io/push-customer-io-campaigns", () => ({
  runPushCustomerIoCampaigns: pushCustomerIo,
}));
vi.mock("@/lib/loops/import-loops-emails", () => ({ runImportLoopsEmails: importLoops }));
vi.mock("@/lib/loops/push-loops-emails", () => ({ runPushLoopsEmails: pushLoops }));
vi.mock("@/lib/hubspot/import-hubspot-content", () => ({ runImportHubspotContent: importHubspot }));
vi.mock("@/lib/hubspot/push-hubspot-content", () => ({ runPushHubspotContent: pushHubspot }));
vi.mock("@/lib/mailchimp/import-mailchimp-content", () => ({
  runImportMailchimpContent: importMailchimp,
}));
vi.mock("@/lib/mailchimp/push-mailchimp-content", () => ({
  runPushMailchimpContent: pushMailchimp,
}));
vi.mock("@/lib/intercom/help-center", () => ({ loadIntercomHelpCenter: loadHelpCenter }));
vi.mock("@/lib/intercom/pipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/intercom/pipes")>()),
  loadIntercomPipesAccessToken: async () => ok("token"),
}));
vi.mock("@/lib/sanity/pipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sanity/pipes")>()),
  loadSanityPipesAccessToken: async () => ok("token"),
}));
vi.mock("@/lib/sanity/content-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sanity/content-api")>()),
  detectSanityDocumentTypes: detectTypes,
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type {
  ContentSyncConfig,
  ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";
import { db, schema } from "@/lib/database/client";
import { NotionError } from "@/lib/notion/client";
import { ok } from "@/lib/primitives/result/results";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { saveProjectContentSync } from "./project-content-sync";
import { executeServiceContentSync, nameOfItems } from "./service-sync";
import type { SyncPush } from "./sync-push";

const ITEM_IDS = [
  "0b8f5c2e-6a1d-4e3f-9c7b-2d4a8e6f1b01",
  "0b8f5c2e-6a1d-4e3f-9c7b-2d4a8e6f1b02",
] as const;

const authFixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  importZendesk.mockResolvedValue({
    imported: 2,
    skipped: 5,
    skippedDrafts: 1,
    skippedOtherLanguage: 2,
    failed: 1,
  });
  importNotion.mockResolvedValue({
    imported: 1,
    skipped: 0,
    skippedOtherLanguage: 0,
    failed: 0,
    unavailable: ["page-9"],
    limited: true,
  });
  importDrive.mockResolvedValue({
    imported: 3,
    skipped: 4,
    skippedFiles: [{ name: "photo.png" }],
    failed: 0,
    truncated: 0,
  });
});

afterEach(async () => {
  vi.resetAllMocks();
  await authFixture.cleanup();
});

async function createSync(
  config: Pick<ContentSyncConfig, "provider" | "connectionId"> & Partial<ContentSyncConfig>,
  targetLocales = ["fr-FR"],
) {
  const { organization, user } = await authFixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Sync project",
      sourceLocale: "en-US",
      targetLocales,
    })
    .returning();
  const saved = await saveProjectContentSync({
    organizationId: organization.id,
    projectId: project!.id,
    syncConfig: { resourceKey: "Help", providerFolder: "", projectFolder: "help", ...config },
    schedule: "manual",
    userId: user.id,
  });
  if (!saved.ok) {
    throw new Error(`expected the sync to be saved: ${saved.error.code}`);
  }
  return () =>
    executeServiceContentSync({
      organizationId: organization.id,
      projectId: project!.id,
      syncId: saved.value.id,
      runId: randomUUID(),
      provider: config.provider as ServiceSyncProvider,
      syncConfig: saved.value.syncConfig as ContentSyncConfig,
    });
}

describe("executeServiceContentSync", () => {
  it("runs Zendesk with the saved choices, and never replaces text written there", async () => {
    pushZendesk.mockResolvedValue({
      outcomes: [
        { locale: "fr-FR", status: "translated" },
        { locale: "de-DE", status: "failed", reason: "zendesk_error" },
        { locale: "de-DE", status: "skipped", reason: "incomplete_translations" },
        { locale: "fr-FR", status: "skipped", reason: "changed_in_zendesk" },
        { locale: "fr-FR", status: "skipped", reason: "already_up_to_date" },
        { locale: "vi-VN", status: "skipped", reason: "target_locale_unmapped" },
        { locale: "vi-VN", status: "skipped", reason: "target_locale_unmapped" },
      ],
    });
    const connectionId = randomUUID();
    const run = await createSync({
      provider: "zendesk",
      connectionId,
      items: [{ kind: "section", id: "501", title: "First steps" }],
      publishTranslations: true,
    });

    expect(await run()).toEqual({
      ok: true,
      value: {
        pulled: { uploaded: 2, skipped: 5, failed: 1, leftOut: 3, limited: false },
        pushed: {
          written: 1,
          failed: 1,
          heldBack: 1,
          kept: 1,
          remaining: 0,
          missingLocales: ["vi-VN"],
        },
      },
    });
    const { automation } = importZendesk.mock.calls[0]![0];
    expect(automation.toolConfig.zendesk).toMatchObject({
      enabled: true,
      connectionId,
      sectionIds: ["501"],
      includeDrafts: false,
      publishTranslations: true,
    });
    expect(automation.toolConfig.zendesk.overwriteRemoteChanges ?? false).toBe(false);
  });

  it("brings in Notion pages with the account they were chosen with", async () => {
    const items: ContentSyncConfig["items"] = [
      { kind: "page", id: ITEM_IDS[0], title: "Handbook" },
      { kind: "database", id: ITEM_IDS[1], title: "Articles" },
    ];
    pushNotion.mockRejectedValue(new Error("fetch failed"));
    const run = await createSync({ provider: "notion", connectionId: "user_ada", items });

    // What came in stays when the translations can't be sent.
    expect(await run()).toMatchObject({
      ok: true,
      value: {
        pulled: { uploaded: 1, failed: 1, limited: true },
        pushed: { written: 0, error: { code: "content_sync_service_unavailable" } },
      },
    });
    expect(importNotion.mock.calls[0]![0].automation.toolConfig.notion).toMatchObject({
      workosUserId: "user_ada",
      sources: items,
      includeSubpages: false,
    });
  });

  it("counts the Google Drive files that can't be translated", async () => {
    pushDrive.mockResolvedValue({
      pushed: 2,
      failed: 0,
      skippedFiles: [
        { locales: [{ locale: "fr-FR", reason: "no_approved_translations" }] },
        { locales: [{ locale: "fr-FR", reason: "unchanged" }] },
      ],
    });
    const run = await createSync({
      provider: "google_drive",
      connectionId: "user_ada",
      items: [
        { kind: "folder", id: ITEM_IDS[0], title: "Website" },
        { kind: "file", id: ITEM_IDS[1], title: "Prices.xlsx" },
      ],
    });
    expect(await run()).toMatchObject({
      ok: true,
      value: {
        pulled: { uploaded: 3, skipped: 3, leftOut: 1 },
        pushed: { written: 2, heldBack: 1 },
      },
    });
    expect(importDrive.mock.calls[0]![0].automation.toolConfig.googleDrive).toMatchObject({
      folderIds: [ITEM_IDS[0], ITEM_IDS[1]],
    });
  });

  it("asks Intercom for the languages of the Help Center before each run", async () => {
    importIntercom.mockResolvedValue({ imported: 1, skipped: 2, failed: 0 });
    pushIntercom.mockResolvedValue({
      pushedLocales: 3,
      failedLocales: 1,
      unmappedLocales: ["vi-VN"],
      skipped: [{ reason: "remote_newer" }, { reason: "incomplete_translations" }],
    });
    loadHelpCenter.mockResolvedValueOnce({
      restEndpoint: "eu",
      helpCenter: { id: "77", locales: ["en", "fr"], defaultLocale: "en" },
    });
    const run = await createSync({
      provider: "intercom",
      connectionId: "user_ada",
      projectFolder: "intercom/harbour-help",
      container: { id: "77", title: "Harbour Help" },
      items: [{ kind: "collection", id: "11", title: "Visits" }],
    });
    expect(await run()).toMatchObject({
      ok: true,
      value: {
        pulled: { uploaded: 1, skipped: 2 },
        pushed: { written: 3, failed: 1, heldBack: 1, kept: 1, missingLocales: ["vi-VN"] },
      },
    });
    // New articles go where the sync's files are, whatever the Help Center is called by now.
    expect(importIntercom).toHaveBeenCalledWith(
      expect.objectContaining({ projectFolder: "intercom/harbour-help" }),
    );
    const { automation } = pushIntercom.mock.calls[0]![0];
    expect(automation.toolConfig.intercom).toMatchObject({
      restEndpoint: "eu",
      helpCenterId: "77",
      collectionIds: ["11"],
      helpCenterLocales: ["en", "fr"],
      sourceLocale: "en",
      overwriteIntercomDrafts: false,
    });

    loadHelpCenter.mockResolvedValueOnce(null);
    expect(await run()).toMatchObject({
      ok: false,
      error: { code: "content_sync_items_missing" },
    });
  });

  it("reads the languages of the Sanity document types before each run", async () => {
    importSanity.mockResolvedValue({ imported: 1, skipped: 0, failed: 0 });
    pushSanity.mockResolvedValue({
      pushedLocales: 0,
      failedLocales: 0,
      unmappedLocales: [],
      skipped: [],
    });
    detectTypes.mockResolvedValueOnce({
      languages: ["en", "fr"],
      types: [{ name: "page", languages: ["en"] }],
    });
    const run = await createSync({
      provider: "sanity",
      connectionId: "user_ada",
      container: { id: "ab1/production", title: "Harbour / production" },
      items: [{ kind: "document_type", id: "page", title: "Page" }],
    });
    expect(await run()).toMatchObject({ ok: true, value: { pulled: { uploaded: 1 } } });
    expect(importSanity.mock.calls[0]![0].automation.toolConfig.sanity).toMatchObject({
      projectId: "ab1",
      dataset: "production",
      documentTypes: ["page"],
      languages: ["en", "fr"],
      languagesByType: { page: ["en"] },
      sourceLocale: "en",
      overwriteSanityDrafts: false,
    });

    detectTypes.mockResolvedValueOnce({ languages: ["fr"], types: [] });
    expect(await run()).toMatchObject({
      ok: false,
      error: { code: "content_sync_source_locale_missing" },
    });
  });

  it("runs Webflow and Storyblok without replacing text written there", async () => {
    importWebflow.mockResolvedValue({ imported: 1, skipped: 0, failed: 0 });
    pushWebflow.mockResolvedValue({
      outcomes: [{ locale: "fr-FR", status: "skipped", reason: "changed_in_webflow" }],
    });
    const webflow = await createSync({
      provider: "webflow",
      connectionId: randomUUID(),
      items: [{ kind: "collection", id: "posts", title: "Posts" }],
      publishTranslations: true,
    });
    expect(await webflow()).toMatchObject({ ok: true, value: { pushed: { kept: 1 } } });
    expect(importWebflow.mock.calls[0]![0].automation.toolConfig.webflow).toMatchObject({
      collectionIds: ["posts"],
      sourceLocale: "en-US",
      publishOnPush: true,
      overwriteRemoteChanges: false,
    });

    importStoryblok.mockRejectedValue(new Error("storyblok_translation_export_unavailable"));
    const storyblok = await createSync({ provider: "storyblok", connectionId: randomUUID() });
    expect(await storyblok()).toMatchObject({
      ok: false,
      error: { code: "content_sync_storyblok_plan" },
    });
    expect(importStoryblok.mock.calls[0]![0].automation.toolConfig.storyblok).toMatchObject({
      folderSlugs: [],
      overwriteRemoteChanges: false,
    });
  });

  it("reads only the kinds of Braze content that were chosen, and counts what waits", async () => {
    importBraze.mockResolvedValue({ imported: 1, skipped: 2, failed: 0 });
    importBrazeCampaigns.mockResolvedValue({ imported: 3, skipped: 0, failed: 1 });
    pushBraze.mockImplementation(async ({ sync }: { sync: SyncPush }) => {
      sync.onSkipped("incomplete_translations", "fr-FR");
      sync.onSkipped("remote_newer", "fr-FR");
      sync.onSkipped("locale_unmapped", "vi-VN");
      sync.onSkipped("locale_unmapped", "vi-VN");
      return { pushedLocales: 2, failedLocales: 1 };
    });
    pushBrazeCampaigns.mockResolvedValue({ pushedLocales: 1, failedLocales: 0 });
    const template = { kind: "template" as const, id: "ferry", title: "Ferry welcome" };
    const templates = await createSync({
      provider: "braze",
      connectionId: "user_ada",
      items: [template],
    });
    expect(await templates()).toMatchObject({
      ok: true,
      value: {
        // The import stored no new version of a file, so the text hadn't changed.
        pulled: { uploaded: 0, skipped: 1, leftOut: 2, failed: 0 },
        pushed: { written: 2, failed: 1, heldBack: 1, kept: 1, missingLocales: ["vi-VN"] },
      },
    });
    // Campaigns need more rights of the key, and no template chosen would mean every template.
    expect(importBrazeCampaigns).not.toHaveBeenCalled();
    expect(pushBrazeCampaigns).not.toHaveBeenCalled();
    expect(importBraze.mock.calls[0]![0]).toMatchObject({
      onlyChosen: true,
      automation: {
        toolConfig: {
          braze: {
            workosUserId: "user_ada",
            templateIds: ["ferry"],
            contentBlockIds: [],
            sourceLocale: "en-US",
            overwriteWhenRemoteNewer: false,
          },
        },
      },
    });

    const both = await createSync({
      provider: "braze",
      connectionId: "user_ada",
      items: [template, { kind: "canvas", id: "tour", title: "Harbour tour" }],
    });
    expect(await both()).toMatchObject({
      ok: true,
      value: { pulled: { skipped: 4, leftOut: 2, failed: 1 }, pushed: { written: 3, failed: 1 } },
    });
    expect(importBrazeCampaigns.mock.calls[0]![0].automation.toolConfig).toMatchObject({
      brazeCampaigns: { canvasIds: ["tour"], campaignIds: [], overwriteWhenRemoteNewer: false },
    });
  });

  it.each([
    {
      provider: "iterable" as const,
      runs: [importIterable, pushIterable],
      items: [
        { kind: "template" as const, id: "7001", title: "Ferry welcome" },
        { kind: "snippet" as const, id: "5", title: "Footer" },
      ],
      settings: {
        iterable: { templateIds: ["7001"], snippetIds: ["5"], sourceLocale: "en-US" },
      },
    },
    {
      provider: "customer_io" as const,
      runs: [importCustomerIo, pushCustomerIo],
      // Customer.io numbers each kind on its own.
      items: [
        { kind: "campaign" as const, id: "1", title: "Ferry welcome" },
        { kind: "broadcast" as const, id: "1", title: "Storm warning" },
        { kind: "newsletter" as const, id: "2", title: "Harbour news" },
        { kind: "transactional" as const, id: "3", title: "Receipt" },
      ],
      settings: {
        customerIo: {
          campaignIds: ["1"],
          broadcastIds: ["1"],
          newsletterIds: ["2"],
          transactionalMessageIds: ["3"],
          overwriteWhenRemoteNewer: false,
        },
      },
    },
    {
      provider: "loops" as const,
      runs: [importLoops, pushLoops],
      items: [],
      settings: {
        loops: { transactionalIds: [], campaignIds: [], workflowIds: [], sourceLocale: "en-US" },
      },
    },
    {
      provider: "hubspot" as const,
      runs: [importHubspot, pushHubspot],
      items: [
        { kind: "email" as const, id: "100", title: "Ferry welcome" },
        { kind: "form" as const, id: "contact", title: "Contact" },
        { kind: "blog_post" as const, id: "300", title: "Harbour history" },
      ],
      settings: {
        hubspot: {
          emailIds: ["100"],
          formIds: ["contact"],
          blogPostIds: ["300"],
          sourceLocale: "en-US",
          overwriteWhenRemoteNewer: false,
        },
      },
    },
    {
      provider: "mailchimp" as const,
      runs: [importMailchimp, pushMailchimp],
      items: [{ kind: "campaign" as const, id: "ferry1", title: "Ferry welcome" }],
      settings: {
        mailchimp: {
          campaignIds: ["ferry1"],
          templateIds: [],
          overwriteWhenRemoteNewer: false,
        },
      },
    },
  ])("runs $provider with what was chosen", async ({ provider, runs, items, settings }) => {
    const [pull, push] = runs;
    pull!.mockResolvedValue({ imported: 1, skipped: 0, failed: 0 });
    push!.mockResolvedValue({ pushedLocales: 1, failedLocales: 0 });
    const run = await createSync({ provider, connectionId: "user_ada", items });
    expect(await run()).toMatchObject({
      ok: true,
      value: { pulled: { skipped: 1 }, pushed: { written: 1 } },
    });
    expect(pull!.mock.calls[0]![0].automation.toolConfig).toMatchObject(settings);
    expect(push!.mock.calls[0]![0].sync).toBeDefined();
  });

  it("finds the reason in an error that names it apart from its message", async () => {
    importMailchimp.mockRejectedValue(
      new Error("Reconnect Mailchimp.", { cause: "mailchimp_pipes_needs_reauthorization" }),
    );
    const run = await createSync({ provider: "mailchimp", connectionId: "user_ada" });
    expect(await run()).toMatchObject({
      ok: false,
      error: { code: "content_sync_service_needs_reconnect" },
    });
  });

  it("only brings content in while the project has no languages", async () => {
    const run = await createSync({ provider: "zendesk", connectionId: randomUUID() }, []);
    expect(await run()).toMatchObject({ ok: true, value: { pushed: { written: 0 } } });
    expect(pushZendesk).not.toHaveBeenCalled();
  });

  it("says that the account has to be connected again", async () => {
    importNotion.mockRejectedValue(
      new NotionError("notion_needs_reauthorization", "Connect Notion again."),
    );
    const run = await createSync({
      provider: "notion",
      connectionId: "user_ada",
      items: [{ kind: "page", id: ITEM_IDS[0], title: "Handbook" }],
    });
    expect(await run()).toMatchObject({
      ok: false,
      error: { code: "content_sync_service_needs_reconnect" },
    });
  });
});

describe("nameOfItems", () => {
  it("names the first and counts the others", () => {
    const page = { kind: "page" as const, id: "1", title: "" };
    expect(nameOfItems([page], "Notion")).toBe("Notion");
    expect(nameOfItems([{ ...page, title: "Handbook" }, page, page], "Notion")).toBe("Handbook +2");
  });
});
