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
import type { ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";

/** Stands in an `OptionRow` in place of a value: why there is nothing to choose, or not yet. */
export function OptionNote({
  state = "empty",
  children,
}: {
  state?: "empty" | "loading" | "failed";
  children: ReactNode;
}) {
  return (
    <Box paddingX="1u" paddingY="0.5u">
      <Row spacing="1u" alignY="center">
        {state === "loading" ? <Spinner /> : null}
        <Text
          tagName="span"
          size="small"
          tone={state === "failed" ? "critical" : "subtle"}
          wrapStyle="pretty"
        >
          {children}
        </Text>
      </Row>
    </Box>
  );
}
