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

import { splitKeyForMiddleTruncation } from "./string-key";

describe("splitKeyForMiddleTruncation", () => {
  it("leaves short keys whole", () => {
    expect(splitKeyForMiddleTruncation("a")).toEqual(["a", ""]);
    expect(splitKeyForMiddleTruncation("billing.invoice")).toEqual(["billing.invoice", ""]);
  });

  it("keeps the part that tells sibling keys apart", () => {
    expect(splitKeyForMiddleTruncation("settings.notifications.channel_2.label")[1]).toBe(
      ".channel_2.label",
    );
    expect(splitKeyForMiddleTruncation("settings.notifications.channel_12.label")[1]).toBe(
      ".channel_12.label",
    );
    expect(splitKeyForMiddleTruncation("billing.invoice.download")[1]).toBe(".invoice.download");
  });

  it("keeps the last 10 characters when no separator is close enough", () => {
    expect(splitKeyForMiddleTruncation("onboarding.invite.label_when_invited_by_admin")[1]).toBe(
      "d_by_admin",
    );
  });

  it("starts the end of the key at a word that a search found", () => {
    const key = "settings.notifications.channel_2.label";
    expect(splitKeyForMiddleTruncation(key, key.indexOf("notif"))[1]).toBe(
      "notifications.channel_2.label",
    );
    expect(splitKeyForMiddleTruncation(key, 0)).toEqual(splitKeyForMiddleTruncation(key));
  });

  it("puts every character in exactly one part", () => {
    const key = "html.9f86d081884c7d65.12#srx.3";
    expect(splitKeyForMiddleTruncation(key).join("")).toBe(key);
  });
});
