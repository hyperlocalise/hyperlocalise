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
import { FormattedMessage, useIntl } from "react-intl";

import { PadlockIcon } from "@/components/ui/app-icons";
import { Text } from "@/components/ui/typography";
import type { BoundPort } from "@/packages/workflows/using-earlier-steps/bound-field";

import { ListedValueField } from "./choosing-from-a-list/listed-value-field";
import { stepChannelFieldMessages as messages } from "./step-channel-field.messages";

/** A Slack channel a Send Slack message step can post to. */
export type SlackChannelOption = { id: string; name: string; isPrivate: boolean };

/** A channel's name as Slack writes it, with one leading `#`. */
function slackChannelLabel(name: string): string {
  return `#${name.replace(/^#+/, "")}`;
}

function ChannelName({ channel }: { channel: SlackChannelOption }) {
  const intl = useIntl();
  return (
    <>
      <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
        {slackChannelLabel(channel.name)}
      </Text>
      {channel.isPrivate ? (
        <PadlockIcon
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-label={intl.formatMessage(messages.privateChannel)}
        />
      ) : null}
    </>
  );
}

/**
 * The channel of a Send Slack message step: one of the workspace's channels by name, or a typed
 * channel ID.
 */
export function StepChannelField({
  label,
  channels,
  ...field
}: {
  id: string;
  /** The label of the typed box; the list is labelled "Channel". */
  label: string;
  /** The channel's ID, or text that reads one from an earlier step. */
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  /** The channels a message can go to, or none where they cannot be listed. */
  channels: readonly SlackChannelOption[];
  port: BoundPort;
}) {
  const intl = useIntl();
  return (
    <ListedValueField
      {...field}
      typedLabel={label}
      options={channels.map((channel) => ({
        value: channel.id,
        searchText: channel.name,
        content: <ChannelName channel={channel} />,
      }))}
      words={{
        label: <FormattedMessage {...messages.channelLabel} />,
        choose: <FormattedMessage {...messages.chooseChannel} />,
        search: intl.formatMessage(messages.searchChannels),
        noMatch: <FormattedMessage {...messages.noChannels} />,
        help: <FormattedMessage {...messages.listHelp} />,
        typeInstead: <FormattedMessage {...messages.typeInstead} />,
        pickInstead: <FormattedMessage {...messages.pickInstead} />,
      }}
    />
  );
}
