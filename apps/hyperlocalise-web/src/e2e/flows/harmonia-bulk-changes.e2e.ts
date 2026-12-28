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
 * A bulk write leaves one reset marker in the change log, for one family of rows. Two people have a
 * file open: only a bulk change of the editor's own rows makes their editors load it again, and
 * neither kind loses text that is not saved yet.
 *
 * Nothing but the editor's rows is synced yet, so the test writes the other markers itself.
 */
import { fromBinary } from "@bufbuild/protobuf";
import { and, eq, sql } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { WORKSPACE_HARMONIA_READS_FLAG } from "@/lib/flags/workos-flag-entities";
import { ServerMessageSchema } from "@/lib/harmonia/gen/harmonia/v1/envelope_pb";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  openSecondEditor,
  pressSave,
  provisionEditorFixture,
  provisionFileTranslator,
  readTranslations,
  rowText,
  SAVED,
  typeTranslation,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 240_000;
const LIVE = { timeout: 15_000 };
const WIDE = { width: 1440, height: 900 };
const GLOSSARY_TOPIC = "glossary:e2e";

const TITLE = "Your basket";
const EMPTY = "The basket is empty";
const PAY = "Pay now";
const HELP = "Get help";
const STRINGS: SeededString[] = [
  { key: "cart.title", sourceText: TITLE, text: "Votre panier" },
  { key: "cart.empty", sourceText: EMPTY, text: "Le panier est vide" },
  { key: "cart.pay", sourceText: PAY, text: "Payer" },
  { key: "cart.help", sourceText: HELP, text: "Aide" },
];

const shows = (page: Page, sourceText: string, text: string) =>
  editorRow(page, sourceText)
    .filter({ hasText: text })
    .first()
    .waitFor({ state: "visible", ...LIVE });

/** The subscriptions the sync service resets on a page. Call it before the page opens the file. */
function recordResets(page: Page) {
  const subscriptionIds: string[] = [];
  page.on("websocket", (socket) => {
    if (!socket.url().includes("/v1/harmonia/connect")) return;
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload === "string") return;
      const { body } = fromBinary(ServerMessageSchema, payload);
      if (body.case === "reset") subscriptionIds.push(body.value.subscriptionId);
    });
  });
  return subscriptionIds;
}

describe("a bulk change while two people have a file open", () => {
  useE2eBrowser();

  // @journey editor.live > editor.live.many
  it(
    "loads the file again for its own rows only, and keeps text that is not saved",
    async () => {
      const page = getE2ePage();
      await page.setViewportSize(WIDE);
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, STRINGS);
      const { organizationId, projectId } = project;
      const translator = await provisionFileTranslator(owner, project, file, {
        firstName: "Tess",
        lastName: "Translator",
      });
      await enableWorkspaceFlag(owner, WORKSPACE_HARMONIA_READS_FLAG);
      const save = async (of: Page, sourceText: string, text: string) => {
        await typeTranslation(of, editorRow(of, sourceText), text);
        await pressSave(editorRow(of, sourceText));
      };

      const resets = recordResets(page);
      await openContentEditor(page, project, file.sourcePath);
      const second = await openSecondEditor(page, translator.identity, project, file.sourcePath);
      const tess = second.page;

      try {
        // 1. Both are live: her save reaches the owner.
        await save(tess, TITLE, "Mon panier");
        await shows(page, TITLE, "Mon panier");

        // 2. The owner has text that is not saved. Many rows of other families change, in this
        // project and in a glossary.
        await openRow(editorRow(page, PAY));
        await typeTranslation(page, editorRow(page, PAY), "Régler");
        await db.insert(schema.syncChanges).values([
          { organizationId, projectId, entityKind: "reset", resetFamily: "query" },
          {
            organizationId,
            topic: GLOSSARY_TOPIC,
            entityKind: "reset",
            resetFamily: "glossary_term",
          },
        ]);
        const markers = await db
          .select({
            projectId: schema.syncChanges.projectId,
            topic: schema.syncChanges.topic,
            resetFamily: schema.syncChanges.resetFamily,
          })
          .from(schema.syncChanges)
          .where(
            and(
              eq(schema.syncChanges.organizationId, organizationId),
              eq(schema.syncChanges.entityKind, "reset"),
            ),
          )
          .orderBy(schema.syncChanges.seq);
        expect(markers).toEqual([
          { projectId, topic: null, resetFamily: "query" },
          { projectId: null, topic: GLOSSARY_TOPIC, resetFamily: "glossary_term" },
        ]);
        // Changes arrive in order, so once her next save is here, so are the markers.
        await save(tess, EMPTY, "Votre panier est vide");
        await shows(page, EMPTY, "Votre panier est vide");
        expect(resets).toEqual([]);
        expect(await rowText(editorRow(page, PAY))).toBe("Régler");

        // 3. Now every translation of the file changes at once, as when a file is imported.
        await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT set_config('sync.bulk', 'on', true)`);
          await tx
            .update(schema.projectTranslations)
            .set({ text: sql`${schema.projectTranslations.text} || ' (import)'` })
            .where(eq(schema.projectTranslations.projectId, projectId));
        });
        for (const of of [page, tess]) {
          await shows(of, TITLE, "Mon panier (import)");
          await shows(of, HELP, "Aide (import)");
        }
        // The open file and the project's progress each load again, and only once.
        expect(resets).toHaveLength(2);
        expect(new Set(resets).size).toBe(2);
        expect(await rowText(editorRow(page, PAY))).toBe("Régler");

        // 4. The editors are live again after it.
        await save(tess, HELP, "Assistance");
        await shows(page, HELP, "Assistance");
        await vi.waitFor(async () => {
          expect((await readTranslations(projectId))["cart.help"]?.text).toBe("Assistance");
        }, SAVED);
        // The open file and the project's progress each load again, and only once.
        expect(resets).toHaveLength(2);
        expect(new Set(resets).size).toBe(2);
      } finally {
        await second.context.close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
