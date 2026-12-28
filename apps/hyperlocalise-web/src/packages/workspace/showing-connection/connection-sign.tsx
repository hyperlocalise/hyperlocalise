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
import {
  CloudCheckIcon,
  CloudIcon,
  CloudSlashIcon,
  CloudWarningIcon,
  WarningCircleIcon,
  WifiLowIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Text, type TypographyTone } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { ConnectionCard, type KeptWork } from "./explaining/connection-card";
import type { ConnectionState } from "./connection-store";
import { connectionSignMessages as messages } from "./showing-connection.messages";

type Look = { icon: Icon; tone: TypographyTone; label: string; detail?: string };

function describe(state: ConnectionState, intl: IntlShape): Look {
  const kept = (count: number) =>
    count > 0 ? intl.formatMessage(messages.kept, { count }) : undefined;
  switch (state.kind) {
    case "offline":
    case "outage": {
      const isOffline = state.kind === "offline";
      return {
        icon: isOffline ? CloudSlashIcon : CloudWarningIcon,
        // Red only when closing the tab loses something.
        tone: state.inTab > 0 ? "critical" : "warn",
        label: intl.formatMessage(isOffline ? messages.offline : messages.outage),
        detail:
          state.inTab > 0
            ? intl.formatMessage(messages.inTab, { count: state.inTab })
            : kept(state.kept),
      };
    }
    case "slow":
      return {
        icon: WifiLowIcon,
        tone: "warn",
        label: intl.formatMessage(messages.slow),
        detail: intl.formatMessage(messages.sending, { count: state.kept }),
      };
    case "paused":
      return {
        icon: CloudIcon,
        tone: "subtle",
        label: intl.formatMessage(messages.paused),
        detail: kept(state.kept),
      };
    case "back": {
      const { sending, sent, refused } = state;
      const sentText = sent > 0 ? intl.formatMessage(messages.sent, { count: sent }) : undefined;
      const refusedText = intl.formatMessage(messages.refused, { count: refused });
      let detail = sentText;
      if (sending > 0) detail = intl.formatMessage(messages.sending, { count: sending });
      else if (refused > 0) {
        detail = sentText
          ? intl.formatMessage(messages.sentRefused, { sent: sentText, refused: refusedText })
          : refusedText;
      }
      return {
        icon: refused > 0 ? WarningCircleIcon : CloudCheckIcon,
        tone: refused > 0 ? "warn" : "positive",
        label: intl.formatMessage(messages.back),
        detail,
      };
    }
  }
}

/**
 * Says in the app's header that something is wrong with the connection and what happens to the
 * person's edits. Its card says what still works. Shows nothing while all is well.
 */
export function ConnectionSign({
  state,
  keeps,
  statusPageUrl,
  onTryAgain,
}: {
  state: ConnectionState | null;
  keeps: KeptWork;
  statusPageUrl: string;
  onTryAgain: () => void;
}) {
  const intl = useIntl();
  const [isOpen, setIsOpen] = useState(false);
  // "Back online" goes away by itself, but not while someone reads its card.
  const [lastState, setLastState] = useState(state);
  if (state && state !== lastState) setLastState(state);
  const shown = state ?? (isOpen ? lastState : null);
  const look = shown ? describe(shown, intl) : null;

  return (
    <Box data-testid="connection-sign" flexSize="fixed">
      {/* Always there: a screen reader only reads what changes in a region it knows. */}
      <VisuallyHidden role="status">
        {look ? [look.label, look.detail].filter(Boolean).join(". ") : ""}
      </VisuallyHidden>
      {shown && look ? (
        <Popover presentation="auto" open={isOpen} onOpenChange={setIsOpen}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                tone={
                  look.tone === "critical"
                    ? "critical"
                    : look.tone === "warn"
                      ? "warning"
                      : undefined
                }
              />
            }
          >
            <Text tagName="span" tone={look.tone} size="inherit">
              <look.icon data-icon="inline-start" weight="fill" aria-hidden />
            </Text>
            {/* A narrow header only has room for the icon. */}
            <VisuallyHidden below="medium">{look.label}</VisuallyHidden>
            {look.detail ? (
              <>
                <Box hideBelow="large">
                  <Separator orientation="vertical" length="short" />
                </Box>
                <VisuallyHidden below="large">
                  <Text tagName="span" size="inherit" weight="regular" tone="inherit">
                    {look.detail}
                  </Text>
                </VisuallyHidden>
              </>
            ) : null}
          </PopoverTrigger>
          <PopoverContent align="end" width="xl" spacing="1.5u">
            <ConnectionCard
              state={shown}
              keeps={keeps}
              statusPageUrl={statusPageUrl}
              onTryAgain={onTryAgain}
            />
          </PopoverContent>
        </Popover>
      ) : null}
    </Box>
  );
}
