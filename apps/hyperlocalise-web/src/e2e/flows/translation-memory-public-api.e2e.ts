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
 * Translation memory import, export and entries through the public API, as a customer's script uses
 * them with an API key. These imports are written at once, without a preview.
 */
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import { signInMember } from "../helpers/content-editor-fixture";
import { localIds, seedMemory } from "../helpers/library-fixture";
import { seedRoleMemory } from "../helpers/memory-role-fixture";
import { createApiKey, publicApiJson, publicApiRequest } from "../helpers/public-api";
import {
  countAttempts,
  entryRow,
  type MemoryUnit,
  openMemoryPage,
  readAttempt,
  readDiagnostics,
  readExportedFile,
  readMemoryContent,
  type SeedEntry,
  seedEntries,
  snapshotEntries,
} from "../helpers/translation-memory-fixture";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const CSV_HEADER = "source_locale,target_locale,source_text,target_text";
const APPROVED: SeedEntry = { sourceText: "Save changes", targetText: "Enregistrer" };

type ImportReport = {
  importAttemptId: string;
  totalRead: number;
  created: number;
  updated: number;
  skipped: number;
  warned: number;
  failed: number;
  issues: { severity: string; code: string; message: string }[];
};

type ApiEntry = {
  id: string;
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  targetText: string;
  reviewStatus: string;
  provenance: string;
};

type EntryList = {
  entries: ApiEntry[];
  pagination: { limit: number; offset: number; total: number };
};

type ImportOptions = { reviewStatus?: "approved"; conflictMode?: "overwrite" };

/** Another tool's file: a unit in two languages, one source with two meanings, and a draft. */
const TMX = `<?xml version="1.0" encoding="UTF-8"?>
<tmx version="1.4">
  <header srclang="en-US" datatype="plaintext" segtype="sentence" adminlang="en" creationtool="E2E" creationtoolversion="1" o-tmf="E2E"/>
  <body>
    <tu tuid="checkout.pay">
      <tuv xml:lang="en-US"><seg>Pay now</seg></tuv>
      <tuv xml:lang="fr-FR"><seg>Payer</seg></tuv>
      <tuv xml:lang="ja-JP"><seg>今すぐ支払う</seg></tuv>
    </tu>
    <tu>
      <prop type="x-context">Verb</prop>
      <tuv xml:lang="en-US"><seg>Open</seg></tuv>
      <tuv xml:lang="fr-FR"><seg>Ouvrir</seg></tuv>
    </tu>
    <tu>
      <prop type="x-context">Adjective</prop>
      <tuv xml:lang="en-US"><seg>Open</seg></tuv>
      <tuv xml:lang="fr-FR"><seg>Ouvert</seg></tuv>
    </tu>
    <tu>
      <prop type="x-review-status">pending</prop>
      <tuv xml:lang="en-US"><seg>Terms &amp; conditions</seg></tuv>
      <tuv xml:lang="fr-FR"><seg>Conditions « générales »</seg></tuv>
    </tu>
  </body>
</tmx>`;

/** An approved entry from English to French, as the database or a file holds it. */
function unit(fields: Partial<MemoryUnit>): MemoryUnit {
  return {
    sourceLocale: "en-US",
    targetLocale: "fr-FR",
    sourceText: "",
    targetText: "",
    reviewStatus: "approved",
    externalKey: "",
    stringKey: "",
    context: "",
    project: "",
    ...fields,
  };
}

/** What a memory holds after it imports `TMX` as approved, in the order of `sortUnits`. */
const TMX_ENTRIES = [
  unit({ sourceText: "Open", targetText: "Ouvert", context: "Adjective" }),
  unit({ sourceText: "Open", targetText: "Ouvrir", context: "Verb" }),
  unit({ sourceText: "Pay now", targetText: "Payer", externalKey: "tmx:checkout.pay:fr-FR" }),
  // The file's own status is stricter than the import's.
  unit({
    sourceText: "Terms & conditions",
    targetText: "Conditions « générales »",
    reviewStatus: "pending",
  }),
  unit({
    targetLocale: "ja-JP",
    sourceText: "Pay now",
    targetText: "今すぐ支払う",
    externalKey: "tmx:checkout.pay:ja-JP",
  }),
];

const apiPath = (memoryId: string, rest = "") => `/v1/translation-memories/${memoryId}${rest}`;

/** Signs in as a new admin with empty memories and an API key with every permission. */
async function signInWithKey(page: Page, memoryCount: number) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId } = await localIds(identity);
  const memoryIds: string[] = [];
  for (let index = 0; index < memoryCount; index += 1) {
    memoryIds.push((await seedMemory(organizationId)).id);
  }
  const { secret } = await createApiKey(page, identity);
  return { identity, slug: identity.organizationSlug, organizationId, memoryIds, secret };
}

/** An import request that sends the file as a form, as `curl -F file=@name` does. */
function fileUpload(name: string, content: string, options: ImportOptions = {}): RequestInit {
  const body = new FormData();
  body.set("file", new Blob([content], { type: "application/octet-stream" }), name);
  for (const [field, value] of Object.entries(options)) {
    body.set(field, value);
  }
  return { method: "POST", body };
}

/** Imports a file, whose name gives its format, and returns the report the API answers with. */
async function importFile(
  secret: string,
  memoryId: string,
  name: string,
  content: string,
  options?: ImportOptions,
) {
  const { import: report } = await publicApiJson<{ import: ImportReport }>(
    secret,
    apiPath(memoryId, "/import"),
    201,
    fileUpload(name, content, options),
  );
  return report;
}

/** Downloads an export. `query` is empty for the defaults: TMX with approved entries only. */
async function exportFile(secret: string, memoryId: string, query = "") {
  const response = await publicApiRequest(secret, apiPath(memoryId, `/export${query}`));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toMatch(/^attachment;/);
  return Buffer.from(await response.arrayBuffer());
}

/** The status and error code of a refused request. */
async function refusal(secret: string, path: string, init?: RequestInit) {
  const response = await publicApiRequest(secret, path, init);
  const { error } = (await response.json()) as { error?: string };
  return `${response.status} ${error}`;
}

describe("translation memories through the public API", () => {
  useE2eBrowser();

  // @journey tm.script
  it(
    "HL-1751: imports a TMX file once, and the app shows the same entries",
    async () => {
      const page = getE2ePage();
      const { slug, memoryIds, secret } = await signInWithKey(page, 1);
      const memoryId = memoryIds[0]!;

      const first = await importFile(secret, memoryId, "shop.tmx", TMX, {
        reviewStatus: "approved",
      });
      expect(first).toMatchObject({ totalRead: 5, created: 5, updated: 0, skipped: 0, failed: 0 });
      expect(first.issues).toEqual([]);
      expect(await readMemoryContent(memoryId)).toEqual(TMX_ENTRIES);
      expect(await readAttempt(first.importAttemptId)).toMatchObject({
        memoryId,
        status: "completed",
        sourceFilename: "shop.tmx",
      });

      await openMemoryPage(page, slug, memoryId);
      for (const { sourceText, targetText } of TMX_ENTRIES) {
        await entryRow(page, sourceText)
          .filter({ hasText: targetText })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }

      const ids = Object.keys(await snapshotEntries(memoryId));
      const second = await importFile(secret, memoryId, "shop.tmx", TMX, {
        reviewStatus: "approved",
      });
      expect(second).toMatchObject({ totalRead: 5, created: 0, failed: 0 });
      expect(await readMemoryContent(memoryId)).toEqual(TMX_ENTRIES);
      expect(Object.keys(await snapshotEntries(memoryId))).toEqual(ids);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.script
  it(
    "HL-1751: imports for review and keeps existing translations, unless the script asks otherwise",
    async () => {
      const page = getE2ePage();
      const { memoryIds, secret } = await signInWithKey(page, 1);
      const memoryId = memoryIds[0]!;
      await seedEntries(memoryId, [APPROVED]);
      const before = await snapshotEntries(memoryId);
      const content = [
        CSV_HEADER,
        "en-US,fr-FR,Save changes,Sauvegarder",
        "en-US,fr-FR,Log out,Quitter",
      ].join("\n");
      const sendJson = async (options: ImportOptions) => {
        const { import: report } = await publicApiJson<{ import: ImportReport }>(
          secret,
          apiPath(memoryId, "/import"),
          201,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ format: "csv", content, ...options }),
          },
        );
        return report;
      };

      expect(await sendJson({})).toMatchObject({ created: 1, updated: 0, skipped: 1, failed: 0 });
      expect(await snapshotEntries(memoryId)).toMatchObject(before);
      expect(await readMemoryContent(memoryId)).toEqual([
        unit({ sourceText: "Sign out", targetText: "Quitter", reviewStatus: "pending" }),
        unit(APPROVED),
      ]);

      expect(await sendJson({ reviewStatus: "approved", conflictMode: "overwrite" })).toMatchObject(
        { created: 0, updated: 2, skipped: 0, failed: 0 },
      );
      expect(await readMemoryContent(memoryId)).toEqual([
        unit({ sourceText: "Sign out", targetText: "Quitter" }),
        unit({ sourceText: "Save changes", targetText: "Sauvegarder" }),
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.script
  it(
    "HL-1751, HL-1768: exports a memory as TMX and CSV, and a new memory gets the same entries",
    async () => {
      const page = getE2ePage();
      const { memoryIds, secret } = await signInWithKey(page, 5);
      const [source, tmxCopy, csvCopy, approvedCopy, arabicCopy] = memoryIds as [
        string,
        string,
        string,
        string,
        string,
      ];
      await seedEntries(source, [
        APPROVED,
        { sourceText: "Open", targetText: "Ouvrir", context: "Verb" },
        { sourceText: "Open", targetText: "Ouvert", context: "Adjective" },
        { sourceText: "Read our guide & <more>", targetText: "Lisez notre guide & <plus>" },
        { sourceText: "設定を開く 🎉", targetText: "افتح الإعدادات", targetLocale: "ar" },
        { sourceText: "Leave", targetText: "Quitter", reviewStatus: "pending" },
        { sourceText: "Invite", targetText: "Inviter", reviewStatus: "rejected" },
      ]);
      const stored = await readMemoryContent(source);
      const before = await snapshotEntries(source);

      for (const { format, copy } of [
        { format: "tmx", copy: tmxCopy },
        { format: "csv", copy: csvCopy },
      ] as const) {
        const all = await exportFile(secret, source, `?reviewStatus=all&format=${format}`);
        // The file keeps the statuses, so importing it as approved does not approve the drafts.
        const report = await importFile(secret, copy, `copy.${format}`, all.toString("utf8"), {
          reviewStatus: "approved",
        });
        expect(report, format).toMatchObject({
          created: stored.length,
          updated: 0,
          skipped: 0,
          failed: 0,
        });
        expect(await readMemoryContent(copy), format).toEqual(stored);
        if (format === "tmx") {
          // Entries without a key get none in the file: a made-up one could match another entry.
          expect(await readExportedFile(page, "tmx", all)).toEqual(stored);
        }
      }

      // Drafts and rejected entries stay behind unless the script asks for them.
      const approved = await exportFile(secret, source);
      await importFile(secret, approvedCopy, "approved.tmx", approved.toString("utf8"), {
        reviewStatus: "approved",
      });
      expect(await readMemoryContent(approvedCopy)).toEqual(
        stored.filter(({ reviewStatus }) => reviewStatus === "approved"),
      );

      // One language pair, as CSV.
      const arabic = await exportFile(
        secret,
        source,
        "?format=csv&sourceLocale=en-US&targetLocale=ar",
      );
      await importFile(secret, arabicCopy, "arabic.csv", arabic.toString("utf8"), {
        reviewStatus: "approved",
      });
      expect(await readMemoryContent(arabicCopy)).toEqual(
        stored.filter(({ targetLocale }) => targetLocale === "ar"),
      );

      // An export only reads.
      expect(await snapshotEntries(source)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.script
  it(
    "HL-1766: merges the exports of two memories into a third without replacing entries",
    async () => {
      const page = getE2ePage();
      const { memoryIds, secret } = await signInWithKey(page, 3);
      const [shop, account, merged] = memoryIds as [string, string, string];
      const cancel: SeedEntry = { sourceText: "Cancel order", targetText: "Annuler" };
      await seedEntries(shop, [APPROVED]);
      await seedEntries(account, [cancel]);

      for (const memoryId of [shop, account]) {
        const file = await exportFile(secret, memoryId);
        const report = await importFile(secret, merged, "part.tmx", file.toString("utf8"), {
          reviewStatus: "approved",
        });
        expect(report).toMatchObject({ created: 1, updated: 0, skipped: 0, failed: 0 });
      }
      expect(await readMemoryContent(merged)).toEqual([unit(cancel), unit(APPROVED)]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.script.list
  it(
    "HL-1751: lists entries in pages, finds one by its text or language, and deletes it by its id",
    async () => {
      const page = getE2ePage();
      const { memoryIds, secret } = await signInWithKey(page, 2);
      const [memoryId, otherMemoryId] = memoryIds as [string, string];
      const [saveId, japaneseId, draftId] = (await seedEntries(memoryId, [
        APPROVED,
        { ...APPROVED, targetText: "保存", targetLocale: "ja-JP" },
        { sourceText: "Sign out", targetText: "Quitter", reviewStatus: "pending" },
      ])) as [string, string, string];
      const list = (query = "") =>
        publicApiJson<EntryList>(secret, apiPath(memoryId, `/entries${query}`));
      const idsOf = ({ entries }: EntryList) => entries.map(({ id }) => id).sort();

      const all = await list();
      expect(idsOf(all)).toEqual([saveId, japaneseId, draftId].sort());
      expect(all.pagination).toEqual({ limit: 50, offset: 0, total: 3 });
      const stored = await snapshotEntries(memoryId);
      for (const entry of all.entries) {
        const row = stored[entry.id]!;
        expect(entry).toMatchObject({
          sourceLocale: row.sourceLocale,
          targetLocale: row.targetLocale,
          sourceText: row.sourceText,
          targetText: row.targetText,
          reviewStatus: row.reviewStatus,
          provenance: row.provenance,
        });
      }

      const firstPage = await list("?limit=2");
      const secondPage = await list("?limit=2&offset=2");
      expect(firstPage.entries).toHaveLength(2);
      expect(firstPage.pagination.total).toBe(3);
      expect([...idsOf(firstPage), ...idsOf(secondPage)].sort()).toEqual(idsOf(all));

      expect(idsOf(await list("?targetLocale=ja-JP"))).toEqual([japaneseId]);
      // The search reads sources and translations.
      expect(idsOf(await list("?search=quitter"))).toEqual([draftId]);
      expect(idsOf(await list("?search=Save&targetLocale=fr-FR"))).toEqual([saveId]);

      const remove = { method: "DELETE" };
      // An id only counts in its own memory.
      expect(await refusal(secret, apiPath(otherMemoryId, `/entries/${draftId}`), remove)).toBe(
        "404 translation_memory_entry_not_found",
      );
      expect(Object.keys(await snapshotEntries(memoryId))).toHaveLength(3);
      const entryPath = apiPath(memoryId, `/entries/${draftId}`);
      expect((await publicApiRequest(secret, entryPath, remove)).status).toBe(204);
      expect(Object.keys(await snapshotEntries(memoryId)).sort()).toEqual(
        [saveId, japaneseId].sort(),
      );
      expect(await refusal(secret, entryPath, remove)).toBe(
        "404 translation_memory_entry_not_found",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.script.refused
  it(
    "HL-1751: refuses an import with a read-only key or a translator's key",
    async () => {
      const page = getE2ePage();
      const { identity, memoryIds } = await signInWithKey(page, 1);
      const memoryId = memoryIds[0]!;
      await seedEntries(memoryId, [APPROVED]);
      const before = await snapshotEntries(memoryId);

      const { secret: readOnly } = await createApiKey(page, identity, ["memories:read"]);
      const { identity: translator } = await signInMember(page, identity, "translator");
      // It has every permission a translator can give a key.
      const { secret: translatorKey } = await createApiKey(page, translator);

      for (const [owner, secret] of Object.entries({ readOnly, translatorKey })) {
        const { entries } = await publicApiJson<EntryList>(secret, apiPath(memoryId, "/entries"));
        expect(entries, owner).toHaveLength(1);
        expect(
          await refusal(secret, apiPath(memoryId, "/import"), fileUpload("shop.tmx", TMX)),
          owner,
        ).toBe("403 forbidden");
      }
      expect(await snapshotEntries(memoryId)).toEqual(before);
      expect(await countAttempts(memoryId)).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.script.refused
  it(
    "HL-1751: hides a memory from a key of another workspace",
    async () => {
      const page = getE2ePage();
      const { memoryIds } = await signInWithKey(page, 1);
      const memoryId = memoryIds[0]!;
      const [entryId] = await seedEntries(memoryId, [APPROVED]);
      const before = await snapshotEntries(memoryId);

      const other = await provisionWorkspaceIdentity();
      await page.context().clearCookies();
      await loginAsIdentity(page, other);
      const { secret } = await createApiKey(page, other);

      const requests: [string, RequestInit?][] = [
        [apiPath(memoryId)],
        [apiPath(memoryId, "/entries")],
        [apiPath(memoryId, "/export")],
        [apiPath(memoryId, "/import"), fileUpload("shop.tmx", TMX)],
        [apiPath(memoryId, `/entries/${entryId}`), { method: "DELETE" }],
      ];
      for (const [path, init] of requests) {
        expect((await publicApiRequest(secret, path, init)).status, path).toBe(404);
      }
      expect(await snapshotEntries(memoryId)).toEqual(before);
      expect(await countAttempts(memoryId)).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.script.refused
  it(
    "HL-1751: refuses to import into an archived memory and one of an external TMS",
    async () => {
      const page = getE2ePage();
      const { organizationId, secret } = await signInWithKey(page, 0);
      const archived = await seedRoleMemory(organizationId, { status: "archived" });
      const external = await seedRoleMemory(organizationId, { source: "external_tms" });

      for (const [memoryId, answer] of [
        [archived.id, "409 memory_action_archived"],
        [external.id, "409 external_tms_memory_immutable"],
      ] as const) {
        await seedEntries(memoryId, [APPROVED]);
        const before = await snapshotEntries(memoryId);
        expect(
          await refusal(secret, apiPath(memoryId, "/import"), fileUpload("shop.tmx", TMX)),
        ).toBe(answer);
        expect(await snapshotEntries(memoryId)).toEqual(before);
        expect(await countAttempts(memoryId)).toBe(0);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.script.refused
  it(
    "HL-1767: reports a file that cannot be read as failed, with the reason, and changes nothing",
    async () => {
      const page = getE2ePage();
      const { memoryIds, secret } = await signInWithKey(page, 1);
      const memoryId = memoryIds[0]!;
      await seedEntries(memoryId, [APPROVED]);
      const before = await snapshotEntries(memoryId);

      const unreadable = [
        {
          name: "damaged.tmx",
          content: TMX.slice(0, TMX.indexOf("</seg>")),
          code: "invalid_tmx",
          message: "Unable to parse TMX content",
        },
        {
          name: "damaged.csv",
          content: `${CSV_HEADER}\nen-US,fr-FR,"Save,Enregistrer`,
          code: "invalid_csv",
          message: "The file is not valid CSV: line 2 has a misplaced or unclosed quote.",
        },
      ];
      for (const { name, content, code, message } of unreadable) {
        const report = await importFile(secret, memoryId, name, content, {
          reviewStatus: "approved",
          conflictMode: "overwrite",
        });
        expect(report, name).toMatchObject({
          totalRead: 0,
          created: 0,
          updated: 0,
          failed: 1,
          issues: [{ severity: "error", code, message }],
        });
        expect(await readAttempt(report.importAttemptId), name).toMatchObject({
          status: "failed",
          failureCode: "memory_interchange_failed",
        });
        expect(await readDiagnostics(report.importAttemptId)).toEqual([`error ${code}`]);
      }

      // These are refused before anything is read, so the history has no trace of them.
      for (const [name, content] of [
        ["empty.tmx", " "],
        ["entries.xlsx", "not a format of this route"],
      ] as const) {
        expect(
          await refusal(secret, apiPath(memoryId, "/import"), fileUpload(name, content)),
          name,
        ).toBe("400 invalid_body");
      }
      expect(await countAttempts(memoryId)).toBe(unreadable.length);
      expect(await snapshotEntries(memoryId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
