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

import { beforeAll, describe, expect, it } from "vite-plus/test";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  CHECKOUT,
  CLI_INSTALL_TIMEOUT_MS,
  createHlWorkspace,
  type HlVersion,
  installHl,
} from "../helpers/hl-cli";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { readSourceFiles } from "../helpers/project-files";
import { createApiKey, waitForStrings } from "../helpers/public-api";

const SOURCE_PATH = "locales/en-US.json";
/** The last release that uploads to the web app's older `/api/v1` routes, not to public-api. */
const RELEASED_VERSION = "1.15.1";
const VERSIONS: HlVersion[] = [CHECKOUT, RELEASED_VERSION];
const PUSH = ["sync", "push", "--output", "json"];

describe("hl CLI", () => {
  useE2eBrowser();

  beforeAll(async () => {
    for (const version of VERSIONS) {
      await installHl(version);
    }
  }, CLI_INSTALL_TIMEOUT_MS);

  it.each(VERSIONS)(
    "%s pushes a source file, and its strings are imported",
    async (version) => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "CLI push E2E");
      const { secret } = await createApiKey(page, identity);

      const suffix = randomUUID().slice(0, 8);
      const source = { welcome: `Welcome back ${suffix}`, signOut: `Sign out ${suffix}` };
      const workspace = await createHlWorkspace(version, project, {
        [SOURCE_PATH]: JSON.stringify(source),
      });
      try {
        if (version !== CHECKOUT) {
          expect((await workspace.run(secret, ["version"])).stdout).toBe(`hl: ${version}\n`);
        }
        const push = await workspace.run(secret, PUSH);
        // Compared with stderr, so a failed push shows its reason.
        expect(push).toMatchObject({ exitCode: 0, stderr: "" });
        expect(JSON.parse(push.stdout)).toMatchObject({
          action: "push",
          complete: true,
          plannedFiles: 1,
          uploadedFiles: 1,
          failedItems: 0,
          dryRun: false,
        });
      } finally {
        await workspace.remove();
      }

      const strings = await waitForStrings(secret, project.projectId, SOURCE_PATH, 2);
      const imported = Object.fromEntries(strings.map((item) => [item.key, item.sourceText]));
      expect(imported).toEqual(source);
    },
    240_000,
  );

  it("fails with an unknown key and uploads nothing", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "CLI unknown key E2E");

    const workspace = await createHlWorkspace(CHECKOUT, project, {
      [SOURCE_PATH]: '{"welcome":"Welcome"}',
    });
    try {
      const push = await workspace.run(`hl_${randomUUID()}`, PUSH);
      expect(push.exitCode).toBe(1);
      expect(push.stderr).toContain("hyperlocalise api returned 401");
      expect(JSON.parse(push.stdout)).toMatchObject({
        complete: false,
        uploadedFiles: 0,
        failedItems: 1,
      });
    } finally {
      await workspace.remove();
    }
    expect(await readSourceFiles(project.projectId)).toEqual([]);
  }, 120_000);
});
