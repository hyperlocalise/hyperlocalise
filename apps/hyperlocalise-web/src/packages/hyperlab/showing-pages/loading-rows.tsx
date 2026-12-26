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
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";

export function HyperlabLoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <Rows spacing="1u">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} shape="control" height={12} width="full" />
      ))}
    </Rows>
  );
}
