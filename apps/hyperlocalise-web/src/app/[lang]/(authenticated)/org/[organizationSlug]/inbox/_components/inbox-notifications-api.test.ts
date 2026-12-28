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
import { describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcInboxApi } from "@/lib/go-svc/go-svc-inbox-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { createInboxNotificationsApi } from "./inbox-notifications-api";
import { issueNotificationsFixture } from "@/packages/inbox/browsing-inbox/inbox-notifications.fixture";

function apiWith(getNotification: () => Promise<unknown>) {
  return createInboxNotificationsApi({
    getNotification: vi.fn(getNotification),
  } as unknown as GoSvcInboxApi);
}

describe("createInboxNotificationsApi getById", () => {
  it("returns the notification", async () => {
    const notification = issueNotificationsFixture[0]!;
    const api = apiWith(async () => ({ notification }));
    expect(await api.getById("acme", notification.id)).toEqual(notification);
  });

  it.each([
    [404, "notification_not_found"],
    [400, "invalid_issue_notification_id"],
  ])("returns null when go-svc answers %i", async (status, code) => {
    const api = apiWith(async () => {
      throw new GoSvcClientError({ code, message: code, status });
    });
    expect(await api.getById("acme", "gone")).toBeNull();
  });

  it("passes on other failures, which a retry may solve", async () => {
    const error = new GoSvcClientError({ code: "internal_error", message: "Down", status: 500 });
    const api = apiWith(async () => {
      throw error;
    });
    await expect(api.getById("acme", "any")).rejects.toBe(error);
  });
});
