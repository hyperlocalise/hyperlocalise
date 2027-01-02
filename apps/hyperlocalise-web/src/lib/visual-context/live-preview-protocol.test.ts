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

import * as sdk from "../../../../live-preview-js/src/protocol";

import {
  LIVE_PREVIEW_CHANNEL,
  LIVE_PREVIEW_MAX_TEXT_LENGTH,
  LIVE_PREVIEW_VERSION,
  parseLivePreviewHello,
  parseLivePreviewPageMessage,
  type LivePreviewConnectMessage,
  type LivePreviewEditorMessage,
} from "./live-preview-protocol";

const counts = {
  fits: 1,
  clipped: 0,
  ellipsis: 0,
  overflow: 0,
  existing: 0,
  unknown: 0,
  unsupported: 0,
};

describe("the SDK's side of the protocol", () => {
  it("uses the same channel, version and text limit", () => {
    expect(sdk.CHANNEL).toBe(LIVE_PREVIEW_CHANNEL);
    expect(sdk.PROTOCOL_VERSION).toBe(LIVE_PREVIEW_VERSION);
    expect(sdk.MAX_TEXT_LENGTH).toBe(LIVE_PREVIEW_MAX_TEXT_LENGTH);
  });

  it("reads what the editor sends", () => {
    const connect: LivePreviewConnectMessage = {
      channel: LIVE_PREVIEW_CHANNEL,
      version: LIVE_PREVIEW_VERSION,
      type: "connect",
      projectId: "project_1",
      token: "token",
    };
    expect(sdk.parseConnectMessage(connect)).toEqual(connect);

    const messages: LivePreviewEditorMessage[] = [
      { type: "texts", revision: 1, locale: "fr", activeId: "s1", texts: [{ id: "s1", text: "" }] },
      { type: "texts", revision: 2, locale: "fr", activeId: null, texts: [] },
      { type: "renew", token: "next" },
      { type: "disconnect" },
    ];
    for (const message of messages) expect(sdk.parseEditorMessage(message)).toEqual(message);
  });

  it("sends what the editor reads", () => {
    const hello: sdk.HelloMessage = {
      channel: sdk.CHANNEL,
      version: sdk.PROTOCOL_VERSION,
      type: "hello",
      projectId: "project_1",
    };
    expect(parseLivePreviewHello(hello)).toEqual({ projectId: "project_1", version: 1 });

    const messages: sdk.PageMessage[] = [
      { type: "ready" },
      { type: "bye" },
      { type: "refused", reason: "unauthorized" },
      { type: "refused", reason: "unavailable" },
      {
        type: "strings",
        strings: [
          { id: "s1", key: "cta", count: 2 },
          { id: "s2", key: "cta", sourcePath: "shop.json", count: 1 },
        ],
      },
      { type: "layout", revision: 1, id: "s1", viewportWidth: 390, counts },
    ];
    for (const message of messages) expect(parseLivePreviewPageMessage(message)).toEqual(message);
  });
});

describe("parseLivePreviewPageMessage", () => {
  it.each([
    [null],
    ["ready"],
    [["ready"]],
    [{ type: "eval" }],
    [{ type: "ready", extra: 1 }],
    [{ type: "refused", reason: "other" }],
    [{ type: "strings", strings: {} }],
    [{ type: "strings", strings: [null] }],
    [{ type: "strings", strings: [{ id: "s1", key: "", count: 1 }] }],
    [{ type: "strings", strings: [{ id: "s1", key: "a", count: -1 }] }],
    [{ type: "strings", strings: [{ id: "s1", key: "a", count: 1, sourcePath: 2 }] }],
    [{ type: "strings", strings: [{ id: "s1", key: "a", count: 1, html: "" }] }],
    [{ type: "strings", strings: Array(5_001).fill({ id: "s1", key: "a", count: 1 }) }],
    [{ type: "layout", revision: 1, id: "s1", viewportWidth: 390, counts: {} }],
    [
      {
        type: "layout",
        revision: 1,
        id: "s1",
        viewportWidth: 390,
        counts: { ...counts, fits: "1" },
      },
    ],
    [{ type: "layout", revision: 1.5, id: "s1", viewportWidth: 390, counts }],
  ])("refuses %j", (message) => {
    expect(parseLivePreviewPageMessage(message)).toBeNull();
  });
});
