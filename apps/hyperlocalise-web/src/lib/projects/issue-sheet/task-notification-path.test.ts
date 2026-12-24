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

import { taskNotificationPath } from "./task-notification-path";

const task = { organizationSlug: "acme", projectId: "project_1", jobId: "job_1" };

describe("taskNotificationPath", () => {
  it("opens the answered string in the task's editor, whatever its status", () => {
    expect(
      taskNotificationPath({
        ...task,
        type: "query_answered",
        payload: { translationKeyId: "key_1", targetLocale: "fr-FR" },
      }),
    ).toBe(
      "/org/acme/projects/project_1/jobs/job_1/strings?segment=key_1&queueFilter=all&targetLocale=fr-FR",
    );
  });

  it("opens the task for every other notification", () => {
    expect(
      taskNotificationPath({
        ...task,
        type: "sent_back",
        payload: { translationKeyId: "key_1", targetLocale: "fr-FR" },
      }),
    ).toBe("/org/acme/projects/project_1/jobs/job_1");
  });
});
