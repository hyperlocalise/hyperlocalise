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
import { CheckIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";

/** What the app can do once it is allowed, on an `OauthConsentCard`. */
export function OauthConsentPermissions({
  title,
  permissions,
  note,
}: {
  title: ReactNode;
  permissions: MessageDescriptor[];
  /** What limits the app, or how to turn it off again. */
  note: ReactNode;
}) {
  return (
    <Box
      display="flex"
      flexDirection="column"
      spacing="1.5u"
      borderRadius="medium"
      border="standard"
      background="faint"
      padding="1.5u"
      textAlign="start"
    >
      <Rows spacing="1u">
        <Text size="xsmall" weight="medium" tone="subtle">
          {title}
        </Text>
        <List spacing="1u">
          {permissions.map((message) => (
            <Row
              tagName="li"
              key={message.id}
              spacing="1u"
              alignY="start"
              textSize="small"
              textTone="content"
              width="auto"
            >
              <CheckIcon
                aria-hidden
                weight="bold"
                className="mt-0.5 size-4 shrink-0 text-primary"
              />
              <FormattedMessage {...message} />
            </Row>
          ))}
        </List>
      </Rows>
      <Text size="small" tone="subtle">
        {note}
      </Text>
    </Box>
  );
}
