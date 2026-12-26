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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  BACK_AT_MOST_MS,
  BACK_FOR_MS,
  ConnectionController,
  RETRY_WAITS_MS,
  SLOW_AFTER_MS,
} from "./connection-controller";
import { ConnectionStore } from "./connection-store";

let store: ConnectionStore;
let controller: ConnectionController;
const probes = {
  isBrowserOnline: vi.fn(() => true),
  reachApp: vi.fn(async () => true),
  reachInternet: vi.fn(async () => true),
  onBack: vi.fn(),
};
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  probes.isBrowserOnline.mockReturnValue(true);
  probes.reachApp.mockResolvedValue(true);
  probes.reachInternet.mockResolvedValue(true);
  store = new ConnectionStore();
  controller = new ConnectionController(store, probes);
});
afterEach(() => {
  controller.dispose();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("ConnectionController", () => {
  it("says at once that the person is offline when the browser knows it", async () => {
    probes.isBrowserOnline.mockReturnValue(false);
    probes.reachApp.mockResolvedValue(false);
    controller.browserChanged();
    expect(store.state).toMatchObject({ kind: "offline" });
    await wait(0);
    expect(store.state).toMatchObject({ kind: "offline" });
    expect(probes.reachInternet).not.toHaveBeenCalled();
  });

  it("blames us only when something else on the internet answers", async () => {
    probes.reachApp.mockResolvedValue(false);
    await controller.check();
    expect(store.state).toMatchObject({ kind: "outage" });
    probes.reachInternet.mockResolvedValue(false);
    await controller.check();
    expect(store.state).toMatchObject({ kind: "offline" });
  });

  it("ignores a request that failed while our servers answer", async () => {
    await controller.check();
    expect(store.state).toBeNull();
    expect(probes.onBack).not.toHaveBeenCalled();
  });

  it("asks one question at a time", async () => {
    await Promise.all([controller.check(), controller.check()]);
    expect(probes.reachApp).toHaveBeenCalledTimes(1);
  });

  it("asks again when the network returns while an older question is still open", async () => {
    probes.reachApp.mockResolvedValueOnce(false);
    void controller.check();
    controller.browserChanged();
    await wait(0);
    expect(probes.reachApp).toHaveBeenCalledTimes(2);
    expect(store.state).toMatchObject({ kind: "back" });
  });

  it("tries again by itself, less often each time, until we answer", async () => {
    probes.reachApp.mockResolvedValue(false);
    await controller.check();
    expect(store.nextTryAt).toBe(Date.now() + RETRY_WAITS_MS[0]!);
    await wait(RETRY_WAITS_MS[0]!);
    expect(probes.reachApp).toHaveBeenCalledTimes(2);
    expect(store.nextTryAt).toBe(Date.now() + RETRY_WAITS_MS[1]!);
    probes.reachApp.mockResolvedValue(true);
    await wait(RETRY_WAITS_MS[1]!);
    expect(probes.onBack).toHaveBeenCalledOnce();
    expect(store.state).toMatchObject({ kind: "back" });
    await wait(BACK_FOR_MS);
    expect(store.state).toBeNull();
  });

  it("keeps Back online until the edits are sent, but not for ever", async () => {
    store.setLive({ live: "offline", kept: 2, refused: 0 });
    store.lose("offline", 0);
    await controller.check();
    await wait(BACK_FOR_MS + 1_000);
    expect(store.state).toMatchObject({ kind: "back", sending: 2 });
    store.setLive({ live: "online", kept: 0, refused: 0 });
    await wait(BACK_FOR_MS - 1);
    expect(store.state).toMatchObject({ kind: "back", sent: 2 });
    await wait(1);
    expect(store.state).toBeNull();

    store.setLive({ live: "offline", kept: 2, refused: 0 });
    store.lose("offline", 0);
    await controller.check();
    await wait(BACK_AT_MOST_MS);
    expect(store.state).toEqual({ kind: "paused", kept: 2 });
  });

  it("asks our servers when only the live connection drops", async () => {
    store.setLive({ live: "offline", kept: 0, refused: 0 });
    await wait(0);
    expect(probes.reachApp).toHaveBeenCalledOnce();
    expect(store.state).toEqual({ kind: "paused", kept: 0 });
  });

  it("asks our servers at once when the live connection is the first one back", async () => {
    probes.reachApp.mockResolvedValue(false);
    store.setLive({ live: "offline", kept: 0, refused: 0 });
    await wait(0);
    expect(store.lost).not.toBeNull();
    probes.reachApp.mockResolvedValue(true);
    store.setLive({ live: "online", kept: 0, refused: 0 });
    await wait(0);
    expect(store.state).toMatchObject({ kind: "back" });
  });

  it("mentions a slow edit only when it takes long", async () => {
    store.setLive({ live: "online", kept: 1, refused: 0 });
    await wait(SLOW_AFTER_MS - 1);
    expect(store.state).toBeNull();
    await wait(1);
    expect(store.state).toEqual({ kind: "slow", kept: 1 });
    store.setLive({ live: "online", kept: 0, refused: 0 });
    expect(store.state).toBeNull();
  });

  it("stops trying once it is disposed", async () => {
    probes.reachApp.mockResolvedValue(false);
    await controller.check();
    controller.dispose();
    await wait(60_000);
    expect(probes.reachApp).toHaveBeenCalledTimes(1);
  });
});
