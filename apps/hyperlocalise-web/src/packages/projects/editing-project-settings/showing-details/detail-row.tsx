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
import { NoValue } from "@/components/ui/no-value";
import type { ReactNode } from "react";

import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";

export function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <Rows spacing="0.5u" minWidth="0">
      <TypographyP capitalization="label" size="xsmall" weight="medium" tone="subtle">
        {label}
      </TypographyP>
      <TypographyP lineClamp={1} size="small">
        {value ?? <NoValue />}
      </TypographyP>
    </Rows>
  );
}
