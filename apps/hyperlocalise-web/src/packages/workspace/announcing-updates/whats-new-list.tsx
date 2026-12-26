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
import { ArrowRightIcon } from "@phosphor-icons/react";
import { createElement, useId, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { IconTile } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { StatusDot } from "@/components/ui/status-dot";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { announcingUpdatesMessages as messages } from "./announcing-updates.messages";
import { groupUpdatesByMonth, type ShownUpdate } from "./product-update";

export type UpdateLinkProps = {
  href: string;
  className: string;
  children: ReactNode;
  "aria-describedby": string;
  onClick: (event: MouseEvent) => void;
};

export type UpdateLinkRenderer = (props: UpdateLinkProps) => ReactElement;

/** Recent changes by month. Each row is one link to the place where people can use the change. */
export function WhatsNewList({
  updates,
  renderLink,
  onOpenUpdate,
}: {
  updates: readonly ShownUpdate[];
  renderLink: UpdateLinkRenderer;
  onOpenUpdate: (event: MouseEvent) => void;
}) {
  const intl = useIntl();
  const id = useId();

  return (
    <Box display="flex" flexDirection="column" spacing="1.5u" padding="0.5u">
      {groupUpdatesByMonth(updates).map(({ month, updates: monthUpdates }) => (
        <Box key={month} tagName="section" aria-labelledby={`${id}-${month}`}>
          <Box paddingX="1.5u" paddingTop="1u" paddingBottom="0.5u">
            <Title id={`${id}-${month}`} tagName="h3" typographyRole="row-title">
              {intl.formatDate(month, { month: "long", year: "numeric", timeZone: "UTC" })}
            </Title>
          </Box>
          <List variant="rows" aria-labelledby={`${id}-${month}`}>
            {monthUpdates.map((update) => {
              const actionId = `${id}-${update.id}`;
              return (
                <ListItem key={update.id}>
                  <Box display="flex" alignY="start" spacing="1.5u">
                    <IconTile tone={update.tone} align="text">
                      {createElement(update.icon, { className: "size-4.5" })}
                    </IconTile>
                    <Box
                      display="flex"
                      flexDirection="column"
                      flexSize="fill"
                      minWidth="0"
                      spacing="0.25u"
                    >
                      <Text size="small" weight="medium">
                        {renderLink({
                          href: update.href,
                          className:
                            "outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset",
                          "aria-describedby": actionId,
                          onClick: onOpenUpdate,
                          children: <FormattedMessage {...update.title} />,
                        })}
                      </Text>
                      <Text size="small" tone="subtle" wrapStyle="pretty">
                        <FormattedMessage {...update.text} />
                      </Text>
                      <Row spacing="0.5u" alignY="center">
                        <Text id={actionId} size="small" weight="medium" tone="primary">
                          <FormattedMessage {...update.action} />
                        </Text>
                        <ArrowRightIcon
                          aria-hidden
                          className="size-3.5 text-primary rtl:rotate-180"
                        />
                      </Row>
                    </Box>
                    {update.unread ? (
                      <Box flexSize="fixed">
                        <StatusDot tone="primary" align="text" />
                        <VisuallyHidden>
                          <FormattedMessage {...messages.unread} />
                        </VisuallyHidden>
                      </Box>
                    ) : null}
                  </Box>
                </ListItem>
              );
            })}
          </List>
        </Box>
      ))}
    </Box>
  );
}
