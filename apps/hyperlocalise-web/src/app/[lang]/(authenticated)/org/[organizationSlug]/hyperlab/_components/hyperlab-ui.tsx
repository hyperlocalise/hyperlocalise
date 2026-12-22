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
import { FormattedMessage } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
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

import { hyperlabMessages as messages } from "./hyperlab.messages";

export function HyperlabLoadError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : undefined;
  return (
    <Alert>
      <AlertTitle>
        <FormattedMessage {...messages.loadError} />
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        {message ? <span>{message}</span> : null}
        {onRetry ? (
          <Button type="button" variant="outline" size="sm" width="content" onClick={onRetry}>
            <FormattedMessage {...messages.retry} />
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

export function HyperlabLoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <Rows spacing="1u">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} shape="control" height={12} width="full" />
      ))}
    </Rows>
  );
}

export function HyperlabEmptyState({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}

export function HyperlabTable({
  headers,
  children,
}: {
  headers: ReactNode[];
  children: ReactNode;
}) {
  return (
    <Table density="comfortable" minWidth="large" frame="outline">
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

export function HyperlabTableRow({ children }: { children: ReactNode }) {
  return <TableRow>{children}</TableRow>;
}

export function HyperlabTableCell({
  children,
  ...props
}: Pick<TableCellProps, "align" | "width" | "tone" | "overflow"> & { children: ReactNode }) {
  return (
    <TableCell {...props}>
      {typeof children === "string" ? <TypographyP size="small">{children}</TypographyP> : children}
    </TableCell>
  );
}
