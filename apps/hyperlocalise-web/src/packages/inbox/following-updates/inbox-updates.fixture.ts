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
import type { InboxNotification } from "./inbox-updates";

const HOUR_MS = 60 * 60 * 1000;
export const hoursFromNow = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();

export const MIA = { userId: "user_mia", displayName: "Mia Tanaka", avatarUrl: null };
export const JONAS = { userId: "user_jonas", displayName: "Jonas Weber", avatarUrl: null };
export const AGENT = {
  userId: "",
  displayName: "Hyperlocalise",
  avatarUrl: null,
  kind: "agent" as const,
};

type Update = Partial<Omit<InboxNotification, "task" | "payload">> & {
  payload?: Partial<InboxNotification["payload"]>;
  title: string;
  answer?: string;
  task?: Partial<NonNullable<InboxNotification["task"]>> | null;
  hoursAgo: number;
  read?: boolean;
};

/** One notification, about a task of the reader unless `task` is null. */
export function update(
  type: string,
  { title, answer, task, payload, hoursAgo, read = false, ...rest }: Update,
): InboxNotification {
  const createdAt = hoursFromNow(-hoursAgo);
  return {
    id: `${type}-${title}`,
    projectId: "project_1",
    jobId: task === null ? null : `job-${task?.title ?? title}`,
    type,
    payload: {
      issueTitle: title,
      commentExcerpt: answer,
      translationKeyId: "key_1",
      targetLocale: "fr-FR",
      ...payload,
    },
    task:
      task === null
        ? null
        : {
            title: type.startsWith("job_") ? title : null,
            status: "waiting_for_review",
            dueAt: null,
            targetLocales: ["fr-FR"],
            isReaders: true,
            ...task,
          },
    readAt: read ? createdAt : null,
    createdAt,
    ...rest,
  };
}
