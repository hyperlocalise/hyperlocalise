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
import { randomUUID } from "node:crypto";

import {
  CreateAccessKeyCommand,
  CreateUserCommand,
  DeleteAccessKeyCommand,
  IAMClient,
} from "@aws-sdk/client-iam";
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";

import { cdnDestinationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/cdn-destination-form.messages";
import { cdnDestinationsPageContentMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/cdn-destinations-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import { uiText } from "./ui-text";

/** Floci as this machine reaches it. */
const FLOCI_URL = process.env.E2E_FLOCI_URL ?? "http://localhost:4566";
/** Floci as a customer's storage with a public HTTPS address, through the mock gateway. */
export const OWN_STORAGE_URL = "https://storage.customer-bucket.test";
/** Time for the server to check a bucket. */
export const BUCKET_CHECK_TIMEOUT_MS = 30_000;

const clientConfig = {
  endpoint: FLOCI_URL,
  region: "us-east-1",
  credentials: { accessKeyId: "test", secretAccessKey: "test" },
};
const iam = new IAMClient(clientConfig);
const s3 = new S3Client({ ...clientConfig, forcePathStyle: true });

export type AccessKeys = { accessKeyId: string; secretAccessKey: string };

/** A bucket name nobody else uses. `createBucket` in releases-fixture.ts makes the bucket. */
export function newOwnBucketName() {
  return `e2e-own-${randomUUID().slice(0, 12)}`;
}

/** Creates an IAM user in Floci, as a customer would in their own account. Returns its name. */
export async function createStorageUser() {
  const userName = `e2e-storage-${randomUUID().slice(0, 12)}`;
  await iam.send(new CreateUserCommand({ UserName: userName }));
  return userName;
}

/** Adds an access key to an IAM user. Floci refuses a request signed with any other key. */
export async function createAccessKeys(userName: string): Promise<AccessKeys> {
  const { AccessKey: key } = await iam.send(new CreateAccessKeyCommand({ UserName: userName }));
  if (!key?.AccessKeyId || !key.SecretAccessKey) {
    throw new Error(`Floci made no access key for ${userName}`);
  }
  return { accessKeyId: key.AccessKeyId, secretAccessKey: key.SecretAccessKey };
}

/** Deletes an access key, as a customer does after they replaced it. It stops working at once. */
export async function deleteAccessKeys(userName: string, keys: AccessKeys) {
  await iam.send(new DeleteAccessKeyCommand({ UserName: userName, AccessKeyId: keys.accessKeyId }));
}

/** The keys of every object in a bucket. */
export async function listBucket(bucket: string) {
  const { Contents: objects } = await s3.send(new ListObjectsV2Command({ Bucket: bucket }));
  return (objects ?? []).map(({ Key }) => Key!).sort();
}

/** The address of a customer's file as this machine reaches it. */
export function fromThisMachine(url: string) {
  return url.replace(OWN_STORAGE_URL, FLOCI_URL);
}

/** What the API and the form take to save a bucket, with an address the server can reach. */
export function destinationInput(name: string, bucket: string, keys: AccessKeys) {
  return {
    name,
    bucket,
    region: "us-east-1",
    endpoint: OWN_STORAGE_URL,
    publicBaseUrl: `${OWN_STORAGE_URL}/${bucket}`,
    usePathStyle: true,
    ...keys,
  };
}

export type DestinationInput = ReturnType<typeof destinationInput>;

/** The saved destinations of a workspace, with their encrypted keys. */
export async function readDestinations(organizationId: string) {
  return db
    .select()
    .from(schema.organizationCdnDestinations)
    .where(eq(schema.organizationCdnDestinations.organizationId, organizationId));
}

/** Opens Integrations → Storage & delivery, or one destination on it. */
export async function openStorage(page: Page, organizationSlug: string, destinationId?: string) {
  await openPage(
    page,
    organizationPath(
      organizationSlug,
      `/settings/integrations/storage${destinationId ? `?destination=${destinationId}` : ""}`,
    ),
    "page-storage-settings",
  );
}

/** Opens the form for S3-compatible storage, from the storage page. */
export async function openDestinationForm(page: Page) {
  const awsForm = await openDialog(
    page,
    page.getByRole("button", { name: uiText(messages.addButton) }),
    uiText(formMessages.addAwsTitle),
  );
  await awsForm.getByRole("combobox", { name: uiText(formMessages.providerLabel) }).click();
  await page.getByRole("option", { name: uiText(formMessages.providerCompatible) }).click();
  // The title follows the provider.
  const form = page.getByRole("dialog", { name: uiText(formMessages.addCompatibleTitle) });
  await form.waitFor({ state: "visible" });
  return form;
}

/** Types access keys in the form of a new bucket, or in the one that replaces keys. */
export async function fillAccessKeys(form: Locator, keys: AccessKeys) {
  await form
    .getByRole("textbox", { name: uiText(formMessages.accessKeyLabel), exact: true })
    .fill(keys.accessKeyId);
  // A password field has no role.
  await form
    .getByLabel(uiText(formMessages.secretKeyLabel), { exact: true })
    .fill(keys.secretAccessKey);
}

export async function fillDestinationForm(form: Locator, input: DestinationInput) {
  const fields = [
    [formMessages.nameLabel, input.name],
    [formMessages.bucketLabel, input.bucket],
    [formMessages.regionLabel, input.region],
    [formMessages.endpointLabel, input.endpoint],
    [formMessages.publicBaseUrlLabel, input.publicBaseUrl],
  ] as const;
  for (const [label, value] of fields) {
    await form.getByRole("textbox", { name: uiText(label), exact: true }).fill(value);
  }
  await fillAccessKeys(form, input);
}
