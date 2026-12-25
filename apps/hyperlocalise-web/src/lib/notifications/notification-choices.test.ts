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
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import {
  letsNotificationThrough,
  NOTIFICATION_TYPE_GROUPS,
  PERSONAL_NOTIFICATION_TYPES,
} from "./notification-choices";

const words = (source: string) => [...source.matchAll(/"(\w+)"/g)].map(([, word]) => word!);

describe("notification choices", () => {
  // go-svc hides notifications from the Inbox with its own copy of the groups.
  it("are the same in go-svc", () => {
    const source = readFileSync(
      resolve(import.meta.dirname, "../../../../go-svc/notification-choices.go"),
      "utf8",
    );
    const [, groups] = source.match(/notificationGroupTypes = [^\n]*\{\n([\s\S]*?)\n\}/)!;
    const goGroups = Object.fromEntries(
      [...groups!.matchAll(/"(\w+)":\s*\{([^}]*)\}/g)].flatMap(([, group, types]) =>
        words(types!).map((type) => [type, group]),
      ),
    );
    expect(goGroups).toEqual(NOTIFICATION_TYPE_GROUPS);

    const [, personal] = source.match(/personalNotificationTypes = [^\n]*\{\n([\s\S]*?)\n\}/)!;
    expect(words(personal!).toSorted()).toEqual([...PERSONAL_NOTIFICATION_TYPES].toSorted());
  });

  it.each([
    ["comment", { off: [] }, true],
    ["comment", { off: ["mentions"] }, false],
    ["comment", { off: [], projectLevel: "mentions" }, false],
    ["mentioned", { off: [], projectLevel: "mentions" }, true],
    ["job_assigned", { off: [], projectLevel: "mentions" }, true],
    ["job_assigned", { off: ["tasks"], projectLevel: "mentions" }, false],
    ["job_assigned", { off: [], projectLevel: "muted" }, false],
  ] as const)("%s with %j comes through: %s", (type, choices, through) => {
    expect(letsNotificationThrough(type, choices)).toBe(through);
  });
});
