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
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Column } from "@/components/ui/layout/column";
import { Text } from "@/components/ui/typography";

import { choosingTriggersMessages as messages } from "./choosing-triggers.messages";
import { Prose, TriggerDetailRow } from "./reading-as-prose/trigger-line";

/** The address of the chat page that starts the automation. */
export function WebChatTriggerDetails({
  chat,
}: {
  /** Null until the automation is saved, because the address needs its id. */
  chat: {
    /** The app's field that shows and copies the address. */
    urlField: ReactNode;
    /** The link that opens the chat. The button puts its text inside it. */
    link: ReactElement;
  } | null;
}) {
  if (!chat) {
    return (
      <TriggerDetailRow>
        <Text tagName="span" size="small" tone="subtle">
          <FormattedMessage {...messages.webChatUrlPending} />
        </Text>
      </TriggerDetailRow>
    );
  }

  return (
    <TriggerDetailRow>
      <Prose>
        <FormattedMessage {...messages.chatUrl} />
      </Prose>
      <Column minWidth="16rem">{chat.urlField}</Column>
      <Button type="button" variant="outline" size="sm" shape="pill" render={chat.link}>
        <FormattedMessage {...messages.openChat} />
      </Button>
    </TriggerDetailRow>
  );
}
