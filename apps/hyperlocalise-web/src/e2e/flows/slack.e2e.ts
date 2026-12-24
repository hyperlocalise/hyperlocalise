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
/**
 * HL-1386: the Slack bot, and the shared Slack Connect channel of a new workspace.
 * docker/slack-mock-e2e stands in for Slack. Each test makes its own Slack workspace there.
 */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { slackConnectInviteBannerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dashboard/_components/slack-connect-invite-banner.messages";
import { slackIntegrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/slack-integration-row.messages";
import { slackConnectChannelName } from "@/lib/agents/slack/connect-channel-name";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationDashboardPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { toast } from "../helpers/bilingual-files";
import { localIds } from "../helpers/library-fixture";
import {
  connectSlack,
  createSlackWorkspace,
  inviteSlackBot,
  postSlackMessage,
  readSlackConnectChannels,
  readSlackReplies,
  slackRow,
  waitForSlackReactions,
  waitForSlackReplies,
} from "../helpers/slack-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 180_000;

describe("Slack", () => {
  useE2eBrowser();

  // @journey connect.slack
  it(
    "answers a member who mentions the bot, in the message's thread",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const { organizationId } = await localIds(admin);
      const slack = await createSlackWorkspace({
        name: "Harbour Tea",
        people: [
          { name: "ann", email: admin.email },
          { name: "zed", email: "zed@harbour-tea.test" },
        ],
        channels: ["launches"],
      });
      const [member, stranger] = slack.people;
      const [channel] = slack.channels;

      await connectSlack(page, admin, slack, member!);

      // Coming back from Slack opens the row, which names the Slack workspace.
      await slackRow(page)
        .row.getByText(uiText(slackIntegrationRowMessages.workspaceId, { teamId: slack.teamId }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const connectors = await db
        .select({ enabled: schema.connectors.enabled, config: schema.connectors.config })
        .from(schema.connectors)
        .where(
          and(
            eq(schema.connectors.organizationId, organizationId),
            eq(schema.connectors.kind, "slack"),
          ),
        );
      expect(connectors).toEqual([
        {
          enabled: true,
          config: expect.objectContaining({ teamId: slack.teamId, botUserId: slack.botUserId }),
        },
      ]);

      // The list that an automation's Slack step offers.
      const channels = await page.request.get(
        e2eUrl(`/api/orgs/${admin.organizationSlug}/visual-workflow-slack-channels`),
      );
      expect(await channels.json()).toEqual({
        channels: [{ id: channel!.id, name: "launches", isPrivate: false }],
      });

      await inviteSlackBot(slack, member!, channel!.id);
      const mention = `<@${slack.botUserId}>`;
      const chatter = await postSlackMessage(member!, channel!.id, "The launch is on Friday");
      const refused = await postSlackMessage(stranger!, channel!.id, `${mention} hello`);
      const asked = await postSlackMessage(member!, channel!.id, `${mention} hello from Slack`);

      // The bot's own fixed English text, then the AI mock's answer.
      const answers = await waitForSlackReplies(member!, channel!.id, asked, 2);
      expect(answers.map(({ user }) => user)).toEqual([slack.botUserId, slack.botUserId]);
      expect(answers[0]!.text).toContain("On it");
      expect(answers[1]!.text).toContain("Mock reply to:");
      expect(answers[1]!.text).toContain("hello from Slack");

      // Someone whose email belongs to no member is told so, and gets no answer.
      const [refusal] = await waitForSlackReplies(member!, channel!.id, refused, 1);
      expect(refusal!.text).toContain("couldn't verify your account");
      // HL-1762: asking again in that thread gets ❌ only, which the bot needs `reactions:write` for.
      const again = await postSlackMessage(stranger!, channel!.id, `${mention} please`, refused);
      await expect(
        waitForSlackReactions(member!, channel!.id, refused, again),
      ).resolves.toMatchObject([{ name: "x", users: [slack.botUserId] }]);

      // Only the member's question became a conversation, and nobody is answered without a mention.
      await expect(
        db
          .select({ source: schema.interactions.source, title: schema.interactions.title })
          .from(schema.interactions)
          .where(eq(schema.interactions.organizationId, organizationId)),
      ).resolves.toEqual([
        { source: "slack_agent", title: expect.stringContaining("hello from Slack") },
      ]);
      await expect(readSlackReplies(member!, channel!.id, chatter)).resolves.toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.slack.channel
  it(
    "makes a shared Slack channel for a new workspace and invites the person who asked",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      const { organizationId, userId } = await localIds(admin);
      await expect(readSlackConnectChannels(organizationId)).resolves.toEqual([]);

      await openPage(page, organizationDashboardPath(admin.organizationSlug), "page-dashboard");
      const overview = page.getByTestId("page-dashboard");
      const requestInvite = overview.getByRole("button", {
        name: uiText(slackConnectInviteBannerMessages.requestInvite),
        exact: true,
      });
      await requestInvite.click({ timeout: UI_TIMEOUT_MS });
      await toast(page, uiPattern(slackConnectInviteBannerMessages.requestSuccess)).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await overview
        .getByText(uiText(slackConnectInviteBannerMessages.invitedTitle), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const [channel, ...others] = await readSlackConnectChannels(organizationId);
      expect(others).toEqual([]);
      expect(channel).toMatchObject({
        name: slackConnectChannelName(admin.organizationSlug, organizationId),
        isPrivate: true,
        connectInvites: [{ email: admin.email }],
      });
      // SLACK_CONNECT_HOST_USER_IDS in docker-compose.e2e.yml.
      expect(channel!.members).toContain("U0SUPPORT");
      await expect(
        db
          .select({
            slackChannelId: schema.slackConnectInvites.slackChannelId,
            lastInviteId: schema.slackConnectInvites.lastInviteId,
            lastInvitedEmail: schema.slackConnectInvites.lastInvitedEmail,
            lastInvitedByUserId: schema.slackConnectInvites.lastInvitedByUserId,
          })
          .from(schema.slackConnectInvites)
          .where(eq(schema.slackConnectInvites.organizationId, organizationId)),
      ).resolves.toEqual([
        {
          slackChannelId: channel!.id,
          lastInviteId: channel!.connectInvites[0]!.id,
          lastInvitedEmail: admin.email,
          lastInvitedByUserId: userId,
        },
      ]);

      // Asking again at once sends nothing more.
      await requestInvite.click({ timeout: UI_TIMEOUT_MS });
      await toast(page, uiPattern(slackConnectInviteBannerMessages.rateLimited)).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      const [unchanged] = await readSlackConnectChannels(organizationId);
      expect(unchanged!.connectInvites).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});
