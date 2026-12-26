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

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type TableCellProps,
} from "@/components/ui/table";
import { TypographyP } from "@/components/ui/typography";

export function HyperlabTable({
  headers,
  rows = "slide",
  children,
}: {
  headers: ReactNode[];
  /**
   * On a phone, `stack` puts the cells of a row one under the other, for a list of things. Give the
   * cells a `label` then. `slide` keeps every column.
   */
  rows?: "slide" | "stack";
  children: ReactNode;
}) {
  return (
    <Table
      stickyFirstColumn={rows === "slide"}
      stackBelow={rows === "stack" ? "small" : undefined}
      density="comfortable"
      minWidth="large"
      frame="outline"
    >
      <TableHeader background="muted">
        <TableRow>
          {headers.map((header, index) => (
            <TableHead key={index}>{header}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  );
}

export function HyperlabTableRow({
  children,
  flash,
}: {
  children: ReactNode;
  /** Tints a row that was just added or changed. */
  flash?: boolean;
}) {
  return <TableRow flash={flash}>{children}</TableRow>;
}

export function HyperlabTableCell({
  children,
  ...props
}: Pick<TableCellProps, "align" | "width" | "tone" | "overflow" | "label" | "stackAtEnd"> & {
  children: ReactNode;
}) {
  return (
    <TableCell {...props}>
      {typeof children === "string" ? <TypographyP size="small">{children}</TypographyP> : children}
    </TableCell>
  );
}
