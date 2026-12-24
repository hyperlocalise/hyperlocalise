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
import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { expect, it } from "vite-plus/test";

import { QuerySchema } from "./gen/harmonia/v1/entities_pb";
import { isoTime, syncedIssueFields, withSyncedFields } from "./synced-query-fields";

it("gives a query's fields as REST does", () => {
  const fields = syncedIssueFields(
    create(QuerySchema, {
      status: "resolved",
      updatedAt: timestampFromDate(new Date("2026-12-24T09:01:00Z")),
      resolvedAt: timestampFromDate(new Date("2026-12-24T09:01:00Z")),
      values: { priority: '"P0"', broken: "{" },
    }),
  );
  expect(fields).toMatchObject({
    status: "resolved",
    targetLocale: null,
    assigneeUserId: null,
    updatedAt: "2026-12-24T09:01:00.000000Z",
    resolvedAt: "2026-12-24T09:01:00.000000Z",
    values: { priority: "P0", broken: null },
  });
});

it("patches only the rows of a list that are newer", () => {
  const rows = [
    { id: "a", status: "open", isWatching: true },
    { id: "b", status: "open", isWatching: false },
  ];
  const newer = create(QuerySchema, { id: "a", status: "resolved" });
  const patched = withSyncedFields(rows, (id) => (id === "a" ? newer : undefined), 0);
  expect(patched[0]).toMatchObject({ status: "resolved", isWatching: true });
  expect(patched[1]).toBe(rows[1]);
});

it("writes times to the microsecond, as REST does", () => {
  const seconds = BigInt(Date.UTC(2026, 11, 24, 9, 1) / 1000);
  const time = { ...timestampFromDate(new Date(0)), seconds, nanos: 123_456_000 };
  expect(isoTime(time)).toBe("2026-12-24T09:01:00.123456Z");
  expect(isoTime({ ...time, nanos: 7_000 })).toBe("2026-12-24T09:01:00.000007Z");
});
