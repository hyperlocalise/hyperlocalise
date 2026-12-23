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
import type { Icon } from "@phosphor-icons/react";
import { CaretLeftIcon, CaretRightIcon, LockIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LoadError, type LoadErrorProps } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";

import { releasesOverviewMessages as messages } from "./releases-overview.messages";
import type { Page } from "./releases-overview-model";

export function ReleasesLoadingRows({ rows = 4 }: { rows?: number }) {
  const intl = useIntl();
  return (
    <Rows spacing="1u" role="status" aria-busy="true">
      <VisuallyHidden>{intl.formatMessage(messages.pageTitle)}</VisuallyHidden>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} shape="control" height={12} width="full" />
      ))}
    </Rows>
  );
}

export function ReleasesLoadError({
  onRetry,
  size,
}: {
  onRetry: () => void;
  /** `compact` above content that did load. */
  size?: LoadErrorProps["size"];
}) {
  return (
    <LoadError
      title={<FormattedMessage {...messages.loadError} />}
      description={<FormattedMessage {...messages.loadErrorDescription} />}
      onRetry={onRetry}
      size={size}
    />
  );
}

export function ReleasesEmpty({
  icon: IconComponent,
  title,
  description,
  action,
}: {
  icon?: Icon;
  title: ReactNode;
  description: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Empty frame="dashed">
      <EmptyHeader>
        {IconComponent ? (
          <EmptyMedia variant="icon">
            <IconComponent />
          </EmptyMedia>
        ) : null}
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}

/** First-use guidance: the list is empty because nothing was created yet, not because of filters. */
export function ReleasesFirstUse({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Empty frame="dashed">
      <EmptyHeader>
        <EmptyScene scene="files" />
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}

export function ReleasesNoMatches({ onClear }: { onClear: () => void }) {
  return (
    <ReleasesEmpty
      title={<FormattedMessage {...messages.noMatchesTitle} />}
      description={<FormattedMessage {...messages.noMatchesDescription} />}
      action={
        <Button type="button" size="sm" variant="outline" onClick={onClear}>
          <FormattedMessage {...messages.clearFilters} />
        </Button>
      }
    />
  );
}

export function ReleasesAccessDenied() {
  return (
    <ReleasesEmpty
      icon={LockIcon}
      title={<FormattedMessage {...messages.accessDeniedTitle} />}
      description={<FormattedMessage {...messages.accessDeniedDescription} />}
    />
  );
}

export function ReleasesPagination<T>({
  page,
  onPageChange,
}: {
  page: Page<T>;
  onPageChange: (page: number) => void;
}) {
  const intl = useIntl();
  if (page.pageCount <= 1) {
    return null;
  }
  return (
    <Row
      tagName="nav"
      aria-label={intl.formatMessage(messages.paginationLabel)}
      spacing="1.5u"
      alignX="spaceBetween"
      alignY="center"
      width="auto"
    >
      <TypographyP size="small" tone="subtle" aria-live="polite">
        <FormattedMessage
          {...messages.paginationSummary}
          values={{ start: page.start, end: page.end, total: page.total }}
        />
      </TypographyP>
      <Row spacing="1u" width="auto">
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={intl.formatMessage(messages.previousPage)}
          disabled={page.page <= 1}
          onClick={() => onPageChange(page.page - 1)}
        >
          <CaretLeftIcon className="rtl:rotate-180" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={intl.formatMessage(messages.nextPage)}
          disabled={page.page >= page.pageCount}
          onClick={() => onPageChange(page.page + 1)}
        >
          <CaretRightIcon className="rtl:rotate-180" />
        </Button>
      </Row>
    </Row>
  );
}
