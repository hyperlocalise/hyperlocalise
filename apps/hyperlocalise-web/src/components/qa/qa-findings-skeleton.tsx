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
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";

import { qaMessages as m } from "./qa.messages";

/** The findings list while it loads: a key line, two texts and a finding per string. */
export function QaFindingsSkeleton() {
  const intl = useIntl();
  return (
    <Box
      role="status"
      aria-label={intl.formatMessage(m.loading)}
      overflow="hidden"
      borderRadius="medium"
      border="standard"
      background="surface"
    >
      <Rows spacing="0" dividers>
        {[0, 1, 2, 3].map((row) => (
          <Box key={row} padding="2u">
            <Rows spacing="1.5u">
              <Skeleton height={4} width="1/3" />
              <Grid columns={{ medium: 2, base: 1 }} spacing="2u">
                <Skeleton height={5} width="full" />
                <Skeleton height={5} width="full" />
              </Grid>
              <Skeleton height={8} width="full" />
            </Rows>
          </Box>
        ))}
      </Rows>
    </Box>
  );
}

/** Nothing to list for these filters. */
export function QaNoMatches({ message, onClear }: { message: string; onClear?: () => void }) {
  const intl = useIntl();
  return (
    <Box border="standard" borderStyle="dashed" borderRadius="medium" padding="4u">
      <Rows spacing="1.5u" alignX="center">
        <Text size="small">{message}</Text>
        {onClear ? (
          <Button variant="outline" size="sm" onClick={onClear}>
            {intl.formatMessage(m.clearAll)}
          </Button>
        ) : null}
      </Rows>
    </Box>
  );
}
