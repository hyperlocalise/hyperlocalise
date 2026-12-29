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
import { distributionsMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect } from "vite-plus/test";

import { DEFAULT_APP_LOCALE, type AppLocale } from "@/lib/app-i18n/locales";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { db, schema } from "@/lib/database/client";
import {
  encryptProviderCredential,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";

import { e2eUrl, organizationPath } from "../constants";
import { loginAsAdmin, openPage, waitForSettledPage } from "../fixtures/browser";
import { seedSourceFile, type SeededString } from "./content-editor-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import { provisionNativeProjectFixture, type NativeProjectFixture } from "./issue-sheet-fixture";
import { openMembersPage, orgRequest } from "./members";
import { uiText } from "./ui-text";
import { releaseReviewDialogMessages } from "@/packages/releases/reviewing-releases/release-review-dialog.messages";
import { distributionDetailMessages } from "@/packages/releases/viewing-distributions/distribution-detail.messages";

/** Time for the server to compare, upload or move a release. */
export const RELEASE_TIMEOUT_MS = 30_000;
/** Floci as this machine reaches it, and as the web app's container does. */
const HOST_S3_URL = "http://localhost:4566";
const STACK_S3_URL = "http://floci:4566";
const S3_REGION = "us-east-1";
/** The only credentials Floci accepts. */
const S3_CREDENTIALS = { accessKeyId: "test", secretAccessKey: "test" };

export const SOURCE_PATH = "locales/app.json";
/** A release serves each file under its own name, without the folders. */
const EXPORT_NAME = "app.json";
/** Two approved strings, and one a release must leave out. */
export const RELEASE_STRINGS = [
  { key: "greeting", sourceText: "Hello", text: "Bonjour", status: "approved" },
  { key: "farewell", sourceText: "Goodbye", text: "Au revoir", status: "approved" },
  { key: "save", sourceText: "Save", text: "Enregistrer", status: "needs_review" },
] as const satisfies readonly SeededString[];

export type ReleasesFixture = NativeProjectFixture & { fileId: string };

/** A project with one source file, ready to publish. */
export async function provisionReleasesFixture(
  identity: EmulatorIdentity,
  options: {
    namePrefix?: string;
    targetLocales?: string[];
    strings?: readonly SeededString[];
  } = {},
): Promise<ReleasesFixture> {
  const project = await provisionNativeProjectFixture(
    identity,
    options.namePrefix ?? "Releases E2E",
    { targetLocales: options.targetLocales },
  );
  await seedSourceFile(project, SOURCE_PATH, options.strings ?? RELEASE_STRINGS);
  const [file] = await db
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(eq(schema.repositorySourceFiles.projectId, project.projectId));
  return { ...project, fileId: file!.id };
}

/** An admin, and what they send go-svc as themselves. */
export async function signInWithHyperlab(page: Page) {
  const identity = await loginAsAdmin(page);
  return { identity, authorization: await openMembersPage(page, identity) };
}

/**
 * Opens a project's Releases page, such as with `{ tab: "experiments" }`. For a language other than
 * English, set the account's language first with `setAppearance`.
 */
export async function openReleases(
  page: Page,
  project: NativeProjectFixture,
  query: Record<string, string> = {},
  locale: AppLocale = DEFAULT_APP_LOCALE,
) {
  const search = new URLSearchParams(query).toString();
  await openPage(
    page,
    rewriteAppLocalePath(
      organizationPath(
        project.organizationSlug,
        `/projects/${project.projectId}/releases${search ? `?${search}` : ""}`,
      ),
      locale,
    ),
    "page-project-releases",
  );
  await waitForSettledPage(page);
}

/** Opens a Hyperlab page, such as `experiments/new`, and waits for the page with this test ID. */
export async function openHyperlab(
  page: Page,
  organizationSlug: string,
  path: string,
  testId: `page-hyperlab${string}`,
) {
  await openPage(page, organizationPath(organizationSlug, `/hyperlab/${path}`), testId);
  await waitForSettledPage(page);
}

/** The API address of a project's distributions, or of a path below it. */
export function distributionsUrl(project: NativeProjectFixture, suffix = "") {
  return e2eUrl(
    `/api/orgs/${project.organizationSlug}/projects/${project.projectId}/ota-distributions${suffix}`,
  );
}

/** Changes a distribution as the person signed in on this page, through the app's API. */
export async function distributionRequest(
  page: Page,
  project: NativeProjectFixture,
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  data?: unknown,
) {
  const response = await page.request.fetch(distributionsUrl(project, path), { method, data });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
}

type SeededDistribution = { id: string; publicHash: string; manifestUrl: string | null };

/** Creates a distribution as the person signed in on this page, through the app's API. */
export async function createDistribution(
  page: Page,
  project: ReleasesFixture,
  input: { name: string; locales?: string[]; destinationId?: string },
): Promise<SeededDistribution> {
  const response = await page.request.post(distributionsUrl(project), {
    data: { format: "json", fileIds: [project.fileId], locales: ["fr-FR"], ...input },
  });
  const text = await response.text();
  expect(response.ok(), text).toBe(true);
  return (JSON.parse(text) as { distribution: SeededDistribution }).distribution;
}

/** Publishes what is approved now, as the person signed in on this page. Returns its address. */
export async function publishDistribution(
  page: Page,
  project: NativeProjectFixture,
  distributionId: string,
): Promise<string> {
  const response = await page.request.post(
    distributionsUrl(project, `/${distributionId}/release`),
    { data: {} },
  );
  const text = await response.text();
  expect(response.ok(), text).toBe(true);
  return (JSON.parse(text) as { receipt: { manifestUrl: string } }).receipt.manifestUrl;
}

/** Creates a distribution with a first release. */
export async function createLiveDistribution(
  page: Page,
  project: ReleasesFixture,
  input: Parameters<typeof createDistribution>[2],
) {
  const { id } = await createDistribution(page, project, input);
  return { id, manifestUrl: await publishDistribution(page, project, id) };
}

/** The status an app gets at a public address, read around any cache. */
export async function publicStatus(url: string) {
  const response = await fetch(url, { cache: "no-store" });
  await response.body?.cancel();
  return response.status;
}

export async function readPublicJson<T = Record<string, unknown>>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  expect(response.status, url).toBe(200);
  return (await response.json()) as T;
}

/** What apps get in one language, from the release at this manifest address. */
export async function readLiveStrings(manifestUrl: string, locale = "fr-FR") {
  return readPublicJson(manifestUrl.replace(/manifest\.json$/, `content/${locale}/${EXPORT_NAME}`));
}

/** Changes a translation as if someone had saved it in the editor. */
export async function changeTranslation(
  project: NativeProjectFixture,
  key: string,
  change: { text?: string; status?: "needs_review" | "approved" },
  targetLocale = "fr-FR",
) {
  const keys = schema.projectTranslationKeys;
  const [row] = await db
    .select({ id: keys.id })
    .from(keys)
    .where(and(eq(keys.projectId, project.projectId), eq(keys.key, key)));
  const translations = schema.projectTranslations;
  const changed = await db
    .update(translations)
    .set(change)
    .where(
      and(eq(translations.translationKeyId, row!.id), eq(translations.targetLocale, targetLocale)),
    )
    .returning({ id: translations.id });
  expect(changed).toHaveLength(1);
}

/**
 * Sets the theme and language of the account. The app follows the account, so changing the page's
 * address or its local storage has no lasting effect.
 */
export async function setAppearance(
  project: NativeProjectFixture,
  appearance: { theme?: "light" | "dark"; locale?: AppLocale },
) {
  await db
    .insert(schema.userPreferences)
    .values({
      userId: project.userId,
      theme: "light",
      locale: DEFAULT_APP_LOCALE,
      timezone: "UTC",
      hourCycle: "h23",
      ...appearance,
    })
    .onConflictDoUpdate({ target: schema.userPreferences.userId, set: appearance });
}

/** Creates a bucket in Floci, as a customer would in their own account. */
export async function createBucket(bucket: string) {
  const client = new S3Client({
    region: S3_REGION,
    endpoint: HOST_S3_URL,
    forcePathStyle: true,
    credentials: S3_CREDENTIALS,
  });
  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
  } finally {
    client.destroy();
  }
}

/**
 * Saves a customer's S3 destination that points at Floci. Written to the database without a check, so
 * the bucket can be missing. `own-bucket-fixture.ts` saves one through the app.
 */
export async function seedDestination(
  project: NativeProjectFixture,
  input: { name: string; bucket: string },
) {
  const encrypted = unwrapProviderCredentialCrypto(
    encryptProviderCredential(JSON.stringify(S3_CREDENTIALS)),
  );
  const [destination] = await db
    .insert(schema.organizationCdnDestinations)
    .values({
      organizationId: project.organizationId,
      name: input.name,
      bucket: input.bucket,
      region: S3_REGION,
      endpoint: STACK_S3_URL,
      publicBaseUrl: `${HOST_S3_URL}/${input.bucket}`,
      usePathStyle: true,
      maskedSecretSuffix: "test",
      encryptionAlgorithm: encrypted.algorithm,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyVersion: encrypted.keyVersion,
    })
    .returning({ id: schema.organizationCdnDestinations.id });
  return destination!.id;
}

/** Opens the review from the distribution that is open, and waits for the comparison. */
export async function openReview(page: Page, name: string, options: { isFirst?: boolean } = {}) {
  await page
    .getByTestId("distribution-detail")
    .getByRole("button", {
      name: uiText(
        options.isFirst ? distributionDetailMessages.reviewFirst : distributionsMessages.openReview,
      ),
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog", {
    name: uiText(releaseReviewDialogMessages.title, { name }),
  });
  await dialog
    .getByRole("group", { name: uiText(releaseReviewDialogMessages.changeFilterLabel) })
    .waitFor({ state: "visible", timeout: RELEASE_TIMEOUT_MS });
  return dialog;
}

/** Opens the "…" menu of a distribution's row, or of its own page, and returns one of its actions. */
export async function distributionAction(
  page: Page,
  name: string,
  action: MessageDescriptor,
  on: "list" | "page" = "page",
) {
  await distributionMenu(page, name, on).click();
  return page.getByRole("menuitem", { name: uiText(action), exact: true });
}

export function distributionMenu(page: Page, name: string, on: "list" | "page" = "page") {
  const label =
    on === "list" ? distributionsMessages.rowMenu : distributionDetailMessages.moreActions;
  return page.getByRole("button", { name: uiText(label, { name }), exact: true });
}

type SeededVariant = {
  key: string;
  isControl?: boolean;
  /** Hundredths of a percent. The variants of one experiment add up to 10,000. */
  rolloutPercentage: number;
  distributionId?: string;
  /** Two versions can turn on the same new flag, each with its own JSON value. */
  flags?: { newFlagKey: string; payload?: unknown }[];
};

/** Creates an experiment through go-svc, and turns it on when asked. Returns its id. */
export async function seedExperiment(
  authorization: string,
  organizationSlug: string,
  input: {
    name: string;
    variants: SeededVariant[];
    audienceId?: string;
    /** ISO time. Starts now when left out, and ends three months from now. */
    startAt?: string;
    isActive?: boolean;
  },
) {
  const { isActive, ...body } = input;
  const created = await orgRequest(
    authorization,
    organizationSlug,
    "POST",
    "/hyperlab/experiments",
    { kind: "ab", ...body },
  );
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const { id } = created.body.experiment as { id: string };
  if (isActive) {
    const activated = await orgRequest(
      authorization,
      organizationSlug,
      "PUT",
      `/hyperlab/experiments/${id}`,
      { status: "active" },
    );
    expect(activated.status, JSON.stringify(activated.body)).toBe(200);
  }
  return id;
}

/** Two versions with half of the visitors each. The second one turns a flag on. */
export function evenVariants(
  flagKey: string,
  packs: { control?: string; treatment?: string } = {},
): SeededVariant[] {
  return [
    {
      key: "control",
      isControl: true,
      rolloutPercentage: 5_000,
      distributionId: packs.control,
      flags: [{ newFlagKey: `${flagKey}-control` }],
    },
    {
      key: "treatment",
      rolloutPercentage: 5_000,
      distributionId: packs.treatment,
      flags: [{ newFlagKey: flagKey }],
    },
  ];
}
