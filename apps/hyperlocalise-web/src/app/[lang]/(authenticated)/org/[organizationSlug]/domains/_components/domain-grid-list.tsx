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
import { Grid, type GridTemplate } from "@/components/ui/layout/grid";

/** The column names above the rows of a domain research list. */
export function DomainGridHeader({
  columns,
  children,
}: {
  columns: GridTemplate;
  children: ReactNode;
}) {
  return (
    <Box
      border="bottom"
      background="faint"
      paddingX="1.5u"
      paddingY="1.25u"
      textSize="xsmall"
      textWeight="medium"
      textTone="subtle"
    >
      <Grid columns={columns} spacing="1.5u" alignY="center">
        {children}
      </Grid>
    </Box>
  );
}

/** One row of a domain research list. Give it the same columns as the header. */
export function DomainGridRow({
  columns,
  children,
}: {
  columns: GridTemplate;
  children: ReactNode;
}) {
  return (
    <Box paddingX="1.5u" paddingY="1.25u">
      <Grid columns={columns} spacing="1.5u" alignY="center">
        {children}
      </Grid>
    </Box>
  );
}
