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
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { tmImportAttemptDetailMessages as reportMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/imports/[attemptId]/_components/tm-import-attempt-detail.messages";
import { tmImportHistoryMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/tm-import-history.messages";
import { translationMemoryDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/[memoryId]/_components/translation-memory-detail-page-content.messages";

import { callGoSvc, goSvcOrgUrl, type GoSvcAuth } from "./glossary-access-fixture";
import { chooseMenuItem, waitForMemoryImport, waitForPathId } from "./library-fixture";
import { memoryMenuButton, openMemoryPage, readAttempt } from "./translation-memory-fixture";
import { uiText } from "./ui-text";

const UI_WAIT = { timeout: 30_000 };

/** A memory of the connected TMS, as go-svc lists it. */
export type TmsMemory = {
  externalId: string;
  name: string;
  sourceLocale: string | null;
  targetLocales: string[];
  segmentCount?: number;
};

/** The translation memories of the workspace's connected TMS. The app has no page that lists them. */
export async function listTmsMemories(auth: GoSvcAuth, organizationSlug: string) {
  const answer = await callGoSvc(
    auth,
    "GET",
    goSvcOrgUrl(auth, organizationSlug, "tms", "translation-memories"),
  );
  if (answer.status !== 200) {
    throw new Error(`Listing the TMS's memories answered ${answer.status}: ${answer.text}`);
  }
  return JSON.parse(answer.text) as {
    connection: { credentialId: string; providerKind: string } | null;
    memories: TmsMemory[];
  };
}

/** Asks go-svc to copy a memory of the TMS into this one, and returns its answer. */
export async function startTmsMemoryCopy(
  auth: GoSvcAuth,
  organizationSlug: string,
  memoryId: string,
  source: { credentialId: string; externalId: string },
) {
  const answer = await callGoSvc(
    auth,
    "POST",
    goSvcOrgUrl(
      auth,
      organizationSlug,
      "translation-memories",
      memoryId,
      "entries",
      "import",
      "from-tms",
    ),
    source,
  );
  return {
    status: answer.status,
    body: JSON.parse(answer.text) as { attemptId?: string; error?: string; message?: string },
  };
}

/** Copies a memory of the TMS into this one, and returns the attempt once it completed or failed. */
export async function copyTmsMemory(
  auth: GoSvcAuth,
  organizationSlug: string,
  memoryId: string,
  source: { credentialId: string; externalId: string },
) {
  const started = await startTmsMemoryCopy(auth, organizationSlug, memoryId, source);
  expect(started).toMatchObject({ status: 202, body: { status: "upload_pending" } });
  const attemptId = started.body.attemptId!;
  await waitForMemoryImport(attemptId, ["completed", "partially_successful", "failed"]);
  return readAttempt(attemptId);
}

/** Opens a run's report from the memory's **Import/export history**, by its file name. */
export async function openImportReport(
  page: Page,
  organizationSlug: string,
  memoryId: string,
  filename: string,
) {
  await openMemoryPage(page, organizationSlug, memoryId);
  await chooseMenuItem(
    page,
    memoryMenuButton(page),
    uiText(translationMemoryDetailPageContentMessages.importHistory),
  );
  const history = page.getByRole("dialog", { name: uiText(tmImportHistoryMessages.title) });
  // The newest run is first.
  await history.getByText(filename, { exact: true }).first().waitFor(UI_WAIT);
  await history
    .getByRole("link", { name: uiText(tmImportHistoryMessages.viewReport), exact: true })
    .or(history.getByRole("button", { name: uiText(tmImportHistoryMessages.viewReport) }))
    .first()
    .click(UI_WAIT);
  const attemptId = await waitForPathId(page, /\/translation-memories\/[^/]+\/imports\/[^/]+$/);
  const report = page.getByTestId("page-translation-memory-import");
  await report.waitFor({ state: "visible", ...UI_WAIT });
  await report.getByText(filename, { exact: true }).first().waitFor(UI_WAIT);
  return { attemptId, report };
}

/** The number an open report shows for one of its results, such as **Created**. */
export async function readReportCount(
  report: Awaited<ReturnType<typeof openImportReport>>["report"],
  result: "totalRead" | "created" | "updated" | "variants" | "skipped" | "warnings" | "failedCount",
) {
  const label = report
    .getByRole("term")
    .filter({ hasText: new RegExp(`^${uiText(reportMessages[result])}$`) });
  return Number(await label.locator("xpath=following-sibling::dd").innerText(UI_WAIT));
}
