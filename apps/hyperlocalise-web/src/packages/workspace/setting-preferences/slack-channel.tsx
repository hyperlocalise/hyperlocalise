"use client";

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
import type { ReactElement, ReactNode } from "react";
import { SlackLogoIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";

import { slackChannelMessages as messages } from "./slack-channel.messages";

export type SlackChannelProps = {
  /** `unavailable` while the workspace itself has no Slack, which only an admin can change. */
  state: "unavailable" | "ready" | "connected";
  /** The name of the workspace's Slack. */
  teamName?: string | null;
  /** While connecting or disconnecting. */
  pending?: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  /** For an admin: a link to the page where the workspace gets its Slack. */
  setUpLink?: ReactElement;
  /** Shown under the setting when connecting failed. */
  notice?: ReactNode;
};

/** Someone's own notifications as Slack direct messages: connect, disconnect, or who can set it up. */
export function SlackChannel({
  state,
  teamName,
  pending = false,
  onConnect,
  onDisconnect,
  setUpLink,
  notice,
}: SlackChannelProps) {
  const intl = useIntl();
  const connectedDescription = teamName
    ? intl.formatMessage(messages.connectedTo, { team: teamName })
    : intl.formatMessage(messages.description);
  const description = {
    unavailable: intl.formatMessage(setUpLink ? messages.setUp : messages.askAdmin),
    ready: intl.formatMessage(messages.description),
    connected: connectedDescription,
  }[state];

  return (
    <Rows spacing="1u">
      <SettingsItem label={intl.formatMessage(messages.label)} description={description}>
        {state === "unavailable" && setUpLink ? (
          <Button variant="outline" render={setUpLink}>
            <FormattedMessage {...messages.openIntegrations} />
          </Button>
        ) : null}
        {state === "ready" ? (
          <Button variant="outline" pending={pending} onClick={onConnect}>
            <SlackLogoIcon aria-hidden />
            <FormattedMessage {...messages.connect} />
          </Button>
        ) : null}
        {state === "connected" ? (
          <Button variant="outline" pending={pending} onClick={onDisconnect}>
            <FormattedMessage {...messages.disconnect} />
          </Button>
        ) : null}
      </SettingsItem>
      {notice}
    </Rows>
  );
}
