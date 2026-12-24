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
 * HL-1719: a customer's own S3 bucket in Integrations → Storage & delivery. The bucket is in Floci,
 * which checks the access keys, at a public HTTPS name behind the mock gateway.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { cdnDestinationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/cdn-destination-form.messages";
import { cdnDestinationsPageContentMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/cdn-destinations-page-content.messages";
import { decryptCdnDestinationSecret } from "@/lib/ota/destinations";

import { e2eUrl } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import { REFUSED_STATUSES } from "../helpers/access-fixture";
import { waitForActivityEvents } from "../helpers/activity-log-fixture";
import { errorAlerts } from "../helpers/alerts";
import { signInMember } from "../helpers/content-editor-fixture";
import { deleteDialog } from "../helpers/delete-dialog";
import { localIds } from "../helpers/library-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import {
  type AccessKeys,
  BUCKET_CHECK_TIMEOUT_MS,
  createAccessKeys,
  createStorageUser,
  deleteAccessKeys,
  destinationInput,
  type DestinationInput,
  fillAccessKeys,
  fillDestinationForm,
  fromThisMachine,
  listBucket,
  newOwnBucketName,
  openDestinationForm,
  openStorage,
  readDestinations,
} from "../helpers/own-bucket-fixture";
import {
  changeTranslation,
  createBucket,
  createDistribution,
  createLiveDistribution,
  provisionReleasesFixture,
  publishDistribution,
  readLiveStrings,
} from "../helpers/releases-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT = 180_000;
const DESTINATIONS_PATH = "/cdn-destinations";
const LIVE_STRINGS = { greeting: "Bonjour", farewell: "Au revoir" };

/** An admin of a new workspace, with a bucket and access keys in an account of their own. */
async function startWithBucket() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const { organizationId } = await localIds(admin);
  const bucket = newOwnBucketName();
  await createBucket(bucket);
  const storageUser = await createStorageUser();
  const keys = await createAccessKeys(storageUser);
  const authorization = await openMembersPage(page, admin);
  const request = (method: "GET" | "POST" | "PATCH" | "DELETE", suffix = "", body?: unknown) =>
    orgRequest(
      authorization,
      admin.organizationSlug,
      method,
      `${DESTINATIONS_PATH}${suffix}`,
      body,
    );
  /** Saves a bucket through the route the form uses. Returns its id. */
  const saveDestination = async (input: DestinationInput) => {
    const created = await request("POST", "", input);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    return (created.body.destination as { id: string }).id;
  };
  return { page, admin, organizationId, bucket, storageUser, keys, request, saveDestination };
}

/** The one destination of a workspace, and the keys saved with it. */
async function readOnlyDestination(organizationId: string) {
  const rows = await readDestinations(organizationId);
  expect(rows).toHaveLength(1);
  const secret = decryptCdnDestinationSecret(rows[0]!);
  if (!secret.ok) {
    throw new Error("The saved keys cannot be decrypted");
  }
  return { row: rows[0]!, keys: secret.value };
}

/** The keys with a secret that is wrong, but looks right. */
function withWrongSecret(keys: AccessKeys): AccessKeys {
  return { ...keys, secretAccessKey: [...keys.secretAccessKey].reverse().join("") };
}

function openReplaceDialog(page: Page, name: string) {
  return openDialog(
    page,
    page.getByRole("button", { name: uiText(formMessages.replaceCredentials) }),
    uiText(formMessages.replaceTitle, { name }),
  );
}

describe("Your own S3 bucket", () => {
  useE2eBrowser();

  // @journey deliver.bucket
  it(
    "connects a bucket, tests it and publishes to it, without showing the secret again",
    { timeout: TEST_TIMEOUT },
    async () => {
      const { page, admin, organizationId, bucket, keys, request } = await startWithBucket();
      const project = await provisionReleasesFixture(admin);

      await openStorage(page, admin.organizationSlug);
      const form = await openDestinationForm(page);
      await fillDestinationForm(form, destinationInput("Own storage", bucket, keys));
      await form.getByRole("button", { name: uiText(formMessages.verifyAndConnect) }).click();
      await form.waitFor({ state: "hidden", timeout: BUCKET_CHECK_TIMEOUT_MS });

      const saved = await readOnlyDestination(organizationId);
      expect(saved.row).toMatchObject({ name: "Own storage", bucket, validationStatus: "valid" });
      expect(saved.keys).toMatchObject(keys);
      expect(JSON.stringify(saved.row)).not.toContain(keys.secretAccessKey);
      expect(JSON.stringify(saved.row)).not.toContain(keys.accessKeyId);

      await page.getByRole("link", { name: "Own storage", exact: true }).click();
      await page.getByRole("heading", { name: "Own storage", exact: true }).waitFor();
      await page.getByRole("button", { name: uiText(messages.testConnection) }).click();
      const passed = page.getByRole("dialog", { name: uiText(messages.testPassedTitle) });
      await passed.waitFor({ timeout: BUCKET_CHECK_TIMEOUT_MS });
      await passed.getByText(uiText(messages.checkDeleted)).waitFor();
      const tested = await readOnlyDestination(organizationId);
      expect(tested.row.lastValidatedAt!.getTime()).toBeGreaterThan(
        saved.row.lastValidatedAt!.getTime(),
      );
      // Both checks wrote a temporary object, and deleted it.
      expect(await listBucket(bucket)).toEqual([]);

      const { manifestUrl } = await createLiveDistribution(page, project, {
        name: "Mobile app",
        destinationId: saved.row.id,
      });
      const hash = new URL(manifestUrl).pathname.split("/").at(-2);
      expect(manifestUrl).toBe(`${saved.row.publicBaseUrl}/${hash}/manifest.json`);
      expect(await listBucket(bucket)).toEqual([
        `${hash}/content/fr-FR/app.json`,
        `${hash}/manifest.json`,
      ]);
      expect(await readLiveStrings(fromThisMachine(manifestUrl))).toEqual(LIVE_STRINGS);

      await openStorage(page, admin.organizationSlug, saved.row.id);
      await page
        .getByRole("region", { name: uiText(messages.activeHeading), exact: true })
        .getByRole("link", { name: uiText(messages.openDistribution, { name: "Mobile app" }) })
        .waitFor();
      expect(await page.content()).not.toContain(keys.secretAccessKey);
      const listed = await request("GET");
      expect(listed.status).toBe(200);
      expect(listed.body.destinations).toMatchObject([
        { id: saved.row.id, activeDistributionCount: 1 },
      ]);
      expect(JSON.stringify(listed.body)).not.toContain(keys.secretAccessKey);
      expect(JSON.stringify(listed.body)).not.toContain(keys.accessKeyId);
      const events = await waitForActivityEvents(organizationId, "cdn_destination_created", 1);
      expect(events[0]).toMatchObject({ targetId: saved.row.id });
      expect(JSON.stringify(events)).not.toContain(keys.secretAccessKey);
    },
  );

  // @journey deliver.bucket.keys
  it(
    "keeps the working keys when new ones fail, and releases with the new ones once replaced",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await startWithBucket();
      const { page, admin, organizationId, bucket, storageUser, keys } = world;
      const project = await provisionReleasesFixture(admin);
      const destinationId = await world.saveDestination(
        destinationInput("Own storage", bucket, keys),
      );
      const { id, manifestUrl } = await createLiveDistribution(page, project, {
        name: "Mobile app",
        destinationId,
      });
      const newKeys = await createAccessKeys(storageUser);

      await openStorage(page, admin.organizationSlug, destinationId);
      const dialog = await openReplaceDialog(page, "Own storage");
      await fillAccessKeys(dialog, withWrongSecret(newKeys));
      await dialog.getByRole("button", { name: uiText(formMessages.verifyAndReplace) }).click();
      await errorAlerts(page)
        .filter({ hasText: uiText(formMessages.reasonInvalidCredentials) })
        .waitFor({ timeout: BUCKET_CHECK_TIMEOUT_MS });
      expect((await readOnlyDestination(organizationId)).keys).toMatchObject(keys);

      await fillAccessKeys(dialog, newKeys);
      await dialog.getByRole("button", { name: uiText(formMessages.verifyAndReplace) }).click();
      await dialog.waitFor({ state: "hidden", timeout: BUCKET_CHECK_TIMEOUT_MS });
      const replaced = await readOnlyDestination(organizationId);
      expect(replaced.keys).toMatchObject(newKeys);
      await page.getByText(replaced.row.maskedSecretSuffix, { exact: true }).waitFor();
      expect(await readLiveStrings(fromThisMachine(manifestUrl))).toEqual(LIVE_STRINGS);
      const events = await waitForActivityEvents(organizationId, "cdn_destination_updated", 1);
      expect(JSON.stringify(events)).not.toContain(newKeys.secretAccessKey);

      // Only the new keys can write now, so a release that arrives was made with them.
      await deleteAccessKeys(storageUser, keys);
      await changeTranslation(project, "greeting", { text: "Salut" });
      expect(await publishDistribution(page, project, id)).toBe(manifestUrl);
      expect(await readLiveStrings(fromThisMachine(manifestUrl))).toEqual({
        ...LIVE_STRINGS,
        greeting: "Salut",
      });
    },
  );

  // @journey deliver.bucket.refused
  it(
    "says why a bucket cannot be used, and saves it once that is fixed",
    { timeout: TEST_TIMEOUT },
    async () => {
      const { page, admin, organizationId, storageUser, keys } = await startWithBucket();
      const bucket = newOwnBucketName();

      await openStorage(page, admin.organizationSlug);
      const form = await openDestinationForm(page);
      await fillDestinationForm(form, destinationInput("Own storage", bucket, keys));
      await form.getByRole("button", { name: uiText(formMessages.verifyAndConnect) }).click();
      await errorAlerts(page)
        .filter({ hasText: uiText(formMessages.reasonBucketNotFound) })
        .waitFor({ timeout: BUCKET_CHECK_TIMEOUT_MS });

      await createBucket(bucket);
      // Typing clears the last error, and the button goes back to its first label.
      await fillAccessKeys(form, withWrongSecret(keys));
      await form.getByRole("button", { name: uiText(formMessages.verifyAndConnect) }).click();
      await errorAlerts(page)
        .filter({ hasText: uiText(formMessages.reasonInvalidCredentials) })
        .waitFor({ timeout: BUCKET_CHECK_TIMEOUT_MS });
      expect(await readDestinations(organizationId)).toEqual([]);

      await fillAccessKeys(form, keys);
      await form.getByRole("button", { name: uiText(formMessages.verifyAndConnect) }).click();
      await form.waitFor({ state: "hidden", timeout: BUCKET_CHECK_TIMEOUT_MS });
      const { row } = await readOnlyDestination(organizationId);

      // The customer deletes the key in their account and forgets to replace it here.
      await deleteAccessKeys(storageUser, keys);
      await openStorage(page, admin.organizationSlug, row.id);
      await page.getByRole("button", { name: uiText(messages.testConnection) }).click();
      const failed = page.getByRole("dialog", { name: uiText(messages.testFailedTitle) });
      await failed.waitFor({ timeout: BUCKET_CHECK_TIMEOUT_MS });
      await failed.getByText(uiText(formMessages.reasonInvalidCredentials)).waitFor();
      await failed
        .getByRole("button", { name: uiText(messages.close), exact: true })
        .last()
        .click();
      await failed.waitFor({ state: "hidden" });
      await page.getByText(uiText(messages.statusInvalid), { exact: true }).waitFor();
      expect((await readOnlyDestination(organizationId)).row).toMatchObject({
        validationStatus: "invalid",
        validationMessage: "invalid_credentials",
      });
    },
  );

  // @journey deliver.bucket.refused
  it("refuses private and plain HTTP addresses", { timeout: TEST_TIMEOUT }, async () => {
    const { page, admin, organizationId, bucket, keys, request } = await startWithBucket();
    const valid = destinationInput("Own storage", bucket, keys);

    await openStorage(page, admin.organizationSlug);
    const form = await openDestinationForm(page);
    const invalidField = (label: typeof formMessages.endpointLabel) =>
      form
        .getByRole("textbox", { name: uiText(label), exact: true })
        .and(page.locator('[aria-invalid="true"]'));
    // The form refuses plain HTTP itself, and the server the private address.
    await fillDestinationForm(form, { ...valid, publicBaseUrl: "http://cdn.example.com" });
    await form.getByRole("button", { name: uiText(formMessages.verifyAndConnect) }).click();
    await invalidField(formMessages.publicBaseUrlLabel).waitFor();
    await fillDestinationForm(form, { ...valid, endpoint: "https://10.0.0.5" });
    await form.getByRole("button", { name: uiText(formMessages.verifyAndConnect) }).click();
    await invalidField(formMessages.endpointLabel).waitFor({ timeout: BUCKET_CHECK_TIMEOUT_MS });
    await form.getByText(uiText(formMessages.invalidUrl)).waitFor();

    for (const address of [
      "http://storage.example.com",
      "https://localhost:4566",
      "https://127.0.0.1",
      "https://169.254.169.254",
      "https://192.168.1.10",
      "https://[::1]",
    ]) {
      const endpoint = await request("POST", "", { ...valid, endpoint: address });
      expect(endpoint, address).toMatchObject({ status: 400, body: { error: "invalid_endpoint" } });
      const publicUrl = await request("POST", "", { ...valid, publicBaseUrl: address });
      expect(publicUrl, address).toMatchObject({
        status: 400,
        body: { error: "invalid_public_base_url" },
      });
    }

    // HL-1723: a public name that leads to a private address. In the web app's container this one is
    // 127.0.0.1, where the AI mock answers with a certificate the app trusts.
    const hidden = await request("POST", "", { ...valid, endpoint: "https://api.openai.com" });
    expect(hidden).toMatchObject({
      status: 503,
      body: { error: "destination_probe_failed", details: { reason: "unreachable" } },
    });
    expect(await readDestinations(organizationId)).toEqual([]);
  });

  // @journey deliver.bucket.remove
  it(
    "keeps a bucket that a distribution uses, and removes it once the distribution is revoked",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await startWithBucket();
      const { page, admin, organizationId, bucket, keys, request } = world;
      const project = await provisionReleasesFixture(admin);
      const destinationId = await world.saveDestination(
        destinationInput("Own storage", bucket, keys),
      );
      const { id, manifestUrl } = await createLiveDistribution(page, project, {
        name: "Mobile app",
        destinationId,
      });

      await openStorage(page, admin.organizationSlug, destinationId);
      const blocked = await openDialog(
        page,
        page.getByRole("button", { name: uiText(messages.viewUsage) }),
        uiText(messages.removeBlockedTitle, { name: "Own storage" }),
      );
      await blocked
        .getByRole("link", { name: uiText(messages.openDistribution, { name: "Mobile app" }) })
        .waitFor();
      expect(
        await blocked
          .getByRole("button", { name: uiText(messages.removeDestination), exact: true })
          .count(),
      ).toBe(0);

      expect(await request("DELETE", `/${destinationId}`)).toMatchObject({
        status: 409,
        body: { error: "destination_in_use", details: { activeDistributionCount: 1 } },
      });
      // The live files are in this bucket, so the destination cannot point at another one either.
      const otherBucket = newOwnBucketName();
      await createBucket(otherBucket);
      expect(await request("PATCH", `/${destinationId}`, { bucket: otherBucket })).toMatchObject({
        status: 409,
        body: { error: "destination_location_in_use", details: { distributions: ["Mobile app"] } },
      });
      expect((await readOnlyDestination(organizationId)).row.bucket).toBe(bucket);
      expect(await readLiveStrings(fromThisMachine(manifestUrl))).toEqual(LIVE_STRINGS);

      const revoked = await page.request.post(
        e2eUrl(
          `/api/orgs/${project.organizationSlug}/projects/${project.projectId}/ota-distributions/${id}/revoke`,
        ),
      );
      expect(revoked.ok(), await revoked.text()).toBe(true);
      await openStorage(page, admin.organizationSlug, destinationId);
      const removal = deleteDialog(page, {
        title: uiText(messages.removeTitle, { name: "Own storage" }),
        confirm: uiText(messages.removeDestination),
      });
      await page.getByRole("button", { name: uiText(messages.removeDestination) }).click();
      await removal.confirm.click();
      await removal.dialog.waitFor({ state: "hidden", timeout: BUCKET_CHECK_TIMEOUT_MS });
      await page.getByText(uiText(messages.emptyTitle)).waitFor();
      expect(await readDestinations(organizationId)).toEqual([]);
    },
  );

  // @journey deliver.bucket.roles
  it(
    "lets a translator see the bucket but not change it, and hides it from another workspace",
    { timeout: TEST_TIMEOUT },
    async () => {
      const world = await startWithBucket();
      const { page, admin, organizationId, bucket, keys } = world;
      const destinationId = await world.saveDestination(
        destinationInput("Own storage", bucket, keys),
      );
      const before = await readDestinations(organizationId);
      const changes = [
        ["PATCH", `/${destinationId}`, { name: "Taken over" }],
        ["DELETE", `/${destinationId}`, undefined],
        ["POST", `/${destinationId}/test`, undefined],
        ["GET", `/${destinationId}/usage`, undefined],
      ] as const;

      const translator = await signInMember(page, admin, "translator");
      const translatorAuthorization = await openMembersPage(page, translator.identity);
      await openStorage(page, admin.organizationSlug);
      await page.getByText(uiText(messages.selectOnly)).waitFor();
      await page.getByRole("link", { name: "Own storage", exact: true }).click();
      await page.getByRole("heading", { name: "Own storage", exact: true }).waitFor();
      for (const action of [
        messages.addButton,
        messages.testConnection,
        messages.editDestination,
        messages.removeDestination,
        formMessages.replaceCredentials,
      ]) {
        expect(await page.getByRole("button", { name: uiText(action) }).count()).toBe(0);
      }
      const listed = await orgRequest(
        translatorAuthorization,
        admin.organizationSlug,
        "GET",
        DESTINATIONS_PATH,
      );
      expect(listed.status).toBe(200);
      expect(JSON.stringify(listed.body)).not.toContain(keys.secretAccessKey);
      expect(JSON.stringify(listed.body)).not.toContain(keys.accessKeyId);
      for (const [method, suffix, body] of [
        ["POST", "", destinationInput(`Second ${randomUUID()}`, bucket, keys)] as const,
        ...changes,
      ]) {
        const refused = await orgRequest(
          translatorAuthorization,
          admin.organizationSlug,
          method,
          `${DESTINATIONS_PATH}${suffix}`,
          body,
        );
        expect(refused.status, `${method} ${suffix}`).toBe(403);
      }

      const outsider = await provisionWorkspaceIdentity();
      await page.context().clearCookies();
      await loginAsIdentity(page, outsider);
      const outsiderAuthorization = await openMembersPage(page, outsider);
      await openStorage(page, outsider.organizationSlug, destinationId);
      await page.getByRole("heading", { name: uiText(messages.notFoundTitle) }).waitFor();
      const own = await orgRequest(
        outsiderAuthorization,
        outsider.organizationSlug,
        "GET",
        DESTINATIONS_PATH,
      );
      expect(own).toMatchObject({ status: 200, body: { destinations: [] } });
      const foreign = await orgRequest(
        outsiderAuthorization,
        admin.organizationSlug,
        "GET",
        DESTINATIONS_PATH,
      );
      expect(REFUSED_STATUSES).toContain(foreign.status);
      for (const [method, suffix, body] of changes) {
        const refused = await orgRequest(
          outsiderAuthorization,
          outsider.organizationSlug,
          method,
          `${DESTINATIONS_PATH}${suffix}`,
          body,
        );
        expect(refused.status, `${method} ${suffix}`).toBe(404);
      }
      const outsiderProject = await provisionReleasesFixture(outsider);
      await expect(
        createDistribution(page, outsiderProject, { name: "Borrowed", destinationId }),
      ).rejects.toThrow("destination_not_found");

      expect(await readDestinations(organizationId)).toEqual(before);
      expect(await listBucket(bucket)).toEqual([]);
    },
  );
});
