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
"use client";

import type { ReactNode } from "react";

import type { DoneMarkState } from "@/components/ui/done-mark";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";

/** The connections to one product, for a product that can have several. */
export function ConnectionList<Connection extends { id: string; displayName: string }>({
  connections,
  done,
  renderDetails,
  renderActions,
}: {
  connections: readonly Connection[];
  /** Marks a connection under its id. */
  done: DoneMarkState;
  /** The lines under the name. */
  renderDetails?: (connection: Connection) => ReactNode;
  renderActions: (connection: Connection) => ReactNode;
}) {
  return (
    <List spacing="1u">
      {connections.map((connection) => (
        <Box
          tagName="li"
          key={connection.id}
          background={done.labelAt(connection.id) ? "positive" : undefined}
          display="flex"
          flexWrap="wrap"
          alignY="center"
          alignX="spaceBetween"
          spacing="1u"
          borderRadius="medium"
          border="standard"
          paddingX="1.5u"
          paddingY="1u"
        >
          <Box minWidth="0">
            <Text tagName="div" lineClamp={1} size="small" tone="content">
              {connection.displayName}
            </Text>
            {renderDetails?.(connection)}
          </Box>
          <Row spacing="1u" alignY="center" width="auto">
            {done.markAt(connection.id)}
            {renderActions(connection)}
          </Row>
        </Box>
      ))}
    </List>
  );
}
