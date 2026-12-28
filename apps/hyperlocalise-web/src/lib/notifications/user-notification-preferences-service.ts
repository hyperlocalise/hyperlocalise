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
import { and, eq, inArray } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type { ProjectNotificationLevel } from "@/lib/database/schema/issue-sheet";
import { createLogger } from "@/lib/log";

import {
  DEFAULT_USER_NOTIFICATION_PREFERENCES,
  NEW_ACCOUNT_EMAIL_PREFERENCES,
  type UserNotificationPreferences,
} from "./user-notification-preferences";

export {
  DEFAULT_USER_NOTIFICATION_PREFERENCES,
  type UserNotificationPreferences,
} from "./user-notification-preferences";

const logger = createLogger("user-notification-preferences-service");

export class UserNotificationPreferencesService {
  constructor(private readonly database: typeof db = db) {}

  async getForUser(
    userId: string,
    database: DatabaseClient = this.database,
  ): Promise<UserNotificationPreferences> {
    const [row] = await database
      .select({
        emailEnabled: schema.userNotificationPreferences.emailEnabled,
        emailFormat: schema.userNotificationPreferences.emailFormat,
        availableTasks: schema.userNotificationPreferences.availableTasksEnabled,
        inboxOff: schema.userNotificationPreferences.inboxOff,
        emailOff: schema.userNotificationPreferences.emailOff,
        slackOff: schema.userNotificationPreferences.slackOff,
      })
      .from(schema.userNotificationPreferences)
      .where(eq(schema.userNotificationPreferences.userId, userId))
      .limit(1);

    if (!row) {
      return { ...DEFAULT_USER_NOTIFICATION_PREFERENCES };
    }

    return row;
  }

  /** The projects a person hears less of, among the given ones. */
  async getProjectLevels(
    userId: string,
    projectIds: string[],
    database: DatabaseClient = this.database,
  ): Promise<Map<string, ProjectNotificationLevel>> {
    if (projectIds.length === 0) return new Map();
    const levels = schema.userProjectNotificationLevels;
    const rows = await database
      .select({ projectId: levels.projectId, level: levels.level })
      .from(levels)
      .where(and(eq(levels.userId, userId), inArray(levels.projectId, projectIds)));
    return new Map(rows.map(({ projectId, level }) => [projectId, level]));
  }

  /**
   * Turns digest emails on for an account that is being created. Someone without saved settings
   * gets no email, so accounts from before this stay as they were. Never replaces saved settings.
   */
  async startForNewAccount(
    userId: string,
    database: DatabaseClient = this.database,
  ): Promise<void> {
    await database
      .insert(schema.userNotificationPreferences)
      .values({ userId, ...NEW_ACCOUNT_EMAIL_PREFERENCES })
      .onConflictDoNothing();
  }

  async upsertForUser(
    userId: string,
    input: UserNotificationPreferences,
    database: DatabaseClient = this.database,
  ): Promise<UserNotificationPreferences> {
    const { emailFormat } = input;

    const channels = {
      ...(input.inboxOff ? { inboxOff: input.inboxOff } : {}),
      ...(input.emailOff ? { emailOff: input.emailOff } : {}),
      ...(input.slackOff ? { slackOff: input.slackOff } : {}),
    };

    const [row] = await database
      .insert(schema.userNotificationPreferences)
      .values({
        userId,
        emailEnabled: input.emailEnabled,
        emailFormat,
        ...(input.availableTasks !== undefined
          ? { availableTasksEnabled: input.availableTasks }
          : {}),
        ...channels,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.userNotificationPreferences.userId,
        set: {
          emailEnabled: input.emailEnabled,
          emailFormat,
          ...(input.availableTasks !== undefined
            ? { availableTasksEnabled: input.availableTasks }
            : {}),
          ...channels,
          updatedAt: new Date(),
        },
      })
      .returning({
        emailEnabled: schema.userNotificationPreferences.emailEnabled,
        emailFormat: schema.userNotificationPreferences.emailFormat,
        availableTasks: schema.userNotificationPreferences.availableTasksEnabled,
        inboxOff: schema.userNotificationPreferences.inboxOff,
        emailOff: schema.userNotificationPreferences.emailOff,
        slackOff: schema.userNotificationPreferences.slackOff,
      });

    if (!row) {
      logger.error({ userId }, "failed to upsert notification preferences");
      throw new Error("failed_to_upsert_notification_preferences");
    }

    return row;
  }
}

export const userNotificationPreferencesService = new UserNotificationPreferencesService();
