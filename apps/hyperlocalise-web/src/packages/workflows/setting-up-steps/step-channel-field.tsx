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
import { CaretUpDownIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { PadlockIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Label } from "@/components/ui/label";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { stepChannelFieldMessages as messages } from "./step-channel-field.messages";
import {
  PortMark,
  WorkflowBoundField,
  type BoundPort,
} from "@/packages/workflows/using-earlier-steps/bound-field";

/** A Slack channel a Send Slack message step can post to. */
export type SlackChannelOption = { id: string; name: string; isPrivate: boolean };

/** A channel's name as Slack writes it, with one leading `#`. */
function slackChannelLabel(name: string): string {
  return `#${name.replace(/^#+/, "")}`;
}

/** Channels shown at once; the search narrows a longer list. */
const CHANNEL_LIST_LIMIT = 100;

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
 * The channel of a Send Slack message step. With the workspace's channels at hand it is a
 * searchable list of them by name; a channel that is not listed, or one an earlier step gives,
 * can still be typed. Without the list (no Slack connection, or one that cannot list channels),
 * and while a wire feeds the setting, it is the typed field it has always been.
 */
export function StepChannelField({
  id,
  label,
  value,
  onChange,
  invalid = false,
  channels,
  port,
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
  const selected = channels.find((channel) => channel.id === value.trim());
  // Until the person chooses, a value that is not one of the channels (a typed ID, or text that
  // reads an earlier step) stays in the typed box, and anything else shows the list.
  const [mode, setMode] = useState<"auto" | "typed" | "list">("auto");
  const typed = mode === "typed" || (mode === "auto" && value.trim() !== "" && !selected);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const labelId = `${id}-label`;

  const canList = !port.source && channels.length > 0;
  if (!canList || typed) {
    return (
      <Box display="grid" spacing="0.5u">
        <WorkflowBoundField
          id={id}
          label={label}
          value={value}
          onChange={(next) => {
            // Once the person types here, clearing the box to retype keeps it a box.
            if (mode === "auto") setMode("typed");
            onChange(next);
          }}
          invalid={invalid}
          port={port}
        />
        {canList ? (
          <Button
            type="button"
            variant="link"
            size="xs"
            width="content"
            onClick={() => setMode("list")}
          >
            <FormattedMessage {...messages.pickInstead} />
          </Button>
        ) : null}
      </Box>
    );
  }

  const needle = search.trim().toLowerCase().replace(/^#/, "");
  const matching = channels.filter(
    (channel) =>
      !needle || channel.name.toLowerCase().includes(needle) || channel.id.toLowerCase() === needle,
  );

  return (
    <Box display="grid" spacing="1u" data-slot="slack-channel-field">
      <Row spacing="1u" alignY="center" width="auto">
        <PortMark type={port.type} filled={false} />
        <Label id={labelId} htmlFor={id}>
          <FormattedMessage {...messages.channelLabel} />
        </Label>
      </Row>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setSearch("");
        }}
      >
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="field"
              role="combobox"
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              aria-labelledby={labelId}
              aria-invalid={invalid || undefined}
              width="full"
              tone={selected ? undefined : "muted"}
            />
          }
        >
          <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
            {selected ? (
              <ChannelName channel={selected} />
            ) : (
              <FormattedMessage {...messages.chooseChannel} />
            )}
          </Row>
          <CaretUpDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </PopoverTrigger>
        <PopoverContent align="start" width="lg" padding="0" spacing="0" sideOffset={4}>
          <Command filter={false} query={search} onQueryChange={setSearch}>
            <CommandInput placeholder={intl.formatMessage(messages.searchChannels)} />
            <CommandList id={listId}>
              {matching.length > 0 ? (
                <CommandGroup>
                  {matching.slice(0, CHANNEL_LIST_LIMIT).map((channel) => (
                    <CommandItem
                      key={channel.id}
                      value={channel.id}
                      checked={channel.id === selected?.id}
                      onSelect={() => {
                        setOpen(false);
                        setSearch("");
                        setMode("list");
                        onChange(channel.id);
                      }}
                    >
                      <ChannelName channel={channel} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
            </CommandList>
            <CommandEmpty>
              <FormattedMessage {...messages.noChannels} />
            </CommandEmpty>
          </Command>
          <Box
            tagName="p"
            border="top"
            paddingX="1.5u"
            paddingY="1u"
            textSize="xsmall"
            textTone="subtle"
          >
            <FormattedMessage {...messages.listHelp} />
          </Box>
        </PopoverContent>
      </Popover>
      <Button
        type="button"
        variant="link"
        size="xs"
        width="content"
        onClick={() => setMode("typed")}
      >
        <FormattedMessage {...messages.typeInstead} />
      </Button>
    </Box>
  );
}
