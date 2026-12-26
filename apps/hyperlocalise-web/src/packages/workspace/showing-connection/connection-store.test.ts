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
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { ConnectionStore } from "./connection-store";

let store: ConnectionStore;
beforeEach(() => {
  store = new ConnectionStore();
});
const online = { live: "online", kept: 0, refused: 0 } as const;

describe("ConnectionStore", () => {
  it("says nothing while all is well", () => {
    store.setLive(online);
    expect(store.state).toBeNull();
  });

  it("tells edits this browser keeps from those that only the tab has", () => {
    store.setLive({ ...online, kept: 3 });
    store.setInTab(1);
    store.lose("offline", 100);
    store.setNextTry(200);
    expect(store.state).toEqual({
      kind: "offline",
      since: 100,
      nextTryAt: 200,
      kept: 3,
      inTab: 1,
    });
  });

  it("keeps the time it started when the reason turns out to be another", () => {
    store.lose("offline", 100);
    store.lose("outage", 900);
    expect(store.state).toMatchObject({ kind: "outage", since: 100 });
  });

  it("counts what was sent and what the server refused after the connection is back", () => {
    store.setLive({ ...online, refused: 2 });
    store.lose("offline", 0);
    store.setLive({ live: "offline", kept: 3, refused: 2 });
    store.answer();
    expect(store.state).toEqual({ kind: "back", sending: 3, sent: 3, refused: 0 });
    store.setLive({ live: "online", kept: 0, refused: 3 });
    expect(store.state).toEqual({ kind: "back", sending: 0, sent: 2, refused: 1 });
    store.forgetBack();
    expect(store.state).toBeNull();
  });

  it("calls only live updates paused once our servers have answered", () => {
    store.setLive({ live: "offline", kept: 1, refused: 0 });
    expect(store.state).toBeNull();
    store.answer();
    expect(store.state).toEqual({ kind: "paused", kept: 1 });
  });

  it("promises to keep translations only after the live connection has worked", () => {
    store.setCanKeepStrings(true);
    expect(store.keepsStrings).toBe(false);
    store.setLive(online);
    expect(store.keepsStrings).toBe(true);
  });

  it("knows which page can't open, also when it was opened just before we noticed", () => {
    store.openPage("/jobs", 1_000);
    expect(store.waitingPage).toBeNull();
    store.lose("offline", 5_000);
    expect(store.waitingPage).toBe("/jobs");
    store.closePage();
    expect(store.waitingPage).toBeNull();
    store.openPage("/files", 6_000);
    store.answer();
    store.lose("offline", 60_000);
    expect(store.waitingPage).toBeNull();
  });
});
