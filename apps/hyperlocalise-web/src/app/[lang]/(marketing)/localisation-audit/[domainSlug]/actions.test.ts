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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { readMock } = vi.hoisted(() => ({ readMock: vi.fn() }));

vi.mock("@/lib/localisation-audit/cached-report", () => ({
  getLocalisationAuditForPage: readMock,
}));

import { readLocalisationAuditAction } from "./actions";

const now = new Date();
const audit = {
  domainSlug: "acme-example",
  status: "running",
  progressSnapshot: { pagesSampled: 3 },
  score: null,
  report: null,
  statusUpdatedAt: now,
  lastAttemptAt: now,
  completedAt: null,
  createdAt: now,
  updatedAt: now,
};

describe("readLocalisationAuditAction", () => {
  beforeEach(() => readMock.mockReset());

  it("gives the progress of a running audit", async () => {
    readMock.mockResolvedValue(audit);
    expect(await readLocalisationAuditAction("acme-example")).toMatchObject({
      status: "running",
      progressSnapshot: { pagesSampled: 3 },
      retryable: false,
      unlocked: false,
    });
  });

  it("gives the report and the time of the next run when it is done", async () => {
    readMock.mockResolvedValue({
      ...audit,
      status: "succeeded",
      report: { score: 82 },
      completedAt: new Date("2026-12-01T00:00:00Z"),
    });
    expect(await readLocalisationAuditAction("acme-example")).toMatchObject({
      progressSnapshot: null,
      report: { score: 82 },
      unlocked: true,
      rerunnable: true,
      rerunAvailableAt: "2026-12-02T00:00:00.000Z",
      completedAt: "2026-12-01T00:00:00.000Z",
    });
  });

  it("gives nothing for an unknown or invalid address", async () => {
    readMock.mockResolvedValue(null);
    expect(await readLocalisationAuditAction("acme-example")).toBeNull();
    readMock.mockClear();
    expect(await readLocalisationAuditAction("../acme")).toBeNull();
    expect(readMock).not.toHaveBeenCalled();
  });
});
