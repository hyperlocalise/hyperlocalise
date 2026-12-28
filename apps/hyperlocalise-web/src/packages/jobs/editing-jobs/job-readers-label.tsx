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
import { UsersIcon } from "@phosphor-icons/react";

import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

/** Who reads the text of a section, at the end of its title row. */
export function JobReadersLabel({ children }: { children: ReactNode }) {
  return (
    <Row spacing="0.5u" alignY="center" width="auto">
      <UsersIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <Text tagName="span" size="xsmall" tone="subtle">
        {children}
      </Text>
    </Row>
  );
}
