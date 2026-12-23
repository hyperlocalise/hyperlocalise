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
import { describe, expect, it } from "vite-plus/test";

import { ContentEditorPresenceStore, presenceFileKey } from "./content-editor-presence-store";

const peer = (userId: string, keyId = "", editing = false) => ({
  userId,
  userName: userId.toUpperCase(),
  keyId,
  editing,
});

describe("ContentEditorPresenceStore", () => {
  it("counts a person with two tabs once, and puts those who type first", () => {
    const store = new ContentEditorPresenceStore();
    store.setPeers("f1", "fr", [peer("ada", "k1"), peer("bo", "k1", true), peer("ada", "k2")]);
    store.setPeers("f2", "fr", [peer("ada"), peer("cy")]);
    store.setPeers("f1-de", "de", [peer("dee", "k1")]);
    expect(store.peopleIn("fr").map(({ name }) => name)).toEqual(["ADA", "BO", "CY"]);
    expect(store.peopleOn(["k1"], "fr").map(({ userId }) => userId)).toEqual(["bo", "ada"]);
    expect(store.peopleOn(["k1", "k2"], "fr")).toHaveLength(2);
    store.setPeers("f1", "fr", []);
    expect(store.peopleOn(["k1"], "fr")).toEqual([]);
    store.clear();
    expect(store.peopleIn("de")).toEqual([]);
  });

  it("lists the people of one file and language, and the strings they are on", () => {
    const store = new ContentEditorPresenceStore();
    store.setPeers(presenceFileKey("f1", "fr"), "fr", [
      peer("ada", "k2"),
      peer("bo", "k1", true),
      peer("cy"),
    ]);
    store.setPeers(presenceFileKey("f1", "de"), "de", [peer("dee", "k3")]);
    store.setPeers(presenceFileKey("f2", "fr"), "fr", [peer("eve", "k4")]);
    expect(store.peopleInFile("f1", "fr").map(({ userId }) => userId)).toEqual(["bo", "ada", "cy"]);
    expect(store.stringsWithPeople("f1", "fr")).toEqual(["k1", "k2"]);
    expect(store.peopleInFile("f3", "fr")).toEqual([]);
  });
});
