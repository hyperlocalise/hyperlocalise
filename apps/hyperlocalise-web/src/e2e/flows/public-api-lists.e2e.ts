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
 *
 * Reads the long lists of the public API page by page with `nextCursor`, while rows are added and
 * deleted. With an offset such a change shifts the rows, so a script would miss some or read some
 * twice. The size of a list does not matter to this: a cursor names the last row that was read.
 */
import { describe, expect, it } from "vite-plus/test";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile } from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { seedMemory, seedMemoryEntries } from "../helpers/library-fixture";
import {
  createApiKey,
  expectRefused,
  jsonRequest,
  publicApiDelete,
  publicApiJson,
} from "../helpers/public-api";

const TEST_TIMEOUT_MS = 180_000;
/** The most rows of a page. */
const PAGE = 100;
const ROWS = 250;

type Page = { limit: number; offset: number; total: number; nextCursor?: string };
/** A page of a list: what names each of its rows, and where the next page starts. */
type ReadPage = (cursor?: string) => Promise<{ rows: string[]; page: Page }>;

/** Reads a list to its end. `meanwhile` runs once, after the first page. */
async function readToTheEnd(read: ReadPage, meanwhile?: () => Promise<void>) {
  const pages = [await read()];
  await meanwhile?.();
  for (let cursor = pages[0]!.page.nextCursor; cursor; cursor = pages.at(-1)!.page.nextCursor) {
    pages.push(await read(cursor));
    expect(pages.length, "pages of a list").toBeLessThan(10);
  }
  return {
    rows: pages.flatMap(({ rows }) => rows),
    pages: pages.map(({ rows, page: { offset, total } }) => ({ rows: rows.length, offset, total })),
  };
}

function query(parameters: Record<string, string | undefined>) {
  const given = Object.entries(parameters).filter((entry): entry is [string, string] =>
    Boolean(entry[1]),
  );
  return new URLSearchParams(given).toString();
}

const keyOf = (index: number) => `item.${String(index).padStart(3, "0")}`;
const KEYS = Array.from({ length: ROWS }, (_, index) => keyOf(index));

/** A key with every scope, and a project whose file has 250 strings, translated into French. */
async function provisionLongFile() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { secret } = await createApiKey(page, identity);
  const project = await provisionNativeProjectFixture(identity, "Long lists E2E");
  const file = await seedSourceFile(
    project,
    "locales/long.json",
    KEYS.map((key) => ({ key, sourceText: `Text of ${key}`, text: `Texte de ${key}` })),
  );
  return { secret, project, file, projectPath: `/v1/projects/${project.projectId}` };
}

describe("long lists in the public API", () => {
  useE2eBrowser();

  // @journey dev.api.pages
  it(
    "gives every string and translation once while others are added and deleted",
    async () => {
      const { secret, file, projectPath } = await provisionLongFile();
      const deleteString = (key: string) =>
        publicApiDelete(secret, `${projectPath}/strings/${file.keyIds[key]}`);

      const readStrings: ReadPage = async (cursor) => {
        const { strings, pagination } = await publicApiJson<{
          strings: Array<{ key: string }>;
          pagination: Page;
        }>(secret, `${projectPath}/strings?${query({ limit: String(PAGE), cursor })}`);
        return { rows: strings.map(({ key }) => key), page: pagination };
      };
      const strings = await readToTheEnd(readStrings, async () => {
        // Two that were read go, one comes before the place that was reached, and one after it.
        await deleteString(keyOf(0));
        await deleteString(keyOf(50));
        for (const key of ["item.010b", "item.150b"]) {
          await publicApiJson(
            secret,
            `${projectPath}/strings`,
            201,
            jsonRequest("POST", { key, sourceText: `Text of ${key}`, filePath: file.sourcePath }),
          );
        }
      });
      expect(strings.rows).toEqual([...KEYS, "item.150b"].toSorted());
      // The total is the list's size when it was first asked for.
      expect(strings.pages).toEqual([
        { rows: 100, offset: 0, total: ROWS },
        { rows: 100, offset: 100, total: ROWS },
        { rows: 51, offset: 200, total: ROWS },
      ]);

      // Its translations, of which the two deleted strings took theirs along.
      const readTranslations: ReadPage = async (cursor) => {
        const { translations, pagination } = await publicApiJson<{
          translations: Array<{ key: string; text: string }>;
          pagination: Page;
        }>(
          secret,
          `${projectPath}/translations?${query({ locale: "fr-FR", limit: String(PAGE), cursor })}`,
        );
        return { rows: translations.map(({ text }) => text), page: pagination };
      };
      const left = KEYS.filter((key) => key !== keyOf(0) && key !== keyOf(50));
      const translations = await readToTheEnd(readTranslations, () => deleteString(keyOf(1)));
      expect(translations.rows).toEqual(left.map((key) => `Texte de ${key}`));
      expect(translations.pages.map(({ total }) => total)).toEqual([248, 248, 248]);

      // A search has its filters in its body. The last page is a full one.
      const readSearch: ReadPage = async (cursor) => {
        const { strings: found, pagination } = await publicApiJson<{
          strings: Array<{ key: string }>;
          pagination: Page;
        }>(
          secret,
          `${projectPath}/strings/search`,
          200,
          jsonRequest("POST", { keyPrefix: "item.2", limit: 25, ...(cursor ? { cursor } : {}) }),
        );
        return { rows: found.map(({ key }) => key), page: pagination };
      };
      const search = await readToTheEnd(readSearch);
      expect(search.rows).toEqual(KEYS.slice(200));
      expect(search.pages).toEqual([
        { rows: 25, offset: 0, total: 50 },
        { rows: 25, offset: 25, total: 50 },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.api.pages
  it(
    "gives every entry of a translation memory once while the newest ones come in",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const { secret } = await createApiKey(page, identity);
      const { organizationId } = await provisionNativeProjectFixture(identity, "Long memory E2E");
      const memory = await seedMemory(organizationId);
      const texts = KEYS.map((key) => `Text of ${key}`);
      // Saved together, so all of them have the same time, which orders this list.
      await seedMemoryEntries(
        memory.id,
        Object.fromEntries(texts.map((text) => [text, `[fr-FR] ${text}`])),
      );

      let firstEntry = "";
      const entriesPath = `/v1/translation-memories/${memory.id}/entries`;
      const readEntries: ReadPage = async (cursor) => {
        const { entries, pagination } = await publicApiJson<{
          entries: Array<{ id: string; sourceText: string }>;
          pagination: Page;
        }>(secret, `${entriesPath}?${query({ limit: String(PAGE), cursor })}`);
        firstEntry ||= entries[0]!.id;
        return { rows: entries.map(({ sourceText }) => sourceText), page: pagination };
      };
      const { rows, pages } = await readToTheEnd(readEntries, async () => {
        // The newest entries are listed first, before the place that was reached.
        await seedMemoryEntries(memory.id, { "A newer text": "Un texte plus récent" });
        await publicApiDelete(secret, `${entriesPath}/${firstEntry}`);
      });
      expect(rows).toHaveLength(ROWS);
      expect(rows.toSorted()).toEqual(texts);
      expect(pages.map(({ total }) => total)).toEqual([ROWS, ROWS, ROWS]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.api.pages
  it(
    "refuses a cursor with an offset, of another list, or with other filters",
    async () => {
      const { secret, projectPath } = await provisionLongFile();
      const stringsPath = `${projectPath}/strings`;
      const { pagination } = await publicApiJson<{ pagination: Page }>(
        secret,
        `${stringsPath}?limit=10&search=Text`,
      );
      const cursor = pagination.nextCursor!;
      expect(cursor).toBeTruthy();

      for (const path of [
        `${stringsPath}?${query({ limit: "10", search: "Text", cursor, offset: "10" })}`,
        `${stringsPath}?${query({ limit: "10", search: "item", cursor })}`,
        `${stringsPath}?${query({ limit: "10", cursor })}`,
        `${stringsPath}?${query({ limit: "10", search: "Text", cursor: "not-a-cursor" })}`,
        `${projectPath}/translations?${query({ limit: "10", cursor })}`,
      ]) {
        await expectRefused(secret, path, undefined, 400, "invalid_cursor");
      }

      // The size of a page is no filter: it may change on the way.
      const next = await publicApiJson<{ strings: Array<{ key: string }> }>(
        secret,
        `${stringsPath}?${query({ limit: "20", search: "Text", cursor })}`,
      );
      expect(next.strings.map(({ key }) => key)).toEqual(KEYS.slice(10, 30));
    },
    TEST_TIMEOUT_MS,
  );
});
