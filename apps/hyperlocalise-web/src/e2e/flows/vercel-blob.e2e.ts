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

import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { projectFilesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser, waitForSettledPage } from "../fixtures/browser";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createApiKey, publicApiRequest, waitForStrings } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const BLOB_HOST = "blob.localhost:4030";

describe("Vercel Blob storage", () => {
  useE2eBrowser();

  // @journey files.upload.blob
  it("stores an upload that asks for it, through a signed link that cannot be changed", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const { projectId, organizationId } = await provisionNativeProjectFixture(identity, "Blob E2E");
    const { secret } = await createApiKey(page, identity);

    // The web app asks for S3, so ask for Vercel Blob in its place.
    await page.route("**/v1/orgs/*/uploads", async (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown> | null;
      await route.continue(
        body ? { postData: JSON.stringify({ ...body, storageProvider: "vercel_blob" }) } : {},
      );
    });
    await page.goto(
      e2eUrl(organizationPath(identity.organizationSlug, `/projects/${projectId}/files`)),
      { waitUntil: "domcontentloaded", timeout: 60_000 },
    );
    // A click before the page hydrates does nothing.
    await page
      .getByRole("button", { name: uiText(projectFilesPageContentMessages.addFiles) })
      .first()
      .waitFor({ state: "visible" });
    await waitForSettledPage(page);
    const filename = `blob-${randomUUID().slice(0, 8)}.json`;
    const content = JSON.stringify({ welcome: "Welcome back" });
    const [fileChooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 30_000 }),
      page
        .getByRole("button", { name: uiText(projectFilesPageContentMessages.addFiles) })
        .first()
        .click(),
    ]);
    await fileChooser.setFiles({
      name: filename,
      mimeType: "application/json",
      buffer: Buffer.from(content),
    });
    const [request] = await Promise.all([
      page.waitForRequest(
        (sent) => sent.method() === "PUT" && new URL(sent.url()).host === BLOB_HOST,
        { timeout: 60_000 },
      ),
      page
        .getByRole("button", { name: uiText(projectFilesPageContentMessages.upload), exact: true })
        .click(),
    ]);

    // Not signed for this file name. The mock's port is also open on localhost, and the signature
    // does not cover the host.
    const changed = new URL(request.url());
    changed.hostname = "localhost";
    changed.searchParams.set("pathname", `${changed.searchParams.get("pathname")}-other`);
    const refused = await fetch(changed, {
      method: "PUT",
      headers: { "x-content-type": "application/json" },
      body: content,
    });
    expect(refused.status).toBe(403);

    const [string] = await waitForStrings(secret, projectId, filename, 1);
    expect(string!.sourceText).toBe("Welcome back");

    const [stored] = await db
      .select({ id: schema.storedFiles.id, provider: schema.storedFiles.storageProvider })
      .from(schema.storedFiles)
      .where(
        and(
          eq(schema.storedFiles.organizationId, organizationId),
          eq(schema.storedFiles.filename, filename),
        ),
      );
    expect(stored!.provider).toBe("vercel_blob");
    const download = await publicApiRequest(secret, `/v1/files/${stored!.id}/download`);
    expect(download.status).toBe(200);
    expect(await download.text()).toBe(content);
  }, 240_000);
});
