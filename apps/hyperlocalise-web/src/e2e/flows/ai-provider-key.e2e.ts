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
/**
 * A workspace's own AI provider key. docker/ai-mock-e2e/server.mjs answers for the managed gateway
 * and for OpenAI, and records which of the two received each request, and with which key. Every key
 * here is invented, and docker-compose.e2e.yml points the providers' names at the mock.
 */
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { activityLogsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-logs-page-content.messages";
import { modelMessages } from "@/components/model-picker/model-picker.messages";
import { defaultModelsMessages } from "@/packages/ai/setting-default-models/default-models.messages";
import { providerDialogMessages } from "@/packages/ai/choosing-models/provider-dialog.messages";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import { providerKeyRejectedMessage } from "@/lib/projects/jobs/job-failure-details";
import { decryptProviderCredential } from "@/lib/security/provider-credential-crypto";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  aiRequestsWithKey,
  aiRequestsWithText,
  chooseTranslationModel,
  connectOpenAiKey,
  disconnectOpenAi,
  GATEWAY,
  MANAGED_MODEL,
  openAiEngine,
  openAiRow,
  OPENAI_MODEL,
  OPENAI_NAME,
  OPENAI_SERVICE,
  openOpenAiKey,
  providerKeyRequest,
  readProviderKeys,
  revokeKeyAtProvider,
  submitOpenAiKey,
  translationPicker,
} from "../helpers/ai-provider-fixture";
import { downloadJobOutput, startFileJob, waitForFileJob } from "../helpers/file-job-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiJson,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** An invented key. The AI mock accepts any key until a test has it refused. */
function inventKey() {
  return `sk-e2e-${randomUUID()}`;
}

/** A text that no other request to the AI mock holds. */
function uniqueText() {
  return `Boat ${randomUUID().slice(0, 8)}`;
}

/** Signs in as the admin of a new workspace, with a project and an API key for its jobs. */
async function provisionWorkspace(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "AI key E2E");
  const { secret } = await createApiKey(page, identity);
  return { ...project, identity, secret };
}

type Workspace = Awaited<ReturnType<typeof provisionWorkspace>>;

/** Uploads a JSON file with this one text and has AI translate it. */
async function translateFile(workspace: Workspace, text: string) {
  const { projectId, secret } = workspace;
  const sourcePath = `locales/key-${randomUUID().slice(0, 8)}.json`;
  const file = await uploadSourceFile(
    secret,
    projectId,
    sourcePath,
    JSON.stringify({ welcome: text }),
  );
  await waitForStrings(secret, projectId, sourcePath, 1);
  const jobId = await startFileJob({
    secret,
    organizationId: workspace.organizationId,
    projectId,
    fileId: file.id,
    fileFormat: "json",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
  });
  return waitForFileJob(jobId);
}

/** Has AI translate a file, and checks the file that comes back. */
async function expectFileTranslated(workspace: Workspace, text: string) {
  const job = await translateFile(workspace, text);
  expect(job).toMatchObject({ status: "succeeded", lastError: null });
  const output = await downloadJobOutput(workspace.secret, job.outcome, "fr-FR");
  expect(JSON.parse(output.text)).toEqual({ welcome: `[fr-FR] ${text}` });
}

/** Has AI translate a text without a file, and returns how the job ended. */
async function translateString({ projectId, secret }: Workspace, sourceText: string) {
  const { job } = await publicApiJson<{ job: { id: string } }>(secret, "/v1/jobs", 201, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "string",
      projectId,
      stringInput: { sourceText, sourceLocale: "en-US", targetLocales: ["fr-FR"] },
    }),
  });
  return waitForFileJob(job.id);
}

/**
 * Checks that the requests with this text all went to one place, with one key and model. A
 * translation can take more than one request.
 */
async function expectAllRequests(
  text: string,
  expected: { service: string; key: string; model?: string; status: number },
) {
  const requests = await aiRequestsWithText(text);
  expect(requests).not.toHaveLength(0);
  for (const request of requests) {
    expect(request).toMatchObject(expected);
  }
}

describe("AI provider keys", () => {
  useE2eBrowser();

  // @journey translate.key
  it("translates with the workspace's key until it is disconnected", async () => {
    const page = getE2ePage();
    const workspace = await provisionWorkspace(page);
    const { organizationId, organizationSlug } = workspace;
    const key = inventKey();
    const own = { service: OPENAI_SERVICE, key, model: OPENAI_MODEL.id, status: 200 };

    await openAiEngine(page, organizationSlug);
    await openAiRow(page)
      .getByText(uiText(defaultModelsMessages.notConnected), { exact: true })
      .waitFor({ state: "visible" });
    await connectOpenAiKey(page, key);

    // OpenAI got one request with the key, which checked it. The gateway never got the key.
    expect(await aiRequestsWithKey(key)).toEqual([own]);
    expect(await readProviderKeys(organizationId)).toMatchObject([
      { provider: "openai", defaultModel: OPENAI_MODEL.id },
    ]);
    // The page still says so after a reload.
    await openAiEngine(page, organizationSlug);
    await translationPicker(page, OPENAI_MODEL).waitFor({ state: "visible" });
    await openAiRow(page)
      .getByText(uiText(defaultModelsMessages.connected), { exact: true })
      .waitFor({ state: "visible" });

    const ownText = uniqueText();
    await expectFileTranslated(workspace, ownText);
    await expectAllRequests(ownText, own);

    // A key that translations use cannot be disconnected.
    const blocked = await openOpenAiKey(page);
    await blocked
      .getByText(
        uiText(providerDialogMessages.blocked, { tasks: uiText(modelMessages.translation) }),
      )
      .waitFor({ state: "visible" });
    expect(
      await blocked
        .getByRole("button", { name: uiText(providerDialogMessages.remove), exact: true })
        .count(),
    ).toBe(0);
    expect(
      await providerKeyRequest(page, organizationSlug, "DELETE", "?provider=openai"),
    ).toMatchObject({ status: 400, text: expect.stringContaining("provider_in_use") });

    await openAiEngine(page, organizationSlug);
    await chooseTranslationModel(page, MANAGED_MODEL);
    await disconnectOpenAi(page);
    await openAiRow(page)
      .getByText(uiText(defaultModelsMessages.notConnected), { exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await readProviderKeys(organizationId)).toEqual([]);

    const keyRequests = await aiRequestsWithKey(key);
    const managedText = uniqueText();
    await expectFileTranslated(workspace, managedText);
    await expectAllRequests(managedText, { ...GATEWAY, status: 200 });
    expect(await aiRequestsWithKey(key)).toEqual(keyRequests);
  }, 480_000);

  // @journey translate.key.rejected
  it("saves nothing when the provider rejects the key", async () => {
    const page = getE2ePage();
    const { organizationId, organizationSlug } = await provisionWorkspace(page);
    const key = inventKey();
    await revokeKeyAtProvider(key);

    await openAiEngine(page, organizationSlug);
    const dialog = await submitOpenAiKey(page, key);
    await dialog
      .getByRole("alert")
      .filter({ hasText: uiText(providerDialogMessages.keyError) })
      .waitFor({ state: "visible", timeout: 30_000 });

    const requests = await aiRequestsWithKey(key);
    expect(requests).not.toHaveLength(0);
    for (const request of requests) {
      expect(request).toMatchObject({ service: OPENAI_SERVICE, status: 401 });
    }
    expect(await readProviderKeys(organizationId)).toEqual([]);

    await openAiEngine(page, organizationSlug);
    await openAiRow(page)
      .getByText(uiText(defaultModelsMessages.notConnected), { exact: true })
      .waitFor({ state: "visible" });
    await translationPicker(page, MANAGED_MODEL).waitFor({ state: "visible" });
  }, 180_000);

  // @journey translate.key.secret
  it("keeps the key out of the database, pages, lists and activity log", async () => {
    const page = getE2ePage();
    const { organizationId, organizationSlug } = await provisionWorkspace(page);
    const key = inventKey();
    await openAiEngine(page, organizationSlug);
    await connectOpenAiKey(page, key);

    const [saved, ...others] = await readProviderKeys(organizationId);
    expect(others).toEqual([]);
    expect(JSON.stringify(saved)).not.toContain(key);
    // What is stored is this key, encrypted.
    const decrypted = decryptProviderCredential({
      algorithm: saved!.encryptionAlgorithm,
      keyVersion: saved!.keyVersion,
      ciphertext: saved!.ciphertext,
      iv: saved!.iv,
      authTag: saved!.authTag,
    });
    expect(isErr(decrypted) ? decrypted.error : decrypted.value).toBe(key);

    // An admin sees only the end of the key, on the page and in the API's lists.
    await openAiEngine(page, organizationSlug);
    await openAiRow(page).getByText(saved!.maskedApiKeySuffix).waitFor({ state: "visible" });
    expect(await page.content()).not.toContain(key);
    for (const path of ["", "/models"]) {
      const list = await providerKeyRequest(page, organizationSlug, "GET", path);
      expect(list.status).toBe(200);
      expect(list.text).toContain(saved!.maskedApiKeySuffix);
      expect(list.text).not.toContain(key);
    }

    const event = await vi.waitFor(async () => {
      const [connected] = await db
        .select()
        .from(schema.organizationActivityEvents)
        .where(
          and(
            eq(schema.organizationActivityEvents.organizationId, organizationId),
            eq(schema.organizationActivityEvents.eventType, "integration_connected"),
          ),
        );
      expect(connected).toBeDefined();
      return connected!;
    }, BACKGROUND_WORK);
    expect(event.payload).toMatchObject({ integrationKind: "openai" });
    expect(JSON.stringify(event)).not.toContain(key);

    const [activityList] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === `/v1/orgs/${organizationSlug}/activity-logs` &&
          response.ok(),
        { timeout: 60_000 },
      ),
      openPage(
        page,
        organizationPath(organizationSlug, "/settings/activity-logs"),
        "page-activity-logs",
      ),
    ]);
    await page
      .getByTestId("page-activity-logs")
      .getByRole("listitem")
      .filter({ hasText: uiText(activityLogsPageContentMessages.integrationConnectedAction) })
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await activityList.text()).not.toContain(key);
    expect(await page.content()).not.toContain(key);
  }, 300_000);

  // @journey translate.key.rejected
  it("fails a job when the key stops working, and uses no other provider", async () => {
    const page = getE2ePage();
    const workspace = await provisionWorkspace(page);
    const key = inventKey();
    await openAiEngine(page, workspace.organizationSlug);
    await connectOpenAiKey(page, key);
    await revokeKeyAtProvider(key);
    const refused = { service: OPENAI_SERVICE, key, model: OPENAI_MODEL.id, status: 401 };

    const text = uniqueText();
    const job = await translateString(workspace, text);
    expect(job.status).toBe("failed");
    expect(job.lastError).toMatch(/refused this workspace's API key/i);
    await expectAllRequests(text, refused);

    const fileText = uniqueText();
    const fileJob = await translateFile(workspace, fileText);
    expect(fileJob).toMatchObject({
      status: "failed",
      lastError: providerKeyRejectedMessage(OPENAI_NAME),
      outcome: { code: "provider_key_rejected", failedLocales: ["fr-FR"] },
    });
    // Trying again would not help, so the app starts no follow-up job.
    expect(fileJob.outcome.followUpJobId).toBeUndefined();
    expect(fileJob.outcome.outputFiles).toBeUndefined();
    await expectAllRequests(fileText, refused);
  }, 480_000);

  // @journey translate.key.secret
  it("does not let a translator or a member read, reveal or change the key", async () => {
    const page = getE2ePage();
    const { identity, organizationId, organizationSlug } = await provisionWorkspace(page);
    const key = inventKey();
    await openAiEngine(page, organizationSlug);
    await connectOpenAiKey(page, key);
    const savedKeys = await readProviderKeys(organizationId);
    const maskedKey = savedKeys[0]!.maskedApiKeySuffix;
    const newKey = inventKey();

    for (const role of ["translator", "member"] as const) {
      const person = await provisionWorkspaceMember(identity, role);
      await page.context().clearCookies();
      await loginAsIdentity(page, person);

      const enginePage = await openAiEngine(page, organizationSlug);
      await enginePage
        .getByText(uiText(modelMessages.noAccess), { exact: true })
        .waitFor({ state: "visible" });
      expect(await openAiRow(page).count(), role).toBe(0);
      expect(await enginePage.getByRole("combobox").count(), role).toBe(0);
      const html = await page.content();
      expect(html).not.toContain(key);
      expect(html).not.toContain(maskedKey);

      const refusals = [
        await providerKeyRequest(page, organizationSlug, "GET"),
        await providerKeyRequest(page, organizationSlug, "POST", "/reveal", { confirmed: true }),
        await providerKeyRequest(page, organizationSlug, "PUT", "", {
          provider: "openai",
          apiKey: newKey,
          defaultModel: OPENAI_MODEL.id,
        }),
        await providerKeyRequest(page, organizationSlug, "PUT", "/models", {
          capability: "translation",
          choice: MANAGED_MODEL,
        }),
        await providerKeyRequest(page, organizationSlug, "DELETE", "?provider=openai"),
      ];
      expect(
        refusals.map(({ status }) => status),
        role,
      ).toEqual([403, 403, 403, 403, 403]);

      // A translator may create jobs, so they may see which providers are connected, not the key.
      const models = await providerKeyRequest(page, organizationSlug, "GET", "/models");
      expect(models.status, role).toBe(role === "translator" ? 200 : 403);
      for (const { text } of [...refusals, models]) {
        expect(text).not.toContain(key);
        expect(text).not.toContain(maskedKey);
      }
    }

    expect(await readProviderKeys(organizationId)).toEqual(savedKeys);
    expect(await aiRequestsWithKey(newKey)).toEqual([]);
    await page.context().clearCookies();
    await loginAsIdentity(page, identity);
    await openAiEngine(page, organizationSlug);
    await translationPicker(page, OPENAI_MODEL).waitFor({ state: "visible" });
  }, 360_000);

  // @journey translate.key.secret
  it("never uses the key for another workspace", async () => {
    const page = getE2ePage();
    const owner = await provisionWorkspace(page);
    const key = inventKey();
    await openAiEngine(page, owner.organizationSlug);
    await connectOpenAiKey(page, key);
    const keyRequests = await aiRequestsWithKey(key);

    const other = await provisionWorkspace(page);
    await openAiEngine(page, other.organizationSlug);
    await openAiRow(page)
      .getByText(uiText(defaultModelsMessages.notConnected), { exact: true })
      .waitFor({ state: "visible" });
    // Its admin can neither choose a model of the key, nor reveal it.
    const choice = await providerKeyRequest(page, other.organizationSlug, "PUT", "/models", {
      capability: "translation",
      choice: OPENAI_MODEL,
    });
    expect(choice.status).toBe(404);
    const reveal = await providerKeyRequest(page, other.organizationSlug, "POST", "/reveal", {
      confirmed: true,
    });
    expect(reveal.status).toBe(404);
    const foreign = await providerKeyRequest(page, owner.organizationSlug, "GET");
    expect(foreign.status).toBe(403);

    const fileText = uniqueText();
    await expectFileTranslated(other, fileText);
    await expectAllRequests(fileText, { ...GATEWAY, status: 200 });
    const text = uniqueText();
    expect(await translateString(other, text)).toMatchObject({ status: "succeeded" });
    await expectAllRequests(text, { ...GATEWAY, status: 200 });
    expect(await aiRequestsWithKey(key)).toEqual(keyRequests);
  }, 480_000);
});
