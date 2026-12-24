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
 * The sync service, apps/harmonia. These tests use the web app's client for it directly, against the
 * running service. content-editor-live.e2e.ts covers the editor's pages.
 */
import { create } from "@bufbuild/protobuf";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { RejectReason } from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import { ScopeKind, ScopeSchema } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  provisionEditorFixture,
  provisionFileTranslator,
  readRevisions,
  readTranslations,
  SAVED,
  type SeededString,
} from "../helpers/content-editor-fixture";
import { pooledServices } from "../helpers/connection-pooler";
import { HARMONIA_URL, harmoniaScope, openHarmoniaFile } from "../helpers/harmonia";

const TEST_TIMEOUT_MS = 120_000;
const FRENCH = "fr-FR";

const STRINGS: SeededString[] = [
  { key: "cart.title", sourceText: "Your basket", text: "Votre panier" },
  { key: "cart.empty", sourceText: "The basket is empty" },
];

type Editor = Awaited<ReturnType<typeof openHarmoniaFile>>;

describe("Harmonia sync", () => {
  // Removes the people the tests add.
  useE2eBrowser();

  const editors: Editor[] = [];

  beforeEach(() => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  });
  afterEach(() => {
    for (const editor of editors) editor.close();
    editors.length = 0;
    vi.unstubAllGlobals();
  });

  /** A file that its owner and a translator both have open. */
  async function twoPeople() {
    // Our database gets the owner when they first sign in.
    const owner = await loginAsAdmin(getE2ePage());
    const { project, file } = await provisionEditorFixture(owner, STRINGS);
    const translator = await provisionFileTranslator(owner, project, file);
    const scope = await harmoniaScope(project, file, FRENCH);
    const open = async (...person: [Parameters<typeof openHarmoniaFile>[0], string]) => {
      const editor = await openHarmoniaFile(...person, scope);
      editors.push(editor);
      await editor.sees(file.keyIds["cart.title"]!, "Votre panier");
      return editor;
    };
    return {
      project,
      file,
      translator,
      mine: await open(owner, project.userId),
      theirs: await open(translator.identity, translator.userId),
      title: file.keyIds["cart.title"]!,
      empty: file.keyIds["cart.empty"]!,
    };
  }

  // @journey editor.live
  it(
    "shows one person's save to the other, and records it once",
    async () => {
      const { project, translator, mine, theirs, title, empty } = await twoPeople();

      await theirs.save(empty, "Le panier est vide");
      await Promise.all([
        theirs.sees(empty, "Le panier est vide"),
        mine.sees(empty, "Le panier est vide"),
      ]);
      await mine.save(title, "Mon panier");
      await Promise.all([mine.sees(title, "Mon panier"), theirs.sees(title, "Mon panier")]);

      expect(await readTranslations(project.projectId)).toMatchObject({
        "cart.title": { text: "Mon panier" },
        "cart.empty": { text: "Le panier est vide" },
      });
      expect(await readRevisions(empty)).toMatchObject([
        { actorUserId: translator.userId, text: "Le panier est vide" },
      ]);
      expect(await pooledServices()).toContain("harmonia");
      expect(mine.onRejected).not.toHaveBeenCalled();
      expect(theirs.onRejected).not.toHaveBeenCalled();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.clash
  it(
    "refuses a save made on an older version, and shows the text that won",
    async () => {
      const { project, mine, theirs, title } = await twoPeople();
      const loaded = theirs.version(title);
      await mine.save(title, "Le panier de A");
      await theirs.sees(title, "Le panier de A");

      await theirs.save(title, "Le panier de B", loaded);

      await vi.waitFor(() => expect(theirs.onRejected).toHaveBeenCalledOnce(), SAVED);
      expect(theirs.onRejected.mock.lastCall?.[1]).toMatchObject({ reason: RejectReason.CONFLICT });
      await theirs.sees(title, "Le panier de A");
      expect((await readTranslations(project.projectId))["cart.title"]?.text).toBe(
        "Le panier de A",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.live
  it(
    "refuses a kind of scope it has no source for, so that the page reads it over REST",
    async () => {
      const owner = await loginAsAdmin(getE2ePage());
      const { project } = await provisionEditorFixture(owner, STRINGS);
      const { organizationId, projectId, userId } = project;
      for (const [kind, locale] of [
        [ScopeKind.PROJECT_QUERIES, ""],
        [ScopeKind.LANGUAGE_RESOURCES, FRENCH],
      ] as const) {
        const scope = create(ScopeSchema, { organizationId, projectId, locale, kind });
        const reader = await openHarmoniaFile(owner, userId, scope);
        editors.push(reader);
        await vi.waitFor(() => expect(reader.status()).toBe("unavailable"), SAVED);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.live
  it("lets the web app's pages call it, and no other site", async () => {
    const preflight = (origin: string) =>
      fetch(new URL("/v1/harmonia/pull", HARMONIA_URL), {
        method: "OPTIONS",
        headers: { origin, "access-control-request-method": "POST" },
      });
    const page = await preflight("http://localhost:3000");
    expect(page.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
    const stranger = await preflight("https://evil.example");
    expect(stranger.headers.get("access-control-allow-origin")).toBeNull();
  });
});
