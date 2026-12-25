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

import { shownUpdatesFixture } from "./announcing-updates.fixture";
import {
  featureOpenedMark,
  groupUpdatesByMonth,
  isNewFeature,
  isUnreadUpdate,
  newsSeenMark,
  type ReaderHistory,
} from "./product-update";

const update = shownUpdatesFixture[0]!;
const history = (over: Partial<ReaderHistory> = {}): ReaderHistory => ({
  seen: [],
  joinedAt: new Date("2026-01-01T00:00:00Z"),
  now: new Date("2026-12-28T09:00:00Z"),
  ...over,
});

describe("isUnreadUpdate", () => {
  it("is unread until the list has been opened", () => {
    expect(isUnreadUpdate(update, history())).toBe(true);
    expect(
      isUnreadUpdate(update, history({ seen: [newsSeenMark(shownUpdatesFixture)!, "tour"] })),
    ).toBe(false);
  });

  it("is unread again after a newer update than the one seen", () => {
    expect(isUnreadUpdate(update, history({ seen: ["news:2026-12-20"] }))).toBe(true);
  });

  it("stops asking for attention after a month", () => {
    expect(isUnreadUpdate(update, history({ now: new Date("2027-01-26T00:00:00Z") }))).toBe(false);
  });

  it("is not news to someone who joined later", () => {
    const joinedAt = new Date("2026-12-27T10:00:00Z");
    expect(isUnreadUpdate(update, history({ joinedAt }))).toBe(false);
    expect(isNewFeature(update, history({ joinedAt }))).toBe(false);
    expect(isUnreadUpdate(update, history({ joinedAt: null }))).toBe(true);
  });
});

describe("isNewFeature", () => {
  it("lasts until the feature is opened, or 14 days", () => {
    expect(isNewFeature(update, history())).toBe(true);
    // Reading about it is not using it.
    expect(isNewFeature(update, history({ seen: ["news:2026-12-26"] }))).toBe(true);
    expect(isNewFeature(update, history({ seen: [featureOpenedMark(update.id)] }))).toBe(false);
    expect(isNewFeature(update, history({ now: new Date("2027-01-09T00:00:00Z") }))).toBe(false);
  });
});

it("groups updates by month, newest first", () => {
  expect(
    groupUpdatesByMonth(shownUpdatesFixture.toReversed()).map(({ month, updates }) => [
      month,
      updates.length,
    ]),
  ).toEqual([
    ["2026-12", 2],
    ["2026-11", 1],
  ]);
});
