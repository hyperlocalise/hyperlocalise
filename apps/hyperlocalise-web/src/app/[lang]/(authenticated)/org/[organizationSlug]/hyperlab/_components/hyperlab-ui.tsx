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

import { LoadError, type LoadErrorProps } from "@/components/ui/load-error";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene, type EmptySceneName } from "@/components/ui/empty-scene";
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

export function HyperlabLoadError({
  error,
  onRetry,
  size,
}: {
  error: unknown;
  onRetry?: () => void;
  /** `compact` in dialogs and above content that did load. */
  size?: LoadErrorProps["size"];
}) {
  return (
    <LoadError
      title={<FormattedMessage {...messages.loadError} />}
      description={error instanceof Error ? error.message : undefined}
      onRetry={onRetry}
      size={size}
    />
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
  scene,
  title,
  description,
  action,
}: {
  /** For a list with nothing in it yet. Leave it out when filters hide everything. */
  scene?: EmptySceneName;
  title: ReactNode;
  description: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Empty frame="dashed">
      <EmptyHeader>
        {scene ? <EmptyScene scene={scene} /> : null}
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
}: Pick<TableCellProps, "align" | "width" | "tone" | "overflow"> & { children: ReactNode }) {
  return (
    <TableCell {...props}>
      {typeof children === "string" ? <TypographyP size="small">{children}</TypographyP> : children}
    </TableCell>
  );
}
