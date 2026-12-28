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
import { and, eq } from "drizzle-orm";

import {
  findSlackUserIdByEmail,
  sendSlackDirectMessage,
  type SlackCallError,
} from "@/lib/agents/slack/direct-messages";
import {
  findSlackConnectorForOrganization,
  getSlackConnectorTeamId,
} from "@/lib/agents/slack/helpers";
import { getSlackBotTokenForOrganization } from "@/lib/agents/slack/post-channel-message";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { db, schema } from "@/lib/database/client";
import { createLogger } from "@/lib/log";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

const logger = createLogger("slack-connection");

export type SlackDirectMessages = {
  /** Whether the workspace has Slack connected, which an admin does under Integrations. */
  available: boolean;
  /** Whether this person gets their notifications there. */
  connected: boolean;
  /** The name of the Slack workspace. */
  teamName: string | null;
};

export type ConnectSlackError =
  | { code: "slack_not_connected" }
  | { code: "slack_account_not_found" }
  | { code: "slack_unavailable" };

type Person = { organizationId: string; userId: string };

function ownConnection({ organizationId, userId }: Person) {
  return and(
    eq(schema.userSlackConnections.organizationId, organizationId),
    eq(schema.userSlackConnections.userId, userId),
  );
}

async function findSlackTeam(organizationId: string) {
  const connector = await findSlackConnectorForOrganization(organizationId);
  const id = getSlackConnectorTeamId(connector);
  if (!id) return null;
  const name = (connector?.config as { teamName?: unknown } | undefined)?.teamName;
  return { id, name: typeof name === "string" && name ? name : null };
}

export async function getSlackDirectMessages(person: Person): Promise<SlackDirectMessages> {
  const team = await findSlackTeam(person.organizationId);
  if (!team) return { available: false, connected: false, teamName: null };
  const [connection] = await db
    .select({ teamId: schema.userSlackConnections.slackTeamId })
    .from(schema.userSlackConnections)
    .where(ownConnection(person))
    .limit(1);
  return { available: true, connected: connection?.teamId === team.id, teamName: team.name };
}

/**
 * Finds the person in the workspace's Slack by the email address they sign in with, and says hello
 * there. Nothing is saved unless that message arrives.
 */
export async function connectSlackDirectMessages(
  person: Person & { email: string },
): Promise<Result<SlackDirectMessages, ConnectSlackError>> {
  const { organizationId, userId, email } = person;
  const failed = (step: string, error: SlackCallError): Result<never, ConnectSlackError> => {
    logger.warn({ organizationId, userId, step, ...error }, "could not connect slack messages");
    return err({ code: "slack_unavailable" });
  };

  const team = await findSlackTeam(organizationId);
  const botToken = team && (await getSlackBotTokenForOrganization(organizationId));
  if (!team || !botToken) return err({ code: "slack_not_connected" });

  const slackUserId = await findSlackUserIdByEmail({ botToken, email });
  if (isErr(slackUserId)) return failed("find", slackUserId.error);
  if (!slackUserId.value) return err({ code: "slack_account_not_found" });

  const [preferences] = await db
    .select({ locale: schema.userPreferences.locale })
    .from(schema.userPreferences)
    .where(eq(schema.userPreferences.userId, userId))
    .limit(1);
  const intl = getIntlShape(normalizeAppLocale(preferences?.locale ?? "") ?? DEFAULT_APP_LOCALE);
  const hello = await sendSlackDirectMessage({
    botToken,
    slackUserId: slackUserId.value,
    updates: [
      {
        title: intl.formatMessage({
          defaultMessage:
            "Your Hyperlocalise notifications now come here too. You choose which ones in your account settings.",
          id: "SO38dRbGP9",
          description: "First Slack direct message to someone who connected Slack",
        }),
      },
    ],
  });
  if (isErr(hello)) return failed("hello", hello.error);

  const connection = {
    slackTeamId: team.id,
    slackUserId: slackUserId.value,
    createdAt: new Date(),
  };
  await db
    .insert(schema.userSlackConnections)
    .values({ organizationId, userId, ...connection })
    .onConflictDoUpdate({
      target: [schema.userSlackConnections.userId, schema.userSlackConnections.organizationId],
      set: connection,
    });
  return ok({ available: true, connected: true, teamName: team.name });
}

export async function disconnectSlackDirectMessages(person: Person): Promise<SlackDirectMessages> {
  await db.delete(schema.userSlackConnections).where(ownConnection(person));
  return getSlackDirectMessages(person);
}
