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
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db } from "@/lib/database/client";
import { createStoredFile } from "@/lib/file-storage/records";

import { loadScannedPdfText, saveScannedPdfText } from "./scanned-pdf-text";

const { cleanup, createStoredProjectFixture } = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await cleanup();
});

async function createScope() {
  const { organization, project } = await createStoredProjectFixture();
  return { organizationId: organization.id, projectId: project.id };
}

let scope: Awaited<ReturnType<typeof createScope>>;

beforeEach(async () => {
  scope = await createScope();
});

async function storeScan(owner: typeof scope, content = "scan") {
  const file = await createStoredFile({
    ...owner,
    role: "source",
    sourceKind: "repository_file",
    filename: "scan.pdf",
    contentType: "application/pdf",
    content: Buffer.from(content),
    metadata: {},
  });
  return { organizationId: owner.organizationId, storedFileId: file.id };
}

describe("text of scanned PDFs", () => {
  it("is found for the file and for a copy of it in the workspace", async () => {
    const original = await storeScan(scope);
    const copy = await storeScan(scope);
    const otherScan = await storeScan(scope, "another scan");
    await expect(loadScannedPdfText(original)).resolves.toBeNull();

    await saveScannedPdfText({ ...original, pages: [["Terms"], []] });

    await expect(loadScannedPdfText(original)).resolves.toEqual([["Terms"], []]);
    await expect(loadScannedPdfText(copy)).resolves.toEqual([["Terms"], []]);
    await expect(loadScannedPdfText(otherScan)).resolves.toBeNull();
  });

  it("stays as it was saved first", async () => {
    const original = await storeScan(scope);
    const copy = await storeScan(scope);

    await expect(saveScannedPdfText({ ...original, pages: [["First"]] })).resolves.toEqual([
      ["First"],
    ]);
    await expect(saveScannedPdfText({ ...original, pages: [["Second"]] })).resolves.toEqual([
      ["First"],
    ]);
    await expect(saveScannedPdfText({ ...copy, pages: [["Third"]] })).resolves.toEqual([["First"]]);
  });

  it("does not reach another workspace with the same file", async () => {
    const original = await storeScan(scope);
    await saveScannedPdfText({ ...original, pages: [["Private"]] });
    const other = await createScope();

    await expect(loadScannedPdfText(await storeScan(other))).resolves.toBeNull();
    await expect(
      loadScannedPdfText({ ...original, organizationId: other.organizationId }),
    ).resolves.toBeNull();
  });
});
