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
import { Text, Title } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import type { ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";

export function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Box tagName="section" width="full" display="flex" flexDirection="column">
      <Box paddingBottom="1.5u">
        <Rows spacing="0.5u">
          <Title tagName="h2" typographyRole="card-title" lineHeight="snug" tone="content">
            {title}
          </Title>
          {description ? (
            <Text size="small" tone="subtle">
              {description}
            </Text>
          ) : null}
        </Rows>
      </Box>
      <Box display="flex" width="full" flexDirection="column">
        {children}
      </Box>
    </Box>
  );
}
