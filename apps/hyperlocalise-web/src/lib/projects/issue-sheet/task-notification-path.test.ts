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
  it.each(["query_answered", "sent_back", "comment", "comment_resolved", "mentioned"])(
    "opens the string of %s in the task's editor",
    (type) => {
      expect(
        taskNotificationPath({
          ...task,
          type,
          payload: { translationKeyId: "key_1", targetLocale: "fr-FR" },
        }),
      ).toBe(
        "/org/acme/projects/project_1/jobs/job_1/strings?segment=key_1&queueFilter=all&targetLocale=fr-FR",
      );
    },
  );

  it("opens the strings whose source text changed in the task's editor", () => {
    expect(
      taskNotificationPath({ ...task, type: "source_changed", payload: { targetLocale: "fr-FR" } }),
    ).toBe(
      "/org/acme/projects/project_1/jobs/job_1/strings?queueFilter=source_changed&targetLocale=fr-FR",
    );
  });

  it("opens the task for every other notification", () => {
    expect(
      taskNotificationPath({
        ...task,
        type: "job_due_soon",
        payload: { translationKeyId: "key_1", targetLocale: "fr-FR" },
      }),
    ).toBe("/org/acme/projects/project_1/jobs/job_1");
  });
});
