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
import type { ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";

/**
 * The buttons that end a product's settings. Disconnect always stands alone at the start, so nobody
 * presses it when they mean to save. Everything else is at the end, with Save last.
 */
export function PanelActions({
  disconnect,
  children,
}: {
  disconnect?: ReactNode;
  children?: ReactNode;
}) {
  if (!disconnect && !children) return null;
  return (
    <Box border="top" paddingTop="2u">
      <Row
        spacing="1u"
        alignX={disconnect ? "spaceBetween" : "end"}
        wrap="wrap"
        constrainChildren={false}
      >
        {disconnect}
        {children ? (
          <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
            {children}
          </Row>
        ) : null}
      </Row>
    </Box>
  );
}
