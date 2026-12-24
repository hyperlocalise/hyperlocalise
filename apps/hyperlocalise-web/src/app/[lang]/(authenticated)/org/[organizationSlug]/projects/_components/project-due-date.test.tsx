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

import { isProjectOverdue } from "./project-due-date";

const now = Date.parse("2027-03-02T00:00:00Z");
const past = "2027-03-01T12:59:59.000Z";
const ahead = "2027-03-08T12:59:59.000Z";

describe("isProjectOverdue", () => {
  it("is late only while jobs are open after the date", () => {
    expect(isProjectOverdue({ dueAt: past, openJobCount: 2 }, now)).toBe(true);
    expect(isProjectOverdue({ dueAt: past, openJobCount: 0 }, now)).toBe(false);
    expect(isProjectOverdue({ dueAt: ahead, openJobCount: 2 }, now)).toBe(false);
    expect(isProjectOverdue({ dueAt: null, openJobCount: 2 }, now)).toBe(false);
  });
});
